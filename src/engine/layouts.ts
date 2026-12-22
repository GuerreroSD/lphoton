// Formaciones de la biblioteca: dónde va cada portada en cada vista. La escena
// interpola entre ellas, así que cambiar de vista es un movimiento, no un corte.

import { clamp, hash, lerp, smoothstep } from "./math";

export type ViewName = "login" | "time" | "wall" | "detail" | "calm" | "spectrum" | "launch";

/** Estado visual de una portada. */
export class Pose {
  x = 0;
  y = 0;
  z = -30;
  yaw = 0;
  pitch = 0;
  roll = 0;
  w = 1;
  h = 1.5;
  alpha = 0;
  bright = 1;
  blur = 0;
  /** 0 = portada, 1 = la imagen barrida en un trazo de luz. */
  smear = 0;
  edge = 1;
  gray = 0;

  copy(o: Pose): this {
    return Object.assign(this, o);
  }

  blend(a: Pose, b: Pose, t: number): this {
    for (const k of POSE_KEYS) this[k] = lerp(a[k], b[k], t);
    return this;
  }
}

const POSE_KEYS = [
  "x", "y", "z", "yaw", "pitch", "roll", "w", "h", "alpha", "bright", "blur", "smear", "edge", "gray",
] as const;

/** Cámara y luz de la escena en este cuadro. */
export interface Frame {
  /** Ancho / alto de la ventana. */
  aspect: number;
  /** Foco horizontal y vertical, y punto de fuga (ndc). */
  fx: number;
  fy: number;
  vx: number;
  vy: number;
  camX: number;
  camY: number;
  camZ: number;
  time: number;
  /** Índice enfocado (continuo, y al que se dirige) y cantidad de juegos visibles. */
  focus: number;
  target: number;
  /** Columna al centro del muro. */
  scroll: number;
  count: number;
  hover: number;
  /** Distancia recorrida y velocidad en la secuencia de lanzamiento. */
  travel: number;
  warp: number;
  /** Escala de las líneas del espectro. */
  lines: number;
  /** La ficha tiene banner propio: la portada se abre y se funde con él. */
  opens: boolean;
}

export interface Card {
  index: number;
  seed: number;
  installed: boolean;
  played: boolean;
  /** 0..1 según las horas jugadas (escala de raíz). */
  energy: number;
}

/** Techo del espectro: a la derecha de `x` ninguna línea pasa de `y` (ndc). */
export interface Ceiling {
  x: number;
  y: number;
}

/** Punto del mundo que cae en (nx, ny) de la pantalla a cierta profundidad. */
const atX = (f: Frame, nx: number, depth: number) => f.camX + ((nx - f.vx) / f.fx) * depth;
const atY = (f: Frame, ny: number, depth: number) => f.camY + ((ny - f.vy) / f.fy) * depth;
/** Profundidad a la que una altura ocupa esa fracción de la ventana. */
const depthFor = (f: Frame, height: number, fraction: number) => (height * f.fy) / (2 * fraction);

// ── Río del tiempo ──────────────────────────────────────────────────

const PATH_STEP = 0.1;
const PATH_LENGTH = 1200;
const PATH: Float32Array = (() => {
  // x, z y rumbo a cada tramo: un río que serpentea hacia el horizonte.
  const table = new Float32Array(PATH_LENGTH * 3);
  let x = 0;
  let z = 0;
  for (let i = 0; i < PATH_LENGTH; i++) {
    const s = i * PATH_STEP;
    const heading = 1.3 * Math.cos((Math.PI * s) / (6.6 + s * 0.14) - 0.62);
    table[i * 3] = x;
    table[i * 3 + 1] = z;
    table[i * 3 + 2] = heading;
    x += Math.sin(heading) * PATH_STEP;
    z -= Math.cos(heading) * PATH_STEP;
  }
  return table;
})();

