import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { inTauri } from "../lib/tauri";
import styles from "./WindowFrame.module.css";

/**
 * La ventana no tiene marco: la escena llega hasta los bordes. Esto pone la
 * franja para arrastrarla (doble clic: maximizar) y sus tres botones.
 */
export function WindowFrame() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!inTauri) return;
    const win = getCurrentWindow();
    const update = () => void win.isMaximized().then(setMaximized, () => undefined);
    document.documentElement.dataset.frameless = "";
    update();
    const listening = win.onResized(update);
    return () => void listening.then((stop) => stop());
  }, []);

  if (!inTauri) return null;
  const win = getCurrentWindow();
  return (
    <>
      <div className={styles.drag} data-tauri-drag-region />
      <div className={styles.controls}>
        <button type="button" className={styles.control} aria-label="Minimizar" onClick={() => void win.minimize()}>
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M0 5.5h10" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.control}
          aria-label={maximized ? "Restaurar" : "Maximizar"}
          onClick={() => void win.toggleMaximize()}
        >
          <svg viewBox="0 0 10 10" aria-hidden="true">
            {maximized ? <path d="M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" /> : <path d="M.5.5h9v9h-9z" />}
          </svg>
        </button>
        <button
          type="button"
          className={`${styles.control} ${styles.close}`}
          aria-label="Cerrar"
          title="LPhoton sigue en la bandeja"
          onClick={() => void win.close()}
        >
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M.5.5l9 9M9.5.5l-9 9" />
          </svg>
        </button>
      </div>
    </>
  );
}
