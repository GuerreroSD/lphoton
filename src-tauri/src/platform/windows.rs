//! Win32 para el modo ligero (RF3): prioridad de CPU y working set de procesos.
//! También lee los mandos (cuáles hay, qué tienen apretado y su vibración) y
//! cuánto se ha escrito de un archivo, para seguir las descargas de Steam.
//! Aislado aquí para no bloquear el desarrollo de la UI en otros sistemas.
//! Solo se actúa sobre procesos del mismo usuario; si Windows niega el acceso
//! se devuelve un error y el llamador sigue sin bloquear el juego.

use std::fs::OpenOptions;
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::io::AsRawHandle;
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde::Serialize;
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::System::Ioctl::{FILE_REGION_INFO, FSCTL_QUERY_FILE_REGIONS};
use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
use windows::Win32::System::Threading::{
    GetPriorityClass, OpenProcess, SetPriorityClass, IDLE_PRIORITY_CLASS, PROCESS_ACCESS_RIGHTS, PROCESS_CREATION_FLAGS,
    PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION, PROCESS_SET_QUOTA,
};
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::UI::Input::XboxController::{
    XInputGetState, XInputSetState, XINPUT_GAMEPAD, XINPUT_GAMEPAD_A, XINPUT_GAMEPAD_B, XINPUT_GAMEPAD_BUTTON_FLAGS,
    XINPUT_GAMEPAD_DPAD_DOWN, XINPUT_GAMEPAD_DPAD_LEFT, XINPUT_GAMEPAD_DPAD_RIGHT, XINPUT_GAMEPAD_DPAD_UP,
    XINPUT_GAMEPAD_LEFT_SHOULDER, XINPUT_GAMEPAD_RIGHT_SHOULDER, XINPUT_GAMEPAD_Y, XINPUT_STATE, XINPUT_VIBRATION,
    XUSER_MAX_COUNT,
};
use windows::Win32::UI::Input::{
    GetRawInputDeviceInfoW, GetRawInputDeviceList, RAWINPUTDEVICELIST, RIDI_DEVICEINFO, RIDI_DEVICENAME, RID_DEVICE_INFO,
    RIM_TYPEHID,
};

pub const IDLE_PRIORITY: u32 = IDLE_PRIORITY_CLASS.0;

/// Handle que se cierra solo al salir de alcance.
struct ProcessHandle(HANDLE);

impl ProcessHandle {
    fn open(pid: u32, access: PROCESS_ACCESS_RIGHTS) -> Result<Self, String> {
        // SAFETY: OpenProcess no tiene precondiciones; el handle se valida con `?`.
        unsafe { OpenProcess(access, false, pid) }
            .map(ProcessHandle)
            .map_err(|e| format!("OpenProcess({pid}): {}", e.message()))
    }
}