function river(s: number): [number, number, number] {
  const t = clamp(s / PATH_STEP, 0, PATH_LENGTH - 2);
  const i = Math.floor(t);
  const k = t - i;
  return [
    lerp(PATH[i * 3], PATH[i * 3 + 3], k),
    lerp(PATH[i * 3 + 1], PATH[i * 3 + 4], k),
    lerp(PATH[i * 3 + 2], PATH[i * 3 + 5], k),
  ];
}

const FOCUS_NX = 0.13;
const FOCUS_NY = -0.09;
const FOCUS_HEIGHT = 0.57;

export function timePose(p: Pose, c: Card, f: Frame) {
  const d = c.index - f.focus;
  const near = 1 - smoothstep(0, 1, Math.abs(d));
  const depth = depthFor(f, 1.5, FOCUS_HEIGHT);
  const fx = atX(f, FOCUS_NX, depth);
  const fy = atY(f, FOCUS_NY, depth);
  const hover = f.hover === c.index ? 1 : 0;

  if (d >= 0) {
    const step = smoothstep(0, 1, d);
    const s = d * 1.14 + 0.3 * step;
    const [x, z, heading] = river(s);
    // Sube a medida que se aleja: la cinta completa queda a la vista sobre las primeras.
    const rise = 0.16 * Math.max(0, s - 2.6) ** 1.13;
    p.x = fx + x;
    p.z = f.camZ - depth + z - 1.5 * step;
    p.y = lerp(0.84 + rise, fy, near) + Math.sin(f.time * 0.5 + c.seed * 9) * 0.018 + hover * 0.07;
    const facing = Math.atan2(f.camX - p.x, f.camZ - p.z);
    p.yaw = lerp(facing * 0.8 - heading * 0.3, 0, near);
    p.alpha = 1 - smoothstep(34, 58, d);
    p.blur = clamp((d - 12) * 0.04, 0, 1);
  } else {
    // Lo ya pasado sigue de largo junto a la cámara.
    const s = -d;
    p.x = fx - s * 1.9 - s * s * 0.6;
    p.z = f.camZ - depth + s * 1.7;
    p.y = fy - s * 0.1;
    p.yaw = s * 0.75;
    p.alpha = 1 - smoothstep(0.05, 0.85, s);
    p.blur = s * 3;
  }
  p.pitch = 0;
  p.roll = 0;
  p.w = 1;
  p.h = 1.5;
  p.smear = 0;
  // Encendidos los que se pueden jugar ya; los que nunca se abrieron esperan a oscuras.
  const idle = c.installed ? 0.86 : c.played ? 0.42 : 0.2;
  p.bright = lerp(Math.max(idle, hover * 0.85), 1, near);
  p.gray = lerp(c.installed ? 0 : c.played ? 0.3 : 0.75, 0, Math.max(near, hover));
  p.edge = lerp(0.55, 1.15, Math.max(near, hover));
}

// ── Muro ────────────────────────────────────────────────────────────

/** Filas del muro según cuántos juegos hay. */
export const wallRows = (count: number) => (count <= 12 ? 2 : count <= 40 ? 3 : 4);

const WALL_GAP = 1.13;
const WALL_HEIGHT = 0.69;
const WALL_TOP = 0.78;

/** Límites del desplazamiento del muro, en columnas: los extremos no dejan medio muro vacío. */
export function wallRange(count: number, aspect: number): { min: number; max: number; half: number } {
  const rows = wallRows(count);
  const cols = Math.ceil(count / rows);
  const half = (aspect * rows * 1.5) / WALL_HEIGHT / 2 / 1.1;
  const middle = (cols - 1) / 2;
  if (cols <= half * 2) return { min: middle, max: middle, half };
  return { min: half - 0.9, max: cols - half - 0.1, half };
}

