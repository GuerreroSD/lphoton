// Mando (Xbox, PlayStation, Steam…): sus botones equivalen a teclas, así cada
// pantalla responde igual con uno u otro.
//
// Mientras una página escucha mandos, el WebView los sondea sin pausa: cerca del
// 11 % de un núcleo, aunque no haya ninguno. Por eso solo se escucha con la ventana
// en uso y si Windows informa que hay un mando conectado (eso no cuesta nada).

import { invoke } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { inTauri } from "./tauri";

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
const STICK_THRESHOLD = 0.55;
const REPEAT_AFTER_MS = 380;
const REPEAT_EVERY_MS = 110;
/** Cada cuánto se pregunta si se conectó un mando. */
const CHECK_EVERY_MS = 3_000;
/** Pasado este tiempo sin tocarlo, el mando ya no vibra. */
const RECENT_MS = 60_000;

let lastPad = -1;
let lastUsed = -Infinity;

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

function pressedKeys(now: number): Set<string> {
  const keys = new Set<string>();
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    const before = keys.size;
    pad.buttons.forEach((button, i) => button.pressed && KEYS[i] && keys.add(KEYS[i]));
    const [x = 0, y = 0] = pad.axes;
    if (Math.abs(x) > STICK_THRESHOLD) keys.add(x > 0 ? "ArrowRight" : "ArrowLeft");
    else if (Math.abs(y) > STICK_THRESHOLD) keys.add(y > 0 ? "ArrowDown" : "ArrowUp");
    if (keys.size > before) {
      lastPad = pad.index;
      lastUsed = now;
    }
  }
  return keys;
}

const isConnected = (): Promise<boolean> =>
  inTauri ? invoke<boolean>("gamepad_connected").catch(() => false) : Promise.resolve(true);

/** Escucha el mando mientras haya uno conectado y la ventana esté en uso. */
export function useGamepad() {
  useEffect(() => {
    let listening = false;
    let raf = 0;
    /** Teclas apretadas y cuándo se repiten. */
    const held = new Map<string, number>();

    const read = (now: number) => {
      raf = requestAnimationFrame(read);
      const keys = pressedKeys(now);
      for (const key of held.keys()) if (!keys.has(key)) held.delete(key);
      for (const key of keys) {
        const repeatAt = held.get(key);
        if (repeatAt === undefined) {
          held.set(key, key.startsWith("Arrow") ? now + REPEAT_AFTER_MS : Infinity);
          press(key);
        } else if (now >= repeatAt) {
          held.set(key, now + REPEAT_EVERY_MS);
          press(key);
        }
      }
    };

    const start = () => {
      cancelAnimationFrame(raf);
      if (!navigator.getGamepads().some((pad) => pad !== null)) return;
      // Lo que ya venía apretado (de otra ventana) cuenta recién cuando se suelte.
      pressedKeys(performance.now()).forEach((key) => held.set(key, Infinity));
      raf = requestAnimationFrame(read);
    };

    const listen = (on: boolean) => {
      if (on === listening) return;
      listening = on;
      if (on) {
        window.addEventListener("gamepadconnected", start);
        window.addEventListener("gamepaddisconnected", start);
        start();
      } else {
        cancelAnimationFrame(raf);
        // Sin oyentes, el WebView deja de sondear.
        window.removeEventListener("gamepadconnected", start);
        window.removeEventListener("gamepaddisconnected", start);
      }
    };

    const check = async () => {
      const connected = document.hasFocus() && (await isConnected());
      listen(connected && document.hasFocus());
    };

    const leave = () => listen(false);
    void check();
    const timer = setInterval(() => document.hasFocus() && void check(), CHECK_EVERY_MS);
    window.addEventListener("focus", check);
    window.addEventListener("blur", leave);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("blur", leave);
      listen(false);
    };
  }, []);
}

/** Vibración corta, solo si el mando se está usando. */
export function rumble(duration: number) {
  if (performance.now() - lastUsed > RECENT_MS) return;
  const pad = navigator.getGamepads()[lastPad];
  void pad?.vibrationActuator
    ?.playEffect("dual-rumble", { duration, strongMagnitude: 0.7, weakMagnitude: 1 })
    .catch(() => undefined);
}