impl Drop for ProcessHandle {
    fn drop(&mut self) {
        // SAFETY: el handle se obtuvo de OpenProcess y se cierra una sola vez.
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

/// Clase de prioridad actual del proceso (p. ej. NORMAL = 0x20).
pub fn priority(pid: u32) -> Result<u32, String> {
    let handle = ProcessHandle::open(pid, PROCESS_QUERY_LIMITED_INFORMATION)?;
    // SAFETY: handle válido con permiso de consulta.
    let class = unsafe { GetPriorityClass(handle.0) };
    if class == 0 {
        Err(format!("GetPriorityClass({pid}) falló"))
    } else {
        Ok(class)
    }
}

pub fn set_priority(pid: u32, class: u32) -> Result<(), String> {
    let handle = ProcessHandle::open(pid, PROCESS_SET_INFORMATION)?;
    // SAFETY: handle válido con PROCESS_SET_INFORMATION.
    unsafe { SetPriorityClass(handle.0, PROCESS_CREATION_FLAGS(class)) }
        .map_err(|e| format!("SetPriorityClass({pid}): {}", e.message()))
}

/// Pide a Windows que saque de la RAM las páginas del proceso (vuelven si las necesita).
pub fn empty_working_set(pid: u32) -> Result<(), String> {
    let handle = ProcessHandle::open(pid, PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION)?;
    // SAFETY: handle válido con PROCESS_SET_QUOTA, requerido por EmptyWorkingSet.
    unsafe { EmptyWorkingSet(handle.0) }.map_err(|e| format!("EmptyWorkingSet({pid}): {}", e.message()))
}

// ── Mandos ──

/// Botones que usa la interfaz, en el orden estándar del navegador (A = 0… cruceta = 12 a 15).
const BUTTONS: [(XINPUT_GAMEPAD_BUTTON_FLAGS, u32); 9] = [
    (XINPUT_GAMEPAD_A, 0),
    (XINPUT_GAMEPAD_B, 1),
    (XINPUT_GAMEPAD_Y, 3),
    (XINPUT_GAMEPAD_LEFT_SHOULDER, 4),
    (XINPUT_GAMEPAD_RIGHT_SHOULDER, 5),
    (XINPUT_GAMEPAD_DPAD_UP, UP),
    (XINPUT_GAMEPAD_DPAD_DOWN, DOWN),
    (XINPUT_GAMEPAD_DPAD_LEFT, LEFT),
    (XINPUT_GAMEPAD_DPAD_RIGHT, RIGHT),
];
const UP: u32 = 12;
const DOWN: u32 = 13;
const LEFT: u32 = 14;
const RIGHT: u32 = 15;

/// Cuánto hay que mover la palanca para que cuente (55 %) y para que deje de contar (40 %).
const STICK_ON: u16 = 18_000;
const STICK_OFF: u16 = 13_100;

/// Cada cuánto se leen los botones: bastante menos que el toque más corto.
const READ_EVERY: Duration = Duration::from_millis(24);
/// Cada cuánto se revisa qué mandos hay.
const CHECK_EVERY: Duration = Duration::from_secs(3);

/// Ranura de XInput del último mando usado: es el que vibra.
static LAST_SLOT: AtomicU32 = AtomicU32::new(0);

/// Estado de los mandos para la interfaz.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Gamepads {
    /// Hay alguno que XInput no ve, como un DualSense: tiene que leerlo el WebView.
    pub other: bool,
    /// Botones apretados en los de tipo Xbox, un bit por botón (ver `BUTTONS`).
    pub buttons: u32,
}

/// Avisa el estado inicial de los mandos y cada cambio, mientras `active` lo permita.
pub fn watch_gamepads(active: impl Fn() -> bool, on_change: impl Fn(Gamepads)) {
    let mut last = None;
    while active() {
        let (xinput, other) = connected_gamepads();
        // El WebView lee todos los mandos: si hace falta, los de XInput no se leen dos veces.
        let readable = if xinput && !other { XUSER_MAX_COUNT } else { 0 };
        let slots: Vec<u32> = (0..readable).filter(|&slot| read_xinput(slot).is_some()).collect();
        let checked = Instant::now();
        while active() && checked.elapsed() < CHECK_EVERY {
            let before = last.map_or(0, |g: Gamepads| g.buttons);
            let buttons = slots.iter().fold(0, |all, &slot| {
                let pressed = read_xinput(slot).map_or(0, |pad| pressed_buttons(&pad, before));
                if pressed != 0 {
                    LAST_SLOT.store(slot, Ordering::Relaxed);
                }
                all | pressed
            });
            let now = Gamepads { other, buttons };
            if last != Some(now) {
                on_change(now);
                last = Some(now);
            }
            sleep(if slots.is_empty() { READ_EVERY * 10 } else { READ_EVERY });
        }
    }
}

/// Hace vibrar el último mando usado. Bloquea el hilo mientras dura.
pub fn rumble(duration: Duration) {
    let slot = LAST_SLOT.load(Ordering::Relaxed);
    let set_motors = |left, right| {
        let motors = XINPUT_VIBRATION { wLeftMotorSpeed: left, wRightMotorSpeed: right };
        // SAFETY: `motors` vive durante la llamada. Si el mando ya no está, solo devuelve un error.
        unsafe { XInputSetState(slot, &motors) };
    };
    set_motors(45_000, u16::MAX);
    sleep(duration);
    set_motors(0, 0);
}

/// ¿Hay mandos de XInput?, ¿hay de otro tipo? Solo mira la lista de dispositivos de
/// Windows: no los abre ni los sondea.
fn connected_gamepads() -> (bool, bool) {
    const ENTRY: u32 = size_of::<RAWINPUTDEVICELIST>() as u32;
    let mut count = 0;
    // SAFETY: sin búfer, la función solo escribe cuántos dispositivos hay.
    unsafe { GetRawInputDeviceList(None, &mut count, ENTRY) };
    let mut devices = vec![RAWINPUTDEVICELIST::default(); count as usize];
    // SAFETY: el búfer tiene espacio para `count` entradas.
    let found = unsafe { GetRawInputDeviceList(Some(devices.as_mut_ptr()), &mut count, ENTRY) };
    if found == u32::MAX {
        return (false, false);
    }
    let hid = devices.iter().take(found as usize).filter(|d| d.dwType == RIM_TYPEHID).map(|d| d.hDevice);
    hid.filter(|&device| is_gamepad(device)).fold((false, false), |(xinput, other), device| {
        // Windows marca con "IG_" los dispositivos que XInput sabe leer.
        let known = device_name(device).contains("IG_");
        (xinput || known, other || !known)
    })
}

fn is_gamepad(device: HANDLE) -> bool {
    let mut size = size_of::<RID_DEVICE_INFO>() as u32;
    let mut info = RID_DEVICE_INFO { cbSize: size, ..Default::default() };
    let target = std::ptr::from_mut(&mut info).cast();
    // SAFETY: `target` apunta a una estructura del tamaño indicado en `size`.
    let read = unsafe { GetRawInputDeviceInfoW(Some(device), RIDI_DEVICEINFO, Some(target), &mut size) };
    // Página HID 1 (escritorio genérico), usos 4 (joystick) y 5 (mando).
    // SAFETY: para los dispositivos HID, Windows rellena la variante `hid`.
    read != u32::MAX && unsafe { info.Anonymous.hid.usUsagePage == 1 && matches!(info.Anonymous.hid.usUsage, 4 | 5) }
}

fn device_name(device: HANDLE) -> String {
    let mut length = 0;
    // SAFETY: sin búfer, la función solo escribe el largo del nombre.
    unsafe { GetRawInputDeviceInfoW(Some(device), RIDI_DEVICENAME, None, &mut length) };
    let mut name = vec![0u16; length as usize];
    // SAFETY: el búfer tiene espacio para `length` caracteres.
    let read = unsafe { GetRawInputDeviceInfoW(Some(device), RIDI_DEVICENAME, Some(name.as_mut_ptr().cast()), &mut length) };
    if read == u32::MAX { String::new() } else { String::from_utf16_lossy(&name) }
}

fn read_xinput(slot: u32) -> Option<XINPUT_GAMEPAD> {
    let mut state = XINPUT_STATE::default();
    // SAFETY: `state` es una estructura válida donde escribir. Devuelve 0 si hay un mando.
    (unsafe { XInputGetState(slot, &mut state) } == 0).then_some(state.Gamepad)
}

/// Botones apretados, un bit por botón. La palanca izquierda vale como cruceta.
fn pressed_buttons(pad: &XINPUT_GAMEPAD, before: u32) -> u32 {
    let pressed = BUTTONS.iter().filter(|(flag, _)| pad.wButtons.contains(*flag)).fold(0, |all, (_, bit)| all | 1 << bit);
    let moving = before >> UP != 0;
    let threshold = if moving { STICK_OFF } else { STICK_ON };
    let (x, y) = (pad.sThumbLX, pad.sThumbLY);
    if x.unsigned_abs() > threshold {
        pressed | 1 << if x > 0 { RIGHT } else { LEFT }
    } else if y.unsigned_abs() > threshold {
        pressed | 1 << if y > 0 { UP } else { DOWN }
    } else {
        pressed
    }
}

/// Permiso mínimo para preguntar por un archivo: no lo lee ni estorba a quien lo escribe.
const FILE_READ_ATTRIBUTES: u32 = 0x80;

/// Respuesta de `FSCTL_QUERY_FILE_REGIONS` (`FILE_REGION_OUTPUT` con lugar para varios tramos).
#[repr(C)]
#[derive(Default)]
struct FileRegions {
    flags: u32,
    total: u32,
    count: u32,
    reserved: u32,
    regions: [FILE_REGION_INFO; 32],
}

/// Bytes de un archivo que ya tienen datos. Quien descarga suele reservar el
/// tamaño completo de entrada, así que el tamaño no dice cuánto lleva; NTFS y
/// ReFS sí recuerdan hasta dónde se escribió. En otros discos (exFAT) da error.
pub fn written_bytes(path: &Path) -> std::io::Result<u64> {
    let file = OpenOptions::new().access_mode(FILE_READ_ATTRIBUTES).open(path)?;
    let mut out = FileRegions::default();
    let mut returned = 0;
    // SAFETY: `out` es un búfer propio del tamaño indicado y `file` sigue abierto durante la llamada.
    unsafe {
        DeviceIoControl(
            HANDLE(file.as_raw_handle()),
            FSCTL_QUERY_FILE_REGIONS,
            None,
            0,
            Some((&raw mut out).cast()),
            size_of::<FileRegions>() as u32,
            Some(&mut returned),
            None,
        )
    }?;
    // Usage 0 marca un tramo reservado y sin datos.
    Ok(out.regions.iter().take(out.count as usize).filter(|r| r.Usage != 0).map(|r| r.Length as u64).sum())
}

#[cfg(test)]
mod tests {
    use std::fs::{remove_file, File};
    use std::io::{ErrorKind, Write};