export function wallPose(p: Pose, c: Card, f: Frame) {
  const rows = wallRows(f.count);
  const col = Math.floor(c.index / rows);
  const row = c.index % rows;
  const pop = c.index === f.target ? 1 : 0;
  const lit = Math.max(pop, f.hover === c.index ? 0.75 : 0);

  const gap = WALL_GAP;
  const height = rows * 1.5 * gap;
  const depth = depthFor(f, height, WALL_HEIGHT);
  const radius = depth * 1.5;
  const angle = ((col - f.scroll) * gap) / radius;
  const r = radius - lit * depth * (pop ? 0.17 : 0.05);
  const ahead = depth - radius + Math.cos(angle) * r;
  const row0 = WALL_TOP - ((row + 0.5) * 2 * WALL_HEIGHT) / rows;
  // Al adelantarse conserva su lugar en la pantalla, apenas corrida hacia el centro.
  p.x = f.camX + Math.sin(angle) * r * (1 - pop * 0.12);
  p.z = f.camZ - ahead;
  p.y = atY(f, lerp(row0, WALL_TOP - WALL_HEIGHT, pop * 0.14), ahead);
  p.yaw = -angle * 0.92;
  p.pitch = 0;
  p.roll = 0;
  p.w = 1;
  p.h = 1.5;
  p.smear = 0;
  p.alpha = 1 - smoothstep(0.75, 1.35, Math.abs(angle));
  p.blur = 0;
  const idle = c.installed ? 0.9 : c.played ? 0.46 : 0.24;
  p.bright = lerp(idle, 1, lit);
  p.gray = lerp(c.installed ? 0 : c.played ? 0.3 : 0.75, 0, lit);
  p.edge = lerp(0.35, 1.3, lit);
}

// ── Ficha ───────────────────────────────────────────────────────────

export function detailPose(p: Pose, c: Card, f: Frame) {
  timePose(p, c, f);
  const near = 1 - smoothstep(0, 1, Math.abs(c.index - f.focus));
  if (near > 0.5) {
    if (f.opens) {
      // La portada avanza hasta envolver la pantalla y se funde con su panorama.
      const depth = 0.62;
      p.x = atX(f, 0.02, depth);
      p.y = atY(f, 0.05, depth);
      p.z = f.camZ - depth;
      p.alpha = 0;
      p.blur = 4;
      p.edge = 0;
    } else {
      const depth = depthFor(f, 1.5, 0.66);
      p.x = atX(f, 0.52, depth);
      p.y = atY(f, 0.02, depth);
      p.z = f.camZ - depth;
      p.yaw = 0.16;
    }
    return;
  }
  p.y -= 2.6;
  p.z -= 3;
  p.alpha = 0;
  p.blur = 3;
}

// ── Espectro (perfil) ───────────────────────────────────────────────

const LINES_DEPTH = 6.4;
const LINES_EDGE = 0.88;
const LINES_BASE = 0.03;
const LINES_HEIGHT = 1.95;
const LINES_MIN = 0.05;

/** La mayor escala con la que ninguna línea entra al panel. Es una sola: las proporciones no cambian. */
export function linesScale(energies: number[], f: Frame, ceiling: Ceiling): number {
  const room = atY(f, ceiling.y, LINES_DEPTH) - LINES_BASE - LINES_MIN;
  let scale = LINES_HEIGHT;
  energies.forEach((energy, i) => {
    const nx = ((i + 1) / energies.length) * 2 * LINES_EDGE - LINES_EDGE;
    if (nx > ceiling.x && energy > 0) scale = Math.min(scale, room / energy);
  });
  return Math.max(scale, 0.3);
}

