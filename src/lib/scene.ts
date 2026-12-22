import { useLayoutEffect } from "react";
import { stage, type ViewName } from "../engine/stage";
import { useAppStore } from "../store/appStore";

/** Sin escena 3D (desactivada o no disponible en este equipo) las pantallas usan su versión plana. */
export const useFlat = () => useAppStore((s) => !s.sceneEnabled || s.sceneFailed);

/** Lleva la escena a la formación de esta pantalla. */
export function useStageView(view: ViewName) {
  useLayoutEffect(() => stage.setView(view), [view]);
}