    use super::*;

    #[test]
    fn measures_only_the_written_part_of_a_file() {
        let path = std::env::temp_dir().join(format!("lphoton-escrito-{}", std::process::id()));
        let mut file = File::create(&path).unwrap();
        file.set_len(4 << 20).unwrap();
        assert_eq!(written_bytes(&path).unwrap(), 0);
        file.write_all(&vec![1; 1 << 20]).unwrap();
        assert_eq!(written_bytes(&path).unwrap(), 1 << 20);
        file.write_all(&vec![1; 3 << 20]).unwrap();
        assert_eq!(written_bytes(&path).unwrap(), 4 << 20);
        drop(file);
        remove_file(&path).unwrap();
        assert_eq!(written_bytes(&path).unwrap_err().kind(), ErrorKind::NotFound);
    }

    /// Prueba sobre el propio proceso de test: leer, bajar y restaurar la prioridad.
    #[test]
    fn adjusts_and_restores_own_priority() {
        let pid = std::process::id();
        let original = priority(pid).unwrap();
        set_priority(pid, IDLE_PRIORITY).unwrap();
        assert_eq!(priority(pid).unwrap(), IDLE_PRIORITY);
        set_priority(pid, original).unwrap();
        assert_eq!(priority(pid).unwrap(), original);
        empty_working_set(pid).unwrap();
    }

