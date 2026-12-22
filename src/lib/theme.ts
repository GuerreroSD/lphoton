import { useLayoutEffect } from "react";
import { stage } from "../engine/stage";
import { useAppStore } from "../store/appStore";

/** Pantallas abiertas que siempre son de noche. */
let nights = 0;

/** Lleva el tema a la interfaz y a la escena a la vez. */
function apply() {
  const light = nights === 0 && useAppStore.getState().theme === "light";
  document.documentElement.dataset.theme = light ? "light" : "dark";
  stage.setTheme(light);
}

/** Aplica el tema elegido antes de pintar, para que no parpadee el oscuro. */
export function useTheme() {
  const theme = useAppStore((s) => s.theme);
  useLayoutEffect(apply, [theme]);
}

/** Pantalla siempre oscura, aunque el tema elegido sea claro: la luz se ve contra el vacío. */
export function useNight() {
  useLayoutEffect(() => {
    nights++;
    apply();
    return () => {
      nights--;
      apply();
    };
  }, []);
}
