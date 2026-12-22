// Utilidades numéricas del motor: interpolación, resortes y ruido determinista.

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix = lerp;

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Acercamiento exponencial, independiente de los fps. `rate` = velocidad (1/s). */
export const approach = (current: number, target: number, rate: number, dt: number) =>
  target + (current - target) * Math.exp(-rate * dt);

/** Ángulo equivalente a `to` más cercano a `from` (evita giros de más de media vuelta). */
export function nearestAngle(from: number, to: number): number {
  const turn = Math.PI * 2;
  return to + Math.round((from - to) / turn) * turn;
}

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Número pseudoaleatorio estable en [0, 1) para un índice. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Resorte con amortiguación crítica: llega rápido y sin rebotar. */
export class Spring {
  value: number;
  target: number;
  velocity = 0;

  constructor(
    value: number,
    /** Frecuencia (rad/s): más alto, más rápido. */
    public omega = 10,
  ) {
    this.value = value;
    this.target = value;
  }

  step(dt: number): number {
    const x = this.value - this.target;
    const e = Math.exp(-this.omega * dt);
    const k = (this.velocity + this.omega * x) * dt;
    this.velocity = (this.velocity - this.omega * k) * e;
    this.value = this.target + (x + k) * e;
    return this.value;
  }

  snap(value: number) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  get settled(): boolean {
    return Math.abs(this.value - this.target) < 0.0005 && Math.abs(this.velocity) < 0.0005;
  }
}
