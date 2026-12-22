// Ambientación de cada vista: lente, panorama, agua, contraste para el texto y óptica.
// Todos los valores se interpolan al cambiar de vista.

import type { ViewName } from "./layouts";

export interface Look {
  /** Apertura vertical de la lente (grados). */
  fov: number;
  /** Punto de fuga en la pantalla (ndc): el horizonte está en vy. */
  vx: number;
  vy: number;
  camY: number;
  /** Panorama: brillo, desenfoque (nivel), ancho respecto de la ventana, centro (ndc). */
  pano: number;
  panoBlur: number;
  panoSpan: number;
  panoX: number;
  /** Alto mínimo respecto del cielo visible (1 = lo cubre entero). */
  panoFill: number;
  /** Tema claro: 0 = el arte es una bruma detrás de las portadas, 1 = conserva todo su contraste. */
  art: number;
  mist: number;
  /** Distancia a la que la niebla empieza a velar las portadas. */
  fog: number;
  /** Fuerza del reflejo; 0 = no hay agua. */
  mirror: number;
  /** Oscurecido para el texto: hasta dónde llega por la izquierda, suavidad, fuerza, abajo, arriba. */
  scrimX: number;
  scrimSoft: number;
  scrim: number;
  low: number;
  high: number;
  vignette: number;
  dust: number;
  bloom: number;
  glow: number;
  dispersion: number;
}

export const LOOKS: Record<ViewName, Look> = {
  login: {
    fov: 38, vx: 0, vy: -0.3, camY: 1,
    pano: 0.12, panoBlur: 5, panoSpan: 1.4, panoX: 0, panoFill: 1, art: 0,
    mist: 0.5, fog: 9, mirror: 1,
    scrimX: 0, scrimSoft: 0.4, scrim: 0, low: 0.35, high: 0,
    vignette: 0.75, dust: 0.9, bloom: 0.9, glow: 0, dispersion: 0.002,
  },
  time: {
    fov: 38, vx: 0.5, vy: -0.34, camY: 0.62,
    pano: 0.9, panoBlur: 1.1, panoSpan: 1.12, panoX: 0.16, panoFill: 0.9, art: 0,
    mist: 0.5, fog: 9, mirror: 1,
    scrimX: 0.27, scrimSoft: 0.27, scrim: 0.95, low: 0.8, high: 0.7,
    vignette: 0.55, dust: 0.55, bloom: 0.6, glow: 0.4, dispersion: 0.0016,
  },
  wall: {
    fov: 34, vx: 0, vy: -0.7, camY: 0.9,
    pano: 0.2, panoBlur: 4.2, panoSpan: 1.4, panoX: 0, panoFill: 1.1, art: 0,
    mist: 0.35, fog: 22, mirror: 0.9,
    scrimX: 0, scrimSoft: 0.3, scrim: 0, low: 0.9, high: 0.45,
    vignette: 0.55, dust: 0.3, bloom: 0.5, glow: 0.3, dispersion: 0.0016,
  },
  detail: {
    fov: 34, vx: 0.1, vy: -0.66, camY: 0.9,
    pano: 1.02, panoBlur: 0, panoSpan: 1.04, panoX: 0.06, panoFill: 1.02, art: 1,
    mist: 0.35, fog: 9, mirror: 1,
    scrimX: 0.27, scrimSoft: 0.31, scrim: 0.95, low: 0.72, high: 0.65,
    vignette: 0.4, dust: 0.5, bloom: 0.55, glow: 0.4, dispersion: 0.0012,
  },
  calm: {
    fov: 40, vx: 0.3, vy: -0.42, camY: 1.1,
    pano: 0.26, panoBlur: 4.6, panoSpan: 1.3, panoX: 0.2, panoFill: 1, art: 0,
    mist: 0.45, fog: 9, mirror: 0.8,
    scrimX: 0.5, scrimSoft: 0.6, scrim: 0.9, low: 0.6, high: 0.6,
    vignette: 0.5, dust: 0.45, bloom: 0.5, glow: 0.5, dispersion: 0.0016,
  },
  spectrum: {
    fov: 38, vx: 0, vy: -0.52, camY: 0.85,
    pano: 0.035, panoBlur: 5, panoSpan: 1.4, panoX: 0, panoFill: 1, art: 0,
    mist: 0.06, fog: 22, mirror: 1.1,
    scrimX: 0, scrimSoft: 0.4, scrim: 0, low: 0.2, high: 0.3,
    vignette: 0.5, dust: 0.25, bloom: 0.9, glow: 1.5, dispersion: 0.0016,
  },
  launch: {
    fov: 46, vx: 0, vy: 0.06, camY: 2.2,
    pano: 0.85, panoBlur: 1.2, panoSpan: 1.5, panoX: 0, panoFill: 1, art: 0,
    mist: 0, fog: 9, mirror: 0,
    scrimX: 0, scrimSoft: 0.4, scrim: 0, low: 1, high: 0.1,
    vignette: 0.5, dust: 1.4, bloom: 0.8, glow: 0, dispersion: 0.004,
  },
};

/** Lanzamiento sin viaje (movimiento reducido, o si el inicio falla): el juego en calma sobre el agua. */
export const LAUNCH_AT_REST: Look = {
  ...LOOKS.time,
  vx: 0, vy: -0.42, camY: 1,
  pano: 0.55, panoBlur: 2.2, panoSpan: 1.2, panoX: 0, panoFill: 1,
  scrim: 0, low: 0.95, high: 0.2, vignette: 0.6, dust: 0.4,
};

export const LOOK_KEYS = Object.keys(LOOKS.time) as (keyof Look)[];
