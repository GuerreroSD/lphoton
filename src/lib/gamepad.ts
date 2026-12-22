// Mando (Xbox, PlayStation, Steam…): sus botones equivalen a teclas, así cada
// pantalla responde igual con uno u otro.
//
// Los de tipo Xbox los lee Rust con XInput y aquí solo llegan los cambios. El WebView
// también sabe leerlos, pero los sondea sin pausa mientras una página los escuche: con
// un mando conectado gasta cerca del 5 % de un núcleo aunque nadie lo toque. Queda para
// los que XInput no ve (un DualSense, por ejemplo) y para el modo demo.
// Con la ventana sin foco no se lee nada.

import { Channel } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { inTauri, invoke } from "./tauri";

/** Distribución estándar del navegador: A, B, Y, LB, RB y la cruceta. */
const KEYS: Record<number, string> = {
  0: "Enter",
  1: "Escape",
  3: " ",
  4: "PageUp",
  5: "PageDown",
  12: "ArrowUp",
  13: "ArrowDown",
  14: "ArrowLeft",
  15: "ArrowRight",
};
/** Cuánto hay que mover la palanca para que cuente, y cuánto para que deje de contar. */
const STICK_ON = 0.55;
const STICK_OFF = 0.4;
const REPEAT_AFTER_MS = 380;
const REPEAT_EVERY_MS = 110;
/** Pasado este tiempo sin tocarlo, el mando ya no vibra. */
const RECENT_MS = 60_000;

/** Lo que envía Rust (`Gamepads` en platform/windows.rs). */
interface Gamepads {
  /** Hay un mando que XInput no ve: tiene que leerlo el WebView. */
  other: boolean;
  /** Botones apretados, un bit por botón. */
  buttons: number;
}

/** Último mando usado: su índice en el navegador, o "xinput" si lo lee Rust. */
let lastPad: number | "xinput" = -1;
let lastUsed = -Infinity;

const isArrow = (key: string) => key.startsWith("Arrow");

function press(key: string) {
  let target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
  // La cruceta recorre la escena: el foco que haya quedado en un botón deja de contar.
  const moves = key !== "Enter" && key !== "Escape";
  if (moves && target.matches("button, a") && !target.closest("[aria-modal]")) {
    target.blur();
    target = document.body;
  }
  const free = target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  // Un evento creado por código no activa botones ni enlaces por sí solo.
  if (key === "Enter" && free && target.matches("button, a")) target.click();
}

/** Teclas apretadas en los mandos que lee el WebView. */
function browserKeys(now: number, moving: boolean): Set<string> {
  const threshold = moving ? STICK_OFF : STICK_ON;
  const keys = new Set<string>();
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    const before = keys.size;
    pad.buttons.forEach((button, i) => button.pressed && KEYS[i] && keys.add(KEYS[i]));
    const [x = 0, y = 0] = pad.axes;
    if (Math.abs(x) > threshold) keys.add(x > 0 ? "ArrowRight" : "ArrowLeft");
    else if (Math.abs(y) > threshold) keys.add(y > 0 ? "ArrowDown" : "ArrowUp");
    if (keys.size > before) {
      lastPad = pad.index;
      lastUsed = now;
    }
  }
  return keys;
}

/** Teclas que corresponden a los bits que envía Rust. */
const keysFrom = (buttons: number): Set<string> =>
  new Set(Object.entries(KEYS).flatMap(([i, key]) => (buttons & (1 << Number(i)) ? [key] : [])));

/** Lee los mandos mientras la ventana esté en uso. */
export function useGamepad() {
  useEffect(() => {
    let raf = 0;
    /** Los está leyendo el WebView, no Rust. */
    let polling = false;
    let channel: Channel<Gamepads> | null = null;
    let pressed = new Set<string>();
    /** Teclas apretadas y cuándo se repiten. */
    const held = new Map<string, number>();

    const tick = (now: number) => {
      if (polling) pressed = browserKeys(now, [...held.keys()].some(isArrow));
      // Rust avisa cada cambio: con él solo hacen falta cuadros para repetir la cruceta.
      raf = polling || pressed.size > 0 ? requestAnimationFrame(tick) : 0;
      for (const key of held.keys()) if (!pressed.has(key)) held.delete(key);
      for (const key of pressed) {
        const repeatAt = held.get(key);
        if (repeatAt === undefined) {
          held.set(key, isArrow(key) ? now + REPEAT_AFTER_MS : Infinity);
          press(key);
        } else if (now >= repeatAt) {
          held.set(key, now + REPEAT_EVERY_MS);
          press(key);
        }
      }
    };

    const release = () => {
      cancelAnimationFrame(raf);
      pressed = new Set();
      held.clear();
    };
    /** Lo que ya venía apretado (de otra ventana) cuenta recién cuando se suelte. */
    const ignorePressed = () => pressed.forEach((key) => held.set(key, Infinity));

    const startPolling = () => {
      release();
      if (!navigator.getGamepads().some((pad) => pad !== null)) return;
      pressed = browserKeys(performance.now(), false);
      ignorePressed();
      raf = requestAnimationFrame(tick);
    };

    const poll = (on: boolean) => {
      if (on === polling) return;
      polling = on;
      if (on) {
        window.addEventListener("gamepadconnected", startPolling);
        window.addEventListener("gamepaddisconnected", startPolling);
        startPolling();
      } else {
        // Sin oyentes, el WebView deja de sondear.
        window.removeEventListener("gamepadconnected", startPolling);
        window.removeEventListener("gamepaddisconnected", startPolling);
        release();
      }
    };

    const leave = () => {
      if (channel) {
        channel.onmessage = () => undefined;
        channel = null;
        void invoke("gamepad_unwatch").catch(() => undefined);
      }
      poll(false);
      release();
    };

    const enter = () => {
      leave();
      if (!inTauri) {
        poll(true);
        return;
      }
      let initial = true;
      channel = new Channel<Gamepads>();
      channel.onmessage = ({ other, buttons }) => {
        poll(other);
        if (other) return;
        cancelAnimationFrame(raf);
        pressed = keysFrom(buttons);
        if (initial) ignorePressed();
        else if (pressed.size > 0) {
          lastPad = "xinput";
          lastUsed = performance.now();
        }
        initial = false;
        tick(performance.now());
      };
      void invoke("gamepad_watch", { onChange: channel }).catch(() => undefined);
    };

    if (document.hasFocus()) enter();
    window.addEventListener("focus", enter);
    window.addEventListener("blur", leave);
    return () => {
      window.removeEventListener("focus", enter);
      window.removeEventListener("blur", leave);
      leave();
    };
  }, []);
}

/** Vibración corta, solo si el mando se está usando. */
export function rumble(duration: number) {
  if (performance.now() - lastUsed > RECENT_MS) return;
  if (lastPad === "xinput") {
    void invoke("gamepad_rumble", { durationMs: duration }).catch(() => undefined);
    return;
  }
  const pad = navigator.getGamepads()[lastPad];
  void pad?.vibrationActuator
    ?.playEffect("dual-rumble", { duration, strongMagnitude: 0.7, weakMagnitude: 1 })
    .catch(() => undefined);
}