export function spectrumPose(p: Pose, c: Card, f: Frame) {
  // Cada juego es una línea de emisión: su color es su portada y su altura, tus horas.
  const depth = LINES_DEPTH;
  const left = atX(f, -LINES_EDGE, depth);
  const right = atX(f, LINES_EDGE, depth);
  const slot = (right - left) / Math.max(f.count, 1);
  const line = clamp(slot * 0.42, 0.012, 0.06);
  // Lupa: la línea bajo el cursor se abre hasta volver a ser portada.
  const open = f.hover === c.index ? 1 : 0;
  const push = f.hover >= 0 ? Math.sign(c.index - f.hover) * 0.44 * (1 - open) * Math.exp(-Math.abs(c.index - f.hover) * slot * 0.55) : 0;
  const base = LINES_BASE;
  const height = lerp(LINES_MIN + c.energy * f.lines, 1.2, open);
  p.x = left + (c.index + 0.5) * slot + push;
  p.z = f.camZ - depth + open * 0.35;
  p.y = base + height / 2 + open * 0.12;
  p.yaw = 0;
  p.pitch = 0;
  p.roll = 0;
  p.w = lerp(line, 0.8, open);
  p.h = height;
  p.alpha = 1;
  p.bright = lerp(1.25 + c.energy * 0.9, 1, open);
  p.gray = 0;
  p.blur = 0;
  p.smear = 1 - open;
  p.edge = open;
}

// ── Lanzamiento ─────────────────────────────────────────────────────

export function launchPose(p: Pose, c: Card, f: Frame) {
  const near = Math.abs(c.index - f.focus) < 0.5;
  if (near) {
    const depth = depthFor(f, 1.5, 0.5);
    p.x = atX(f, 0, depth);
    p.y = atY(f, 0.16, depth) + Math.sin(f.time * 0.9) * 0.02;
    p.z = f.camZ - depth;
    p.yaw = Math.sin(f.time * 0.45) * 0.1;
    p.w = 1;
    p.h = 1.5;
    p.pitch = 0;
    p.roll = 0;
    p.alpha = 1;
    p.bright = 1.05;
    p.edge = 1.4;
    p.gray = 0;
    p.blur = 0;
    p.smear = 0;
    return;
  }
  // Las demás portadas se estiran en cintas de luz y forman el túnel.
  const angle = c.seed * Math.PI * 2 + c.index * 2.399;
  const radius = 1.7 + hash(c.index * 3.7) * 3.4;
  const span = 46;
  const flow = (hash(c.index * 1.9) * span + f.travel * (0.8 + 0.4 * c.seed)) % span;
  const length = 1.2 + f.warp * 15;
  p.x = f.camX + Math.cos(angle) * radius;
  p.y = f.camY + Math.sin(angle) * radius;
  p.z = f.camZ - span + flow;
  p.yaw = Math.PI / 2;
  p.pitch = 0;
  p.roll = angle;
  p.w = length;
  p.h = 0.1 + 0.34 * c.seed * c.seed;
  // El túnel existe solo mientras se viaja.
  p.alpha = smoothstep(0, 9, flow) * (1 - smoothstep(span - 2.5, span - 0.5, flow)) * smoothstep(0, 0.08, f.warp);
  p.bright = 0.8 + f.warp * 0.9;
  p.gray = 0;
  p.blur = 0;
  p.smear = 1;
  p.edge = 0;
}

// ── Inicio y juegos filtrados ───────────────────────────────────────

/** Fuera de escena: hundida en el agua, lejos. */
export function hiddenPose(p: Pose, c: Card, f: Frame) {
  const angle = c.seed * Math.PI * 2;
  p.x = f.camX + Math.cos(angle) * (4 + c.seed * 9);
  p.z = f.camZ - 14 - hash(c.index + 4.2) * 12;
  p.y = -1.2;
  p.yaw = angle * 0.2;
  p.pitch = -0.6;
  p.roll = 0;
  p.w = 0.8;
  p.h = 1.2;
  p.alpha = 0;
  p.bright = 0.2;
  p.gray = 0.6;
  p.blur = 2;
  p.smear = 0;
  p.edge = 0;
}

export const LAYOUTS: Record<ViewName, (p: Pose, c: Card, f: Frame) => void> = {
  login: hiddenPose,
  time: timePose,
  wall: wallPose,
  detail: detailPose,
  // Foros y configuraciones: las portadas se sumergen y dejan el espacio para leer.
  calm: hiddenPose,
  spectrum: spectrumPose,
  launch: launchPose,
};