    #[test]
    fn maps_xinput_to_the_standard_layout() {
        let pad = |buttons, x, y| XINPUT_GAMEPAD { wButtons: buttons, sThumbLX: x, sThumbLY: y, ..Default::default() };
        let none = XINPUT_GAMEPAD_BUTTON_FLAGS(0);
        assert_eq!(pressed_buttons(&pad(XINPUT_GAMEPAD_A | XINPUT_GAMEPAD_RIGHT_SHOULDER, 0, 0), 0), 1 | 1 << 5);
        assert_eq!(pressed_buttons(&pad(none, i16::MIN, 0), 0), 1 << LEFT);
        assert_eq!(pressed_buttons(&pad(none, 0, i16::MAX), 0), 1 << UP);
        // Una palanca suelta nunca marca cero exacto.
        assert_eq!(pressed_buttons(&pad(none, 6_000, -6_000), 0), 0);
        // A medio camino no empieza a contar, pero tampoco se corta si ya contaba.
        assert_eq!(pressed_buttons(&pad(none, 15_000, 0), 0), 0);
        assert_eq!(pressed_buttons(&pad(none, 15_000, 0), 1 << RIGHT), 1 << RIGHT);
    }

    /// Con o sin mando, la interfaz siempre recibe el estado inicial.
    #[test]
    fn watching_gamepads_reports_the_initial_state() {
        let (checks, changes) = (AtomicU32::new(0), AtomicU32::new(0));
        let active = || checks.fetch_add(1, Ordering::Relaxed) < 4;
        watch_gamepads(active, |_| {
            changes.fetch_add(1, Ordering::Relaxed);
        });
        assert!(changes.into_inner() >= 1);
    }

    #[test]
    fn reports_missing_process() {
        assert!(priority(u32::MAX - 3).is_err());
    }
}
