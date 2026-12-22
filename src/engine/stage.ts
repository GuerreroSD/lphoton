// Escena de LPhoton: un único espacio 3D que vive detrás de todas las pantallas.
// La biblioteca, la ficha, el perfil y el lanzamiento son posiciones distintas de
// las mismas portadas, de modo que nunca hay un corte entre una y otra.
//
// React le dice qué mostrar (vista, orden, juego enfocado) y ella resuelve el
// movimiento. Dibuja solo cuando hace falta: con la ventana oculta o sin foco se detiene.

import { bindTexture, createTarget, deleteTarget, Program, type GL, type Target } from "./gl";
import {
  hiddenPose, LAYOUTS, linesScale, Pose, wallRange, wallRows, type Card, type Ceiling, type Frame, type ViewName,
} from "./layouts";
import { LAUNCH_AT_REST, LOOK_KEYS, LOOKS, type Look } from "./looks";
import { approach, clamp, easeInOutCubic, hash, lerp, nearestAngle, smoothstep, Spring } from "./math";
import * as glsl from "./shaders";
import {
  CoverSheet, HeroCache, LABEL_ASPECT, LabelArray, loadSharpCover,
  type Hero, type Picture, type Rgb, type StageGame,
} from "./textures";

export type { ViewName } from "./layouts";
export type { StageGame } from "./textures";

export interface StageGroup {
  /** Rótulo dentro de la escena (p. ej. el año). */
  label: string;
  /** Posición del primer juego del grupo. */
  start: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Beams {
  steam: number;
  epic: number;
  gog: number;
  merged: number;
}

interface Item {
  game: StageGame;
  card: Card;
  /** Posición en la lista visible; -1 si un filtro lo oculta. */
  index: number;
  pose: Pose;
  from: Pose;
  start: number;
  duration: number;
  arc: number;
}

const FLOATS = 20;
const PHOTONS = 900;
/** Cintas de luz que necesita el túnel del lanzamiento para verse lleno. */
const RIBBONS = 90;
const BLOOM_LEVELS = 5;
const MAX_PIXELS = 2560 * 1440;
/** En pantallas de 120 Hz o más se dibuja un cuadro de cada dos: se ve igual y cuesta la mitad. */
const MIN_FRAME_MS = 8.9;
/** En reposo, el agua y el polvo siguen vivos a unos 30 cuadros por segundo… */
const IDLE_GAP_MS = 26;
/** …hasta que nadie usa la ventana: la escena se aquieta y deja de gastar CPU y GPU. */
const SLEEP_AFTER_MS = 20_000;
const SETTLE_MS = 1_600;

/** Colores de la interfaz (vienen de tokens.css, ver components/Scene.tsx), en espacio lineal. */
export interface StagePalette {
  void: Rgb;
  daylight: Rgb;
  ink: Rgb;
  inkOnLight: Rgb;
  /** Steam, Epic y GOG en la pantalla de inicio. */
  beams: [Rgb, Rgb, Rgb];
}

const GRAY: Rgb = [0.5, 0.5, 0.5];
const REST_TINT: Rgb = [0.1, 0.24, 0.42];

const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export class Stage {
  private canvas: HTMLCanvasElement | null = null;
  private gl: GL | null = null;
  private programs: Record<"world" | "cover" | "glow" | "photon" | "beam" | "down" | "up" | "final", Program> | null = null;
  private covers!: CoverSheet;
  private heroes!: HeroCache;
  private labels!: LabelArray;
  private rest!: Picture;
  private instances!: WebGLBuffer;
  private coverVao!: WebGLVertexArrayObject;
  private emptyVao!: WebGLVertexArrayObject;
  private data = new Float32Array(FLOATS * 64);
  private scene: Target | null = null;
  private bloom: Target[] = [];
  private hdr = true;
  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private lastDraw = 0;
  private activeUntil = 0;
  private sleepAt = 0;
  /** Ritmo del movimiento de fondo: baja a 0 antes de dormir. */
  private pace = 1;
  private slow = 0;
  private scale = 1;
  private resized = true;
  private observer: ResizeObserver | null = null;

  private library: StageGame[] = [];
  private items = new Map<string, Item>();
  private order: Item[] = [];
  /** Con pocos juegos, cada uno aporta varias cintas al túnel del lanzamiento. */
  private echoes: { item: Item; card: Card; pose: Pose }[] = [];
  private echoMix = 0;
  private groups: StageGroup[] = [];
  private maxMinutes = 1;

  private palette: StagePalette = {
    void: [0, 0, 0], daylight: [1, 1, 1], ink: [1, 1, 1], inkOnLight: [0, 0, 0], beams: [GRAY, GRAY, GRAY],
  };
  private still = false;
  private scroll = new Spring(0, 9);
  private view: ViewName = "login";
  private look: Look = { ...LOOKS.login };
  private focus = new Spring(0, 11);
  private focusId: string | null = null;
  private hoverId: string | null = null;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0, inside: 0 };
  private light = 0;
  private lightTarget = 0;
  private warp = new Spring(0, 2);
  private travel = 0;
  private charge = 0;
  private chargeTarget = 0;
  private flashAt = 0;
  private flash = 0;
  private beamFrom: Point[] = [{ x: -0.5, y: 0.4 }, { x: -0.5, y: 0.2 }, { x: -0.5, y: 0 }];
  private beamMeet: Point = { x: 0.06, y: 0.2 };
  private beams: Beams = { steam: 0, epic: 0, gog: 0, merged: 0 };
  private beamsTarget: Beams = { steam: 0, epic: 0, gog: 0, merged: 0 };
  private ripples = new Float32Array(16);
  private ripple = 0;
  private sheen = 2;
  private tint: Rgb = REST_TINT;
  private heroA: Picture | null = null;
  private heroB: Picture | null = null;
  private heroNext: Hero | null = null;
  private heroMix = 1;
  private heroSeed = 0;
  private heroOf: string | null = null;
  private heroTimer: ReturnType<typeof setTimeout> | undefined;
  private reveal: [number, number] = [0, 0.2];
  private opens = true;
  private sharp: Picture | null = null;
  private sharpId: string | null = null;
  private sharpMix = 0;
  private time = 0;
  private ceiling: Ceiling = { x: 1, y: 1 };
  private readonly scratch = new Pose();
  private readonly frame: Frame = {
    aspect: 1.6, fx: 1, fy: 1, vx: 0, vy: 0, camX: 0, camY: 1, camZ: 0,
    time: 0, focus: 0, target: 0, scroll: 0, count: 0, hover: -1, travel: 0, warp: 0, lines: 1, opens: true,
  };

  /** Se llama tras cada cuadro: para alinear textos del DOM con la escena. */
  readonly onFrame = new Set<() => void>();
  onReady: (() => void) | null = null;
  onLost: (() => void) | null = null;

  // ── Montaje ───────────────────────────────────────────────────────

  /** Devuelve false si este equipo no puede dibujar la escena (se usa la vista plana). */
  attach(canvas: HTMLCanvasElement): boolean {
    this.detach();
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    });
    if (!gl) return false;
    this.canvas = canvas;
    this.gl = gl;
    this.hdr = gl.getExtension("EXT_color_buffer_float") !== null;
    canvas.addEventListener("webglcontextlost", this.handleLost);
    canvas.addEventListener("webglcontextrestored", this.handleRestored);
    this.observer = new ResizeObserver(() => {
      this.resized = true;
      this.wake();
    });
    this.observer.observe(canvas);
    document.addEventListener("visibilitychange", this.handleVisibility);
    window.addEventListener("focus", this.handleVisibility);
    this.build();
    this.handleVisibility();
    return true;
  }

  detach() {
    this.halt();
    clearTimeout(this.heroTimer);
    this.observer?.disconnect();
    document.removeEventListener("visibilitychange", this.handleVisibility);
    window.removeEventListener("focus", this.handleVisibility);
    this.canvas?.removeEventListener("webglcontextlost", this.handleLost);
    this.canvas?.removeEventListener("webglcontextrestored", this.handleRestored);
    if (this.gl) {
      this.covers.dispose();
      this.heroes.dispose();
      this.labels.dispose();
      this.gl.deleteTexture(this.rest.texture);
      if (this.sharp) this.gl.deleteTexture(this.sharp.texture);
      deleteTarget(this.gl, this.scene);
      this.bloom.forEach((t) => deleteTarget(this.gl!, t));
      if (this.programs) Object.values(this.programs).forEach((p) => this.gl!.deleteProgram(p.handle));
    }
    this.forget();
    this.gl = null;
    this.canvas = null;
  }

  private forget() {
    this.programs = null;
    this.scene = null;
    this.bloom = [];
    this.heroA = this.heroB = this.heroNext = null;
    this.heroOf = null;
    this.heroMix = 1;
    this.sharp = null;
    this.sharpId = null;
  }

  private build() {
    const gl = this.gl!;
    const make = (name: string, v: string, f: string) => new Program(gl, name, v, f);
    this.programs = {
      world: make("mundo", glsl.SCREEN_VERTEX, glsl.WORLD_FRAGMENT),
      cover: make("portadas", glsl.COVER_VERTEX, glsl.COVER_FRAGMENT),
      glow: make("halo", glsl.GLOW_VERTEX, glsl.GLOW_FRAGMENT),
      photon: make("fotones", glsl.PHOTON_VERTEX, glsl.PHOTON_FRAGMENT),
      beam: make("haces", glsl.SCREEN_VERTEX, glsl.BEAM_FRAGMENT),
      down: make("brillo-1", glsl.SCREEN_VERTEX, glsl.DOWN_FRAGMENT),
      up: make("brillo-2", glsl.SCREEN_VERTEX, glsl.UP_FRAGMENT),
      final: make("final", glsl.SCREEN_VERTEX, glsl.FINAL_FRAGMENT),
    };
    this.covers = new CoverSheet(gl);
    this.covers.priority = (id) => {
      const item = this.items.get(id);
      return !item || item.index < 0 ? 1e6 : Math.abs(item.index - this.focus.target);
    };
    this.heroes = new HeroCache(gl);
    this.labels = new LabelArray(gl);
    this.rest = this.restPicture(gl);
    this.heroA = this.heroB = this.rest;

    this.emptyVao = gl.createVertexArray()!;
    this.coverVao = gl.createVertexArray()!;
    this.instances = gl.createBuffer()!;
    gl.bindVertexArray(this.coverVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    [3, 3, 3, 3, 4, 4].reduce((offset, size, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
      gl.vertexAttribDivisor(location, 1);
      return offset + size;
    }, 0);
    gl.bindVertexArray(null);

    if (this.library.length > 0) this.covers.sync(this.library);
    void this.labels.set(this.groups.map((g) => g.label)).then(() => this.wake());
    this.requestHero(0);
    this.resized = true;
  }

  /** Luz de reposo, antes de tener un juego activo. */
  private restPicture(gl: GL): Picture {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#05070f";
    ctx.fillRect(0, 0, 128, 64);
    for (const [x, y, r, color] of [
      [30, 46, 60, "0 240 255"],
      [70, 40, 58, "110 70 240"],
      [104, 48, 52, "255 0 127"],
    ] as const) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgb(${color} / 0.55)`);
      g.addColorStop(1, `rgb(${color} / 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 64);
    }
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Ya nace difusa: más desenfoque mostraría los bloques de los niveles pequeños.
    return { texture, aspect: 2, top: 1 };
  }

  private readonly handleLost = (e: Event) => {
    e.preventDefault();
    this.halt();
    this.forget();
    this.onLost?.();
  };

  private readonly handleRestored = () => {
    this.build();
    this.handleVisibility();
  };

  private readonly handleVisibility = () => {
    if (document.hidden) this.halt();
    else this.wake(300);
  };

  /** Hay movimiento: dibujar a la frecuencia de la pantalla un momento más. */
  private wake(ms = 1400) {
    this.activeUntil = Math.max(this.activeUntil, performance.now() + ms);
    this.sleepAt = this.activeUntil + SLEEP_AFTER_MS;
    if (this.programs && !this.raf && !document.hidden) this.schedule(0);
  }

  private schedule(delay: number) {
    this.halt();
    if (delay > 0) this.timer = setTimeout(() => this.schedule(0), delay);
    else this.raf = requestAnimationFrame(this.tick);
  }

  private halt() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.raf = 0;
  }

  // ── Órdenes desde la interfaz ─────────────────────────────────────

  setPalette(palette: StagePalette) {
    this.palette = palette;
    this.wake();
  }

  /** Movimiento reducido: sin viajes, túnel ni destello; el agua se detiene y los cambios son inmediatos. */
  setReducedMotion(still: boolean) {
    this.still = still;
    this.wake();
  }

  setLibrary(games: StageGame[]) {
    this.library = games;
    this.maxMinutes = Math.max(60, ...games.map((g) => g.minutes));
    const seen = new Set<string>();
    games.forEach((game, i) => {
      seen.add(game.id);
      const card = {
        installed: game.installed,
        played: game.lastPlayed > 0 || game.minutes > 0,
        energy: (game.minutes / this.maxMinutes) ** 0.42,
      };
      const item = this.items.get(game.id);
      if (item) {
        item.game = game;
        Object.assign(item.card, card);
        return;
      }
      const seed = hash(i + 1.37);
      const fresh: Item = {
        game,
        card: { index: i, seed, ...card },
        index: -1,
        pose: new Pose(),
        from: new Pose(),
        start: 0,
        duration: 0,
        arc: 0,
      };
      hiddenPose(fresh.pose, fresh.card, this.frame);
      this.items.set(game.id, fresh);
    });
    for (const id of this.items.keys()) if (!seen.has(id)) this.items.delete(id);
    if (this.gl && this.programs) this.covers.sync(games);
    this.wake();
  }

  /** Juegos visibles, en orden, y los rótulos que los separan. */
  setOrder(ids: string[], groups: StageGroup[]) {
    const next = ids.map((id) => this.items.get(id)).filter((i): i is Item => i !== undefined);
    const same = next.length === this.order.length && next.every((item, i) => item === this.order[i]);
    const labels = groups.map((g) => g.label).join("|") === this.groups.map((g) => g.label).join("|");
    this.groups = groups;
    if (!labels && this.gl && this.programs) void this.labels.set(groups.map((g) => g.label)).then(() => this.wake());
    if (same) return;
    this.items.forEach((item) => (item.index = -1));
    next.forEach((item, i) => {
      item.index = i;
      item.card.index = i;
    });
    this.order = next;
    const at = this.focusId ? (this.items.get(this.focusId)?.index ?? -1) : -1;
    this.focus.snap(at >= 0 ? at : 0);
    this.centerWall(true);
    this.transition(850, 0.35);
  }

  setView(view: ViewName) {
    if (view === this.view) return;
    const before = this.view;
    this.view = view;
    if (view === "wall") this.centerWall(true);
    const morph = view === "wall" || view === "spectrum" || before === "wall" || before === "spectrum";
    this.transition(view === "launch" ? 1100 : view === "detail" || before === "detail" ? 760 : 1050, morph ? 1 : 0.3);
    if (view === "launch") {
      this.travel = 0;
      this.flash = 0;
      this.flashAt = 0;
      // El viaje sigue aunque la tienda abra una ventana encima, pero no para siempre.
      if (!this.still) this.wake(45_000);
    } else {
      this.warp.target = 0;
      this.flashAt = 0;
      this.activeUntil = 0;
    }
    this.wake(2200);
    this.chargeTarget = 0;
    this.hoverId = null;
    this.updateOpens();
  }

  get currentView(): ViewName {
    return this.view;
  }

  /** Juego enfocado: la cámara viaja hasta él y su arte ilumina la escena. */
  setFocus(id: string | null, how: "glide" | "jump" | "voyage" = "glide") {
    if (id === this.focusId && how === "glide") return;
    this.focusId = id;
    const item = id ? this.items.get(id) : undefined;
    if (item && item.index >= 0) {
      if (item.index !== this.focus.target) {
        // Los viajes largos tardan un poco más, pero nunca aburren.
        const distance = Math.abs(item.index - this.focus.value);
        this.focus.omega = how === "voyage" ? 2.6 : distance > 12 ? 5.2 : distance > 3 ? 8 : 11;
        this.focus.target = item.index;
      }
      if (how === "jump" || this.still) this.focus.snap(item.index);
      this.centerWall(false);
      this.addRipple(item.pose.x, item.pose.z, 0.9);
    }
    this.sheen = -0.5;
    this.requestHero(how === "jump" ? 0 : how === "voyage" ? 900 : 140);
    this.updateOpens();
    this.wake(2200);
  }

  /** Al abrir LPhoton: la cámara llega desde el pasado hasta el juego enfocado. */
  arrive() {
    if (this.still || this.order.length < 6) return;
    const to = this.focus.target;
    this.focus.snap(Math.min(to + 16, this.order.length - 1));
    this.focus.target = to;
    this.focus.omega = 3.6;
    this.wake(4000);
  }

  /** Trae al muro la columna enfocada, solo si está fuera de la vista (o siempre, con `force`). */
  private centerWall(force: boolean) {
    if (this.order.length === 0) return;
    const { min, max, half } = wallRange(this.order.length, this.frame.aspect);
    const column = Math.floor(this.focus.target / wallRows(this.order.length));
    let to = this.scroll.target;
    if (force) to = column;
    else if (column < to - half + 1.4) to = column + half - 1.4;
    else if (column > to + half - 1.4) to = column - half + 1.4;
    this.scroll.target = clamp(to, min, max);
    if (force) this.scroll.snap(this.scroll.target);
  }

  /** Desplaza el muro (en columnas). */
  scrollWall(columns: number) {
    const { min, max } = wallRange(this.order.length, this.frame.aspect);
    this.scroll.target = clamp(this.scroll.target + columns, min, max);
    this.wake();
  }

  setHover(id: string | null) {
    if (id === this.hoverId) return;
    this.hoverId = id;
    this.wake();
  }

  /** Cursor en ndc (-1..1); null cuando sale de la ventana. */
  setPointer(at: { x: number; y: number } | null) {
    this.pointer.tx = at?.x ?? 0;
    this.pointer.ty = at?.y ?? 0;
    this.pointer.inside = at ? 1 : 0;
    this.wake(500);
  }

  setTheme(light: boolean) {
    this.lightTarget = light ? 1 : 0;
    // Al abrir ya nace con su tema: sin pasar de la noche al día.
    if (this.lastDraw === 0) this.light = this.lightTarget;
    this.wake();
  }

  /** Velocidad del lanzamiento, como fracción de la velocidad de la luz (0..1). */
  setWarp(beta: number) {
    this.warp.target = this.still ? 0 : clamp(beta, 0, 0.985);
    this.wake(4000);
  }

  get speed(): number {
    return this.warp.value;
  }

  /** El juego está listo para salir: la escena toma impulso. */
  setCharge(on: boolean) {
    this.chargeTarget = on && !this.still ? 1 : 0;
    this.wake(on ? 6000 : 900);
  }

  /** Llegada: un destello que se apaga en negro antes de que se cierre la ventana. */
  fireFlash() {
    if (this.still) return;
    this.flashAt = performance.now();
    this.wake(3000);
  }

  setBeams(beams: Partial<Beams>) {
    Object.assign(this.beamsTarget, beams);
    this.wake(3000);
  }

  /** De dónde nace cada haz y dónde se juntan (ndc). */
  setBeamPath(from: Point[], meet: Point) {
    this.beamFrom = from;
    this.beamMeet = meet;
    this.wake();
  }

  /** Espacio que ocupa el panel del perfil: las líneas a su altura no lo tocan (ndc). */
  setCeiling(ceiling: Ceiling) {
    this.ceiling = ceiling;
    this.wake();
  }

  // ── Consultas ─────────────────────────────────────────────────────

  /** Juego bajo un punto de la pantalla (ndc). */
  pick(nx: number, ny: number): string | null {
    const f = this.frame;
    if (this.view === "spectrum") return this.pickLine(nx, ny);
    if (this.view !== "time" && this.view !== "wall") return null;
    const [cx, cy, cz, yaw] = this.camera();
    const rx = (nx - f.vx) / f.fx;
    const dy = (ny - f.vy) / f.fy;
    const dx = Math.sin(yaw) + Math.cos(yaw) * rx;
    const dz = -Math.cos(yaw) + Math.sin(yaw) * rx;
    let best: string | null = null;
    let bestT = Infinity;
    for (const item of this.order) {
      const p = item.pose;
      if (p.alpha < 0.35 || p.smear > 0.5) continue;
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      // Plano de la portada (las vistas donde se elige no usan pitch ni roll).
      const nxp = sin;
      const nzp = cos;
      const denom = dx * nxp + dz * nzp;
      if (Math.abs(denom) < 1e-5) continue;
      const t = ((p.x - cx) * nxp + (p.z - cz) * nzp) / denom;
      if (t <= 0 || t >= bestT) continue;
      const u = (cx + dx * t - p.x) * cos - (cz + dz * t - p.z) * sin;
      const v = cy + dy * t - p.y;
      if (Math.abs(u) <= p.w / 2 && Math.abs(v) <= p.h / 2) {
        best = item.game.id;
        bestT = t;
      }
    }
    return best;
  }

  private pickLine(nx: number, ny: number): string | null {
    // En el espectro basta con la columna: las líneas son muy finas.
    if (this.order.length === 0 || ny > 0.1 || Math.abs(nx) > 0.9) return null;
    const slot = 1.76 / this.order.length;
    return this.order[clamp(Math.floor((nx + 0.88) / slot), 0, this.order.length - 1)].game.id;
  }

  /** Rectángulo de una portada en píxeles CSS (para anclar textos). */
  rectOf(id: string): { x: number; y: number; width: number; height: number; alpha: number } | null {
    const item = this.items.get(id);
    if (!item || !this.canvas) return null;
    const { pose: p } = item;
    const [cx, cy, cz, yaw] = this.camera();
    const f = this.frame;
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    const hx = (Math.cos(p.yaw) * p.w) / 2;
    const hz = (-Math.sin(p.yaw) * p.w) / 2;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const s of [-1, 1]) {
      const qx = p.x + hx * s - cx;
      const qz = p.z + hz * s - cz;
      const d = Math.sin(yaw) * qx - Math.cos(yaw) * qz;
      if (d < 0.1) return null;
      const sx = ((Math.cos(yaw) * qx + Math.sin(yaw) * qz) / d) * f.fx + f.vx;
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      for (const v of [-1, 1]) {
        const sy = ((p.y + (v * p.h) / 2 - cy) / d) * f.fy + f.vy;
        y0 = Math.min(y0, sy);
        y1 = Math.max(y1, sy);
      }
    }
    return {
      x: (x0 * 0.5 + 0.5) * W,
      y: (0.5 - y1 * 0.5) * H,
      width: ((x1 - x0) / 2) * W,
      height: ((y1 - y0) / 2) * H,
      alpha: p.alpha,
    };
  }

  /** Color propio de un juego en sRGB (para el DOM), o null si aún no carga su portada. */
  colorOf(id: string): string | null {
    const slot = this.gl && this.programs ? this.covers.get(id) : undefined;
    if (!slot || slot.state === "waiting" || slot.state === "loading") return null;
    const c = slot.tint.map((v) => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
    return `rgb(${c.join(" ")})`;
  }

  /** ¿Está este juego en la formación actual? */
  includes(id: string): boolean {
    return (this.items.get(id)?.index ?? -1) >= 0;
  }

  /** Juego vecino en el orden actual, o null en los extremos. */
  neighbor(id: string, step: number): string | null {
    const at = this.items.get(id)?.index ?? -1;
    return at < 0 ? null : (this.order[at + step]?.game.id ?? null);
  }

  get rows(): number {
    return wallRows(this.order.length);
  }

  /** Posición continua del foco en la lista (para el espectro). */
  get focusPosition(): number {
    return this.focus.value;
  }

  get element(): HTMLCanvasElement | null {
    return this.canvas;
  }

  // ── Movimiento ────────────────────────────────────────────────────

  private transition(duration: number, arc: number) {
    if (this.still) duration = 1;
    const now = performance.now();
    for (const item of this.items.values()) {
      item.from.copy(item.pose);
      const spread = item.index < 0 || this.still ? 0 : Math.min(Math.abs(item.index - this.focus.target) * 9, 420);
      item.start = now + spread + item.card.seed * 90;
      item.duration = duration;
      item.arc = arc;
    }
    this.wake(duration + 900);
  }

  private updateOpens() {
    const game = this.focusId ? this.items.get(this.focusId)?.game : undefined;
    if (!game) return;
    const hero = this.programs ? this.heroes.peek(game.id) : undefined;
    const opens = hero ? hero.real : game.heroUrl !== "";
    if (opens !== this.opens) {
      this.opens = opens;
      if (this.view === "detail") this.transition(700, 0);
    }
  }

  private addRipple(x: number, z: number, strength: number) {
    if (this.still) return;
    this.ripples.set([x, z, 0, strength], (this.ripple++ % 4) * 4);
  }

  private libraryVisible(): boolean {
    if (this.order.length === 0) return false;
    const slot = this.covers.get(this.order[clamp(Math.round(this.focus.value), 0, this.order.length - 1)].game.id);
    return slot !== undefined && slot.state !== "waiting" && slot.state !== "loading";
  }

  private requestHero(delay: number) {
    clearTimeout(this.heroTimer);
    const id = this.focusId;
    if (!id || !this.programs || id === this.heroOf) return;
    this.heroTimer = setTimeout(async () => {
      const game = this.items.get(id)?.game;
      if (!game || !this.programs) return;
      const [hero, sharp] = await Promise.all([
        this.heroes.get(game),
        this.sharpId === id ? null : loadSharpCover(this.gl!, game),
      ]);
      if (this.focusId !== id || !this.gl || !this.programs) {
        if (sharp) this.gl?.deleteTexture(sharp.texture);
        return;
      }
      if (sharp) {
        if (this.sharp) this.gl.deleteTexture(this.sharp.texture);
        this.sharp = sharp;
        this.sharpId = id;
        this.sharpMix = 0;
      }
      if (hero) {
        this.heroNext = hero;
        this.heroOf = id;
      }
      this.updateOpens();
      this.wake(2200);
    }, delay);
  }

  private camera(): [number, number, number, number] {
    // El cursor desplaza apenas la cámara: se nota la profundidad.
    const { x, y } = this.pointer;
    const sway = this.still ? 0 : this.view === "launch" ? 0.25 : 1;
    const dx = x * 0.16 * sway;
    return [dx, Math.max(0.25, this.look.camY + y * 0.07 * sway), 0, -Math.atan(dx / 5.4)];
  }

  private step(now: number, dt: number) {
    const { still } = this;
    if (!still) this.time += dt * this.pace;
    const target = this.view === "launch" && this.warp.target === 0 ? LAUNCH_AT_REST : LOOKS[this.view];
    for (const k of LOOK_KEYS) this.look[k] = still ? target[k] : approach(this.look[k], target[k], 4.2, dt);
    this.pointer.x = approach(this.pointer.x, this.pointer.tx, 5, dt);
    this.pointer.y = approach(this.pointer.y, this.pointer.ty, 5, dt);
    this.light = approach(this.light, this.lightTarget, 5, dt);
    this.charge = approach(this.charge, this.chargeTarget, this.chargeTarget ? 3 : 6, dt);
    this.focus.step(dt);
    this.scroll.step(dt);
    this.warp.step(dt);
    this.travel += dt * (this.charge * 1.6 + this.warp.value * 46 + (this.view === "launch" ? 2.5 : 0));
    this.sheen = still ? 2 : this.sheen + dt * 1.25;
    this.flash = this.flashAt ? clamp((now - this.flashAt) / 1150) : 0;
    for (const k of ["steam", "epic", "gog", "merged"] as const)
      this.beams[k] = approach(this.beams[k], this.beamsTarget[k], 2.6, dt);
    for (let i = 0; i < 4; i++) {
      this.ripples[i * 4 + 2] += dt;
      if (this.ripples[i * 4 + 2] > 5) this.ripples[i * 4 + 3] = 0;
    }

    const slot = this.focusId ? this.covers.get(this.focusId) : undefined;
    const tint = slot && slot.state !== "waiting" && slot.state !== "loading" ? slot.tint : REST_TINT;
    this.tint = mixRgb(this.tint, tint, 1 - Math.exp(-3.5 * dt));
    this.sharpMix = approach(this.sharpMix, this.sharpId === this.focusId ? 1 : 0, 6, dt);

    // Un panorama a la vez: si llega otro a mitad del cambio, el actual se apura.
    if (this.heroNext && this.heroMix >= 1) {
      this.heroA = this.heroB;
      this.heroB = this.heroNext;
      this.heroNext = null;
      this.heroMix = 0;
      this.heroSeed += 3.7;
      this.heroes.trim([this.heroA, this.heroB]);
      const rect = this.focusId ? this.rectOf(this.focusId) : null;
      if (rect && this.canvas) {
        const f = this.frame;
        const nx = ((rect.x + rect.width / 2) / this.canvas.clientWidth) * 2 - 1;
        const ny = 1 - ((rect.y + rect.height / 2) / this.canvas.clientHeight) * 2;
        this.reveal = [(clamp(nx, -1, 1) - f.vx) / f.fx, Math.abs((clamp(ny, -1, 1) - f.vy) / f.fy)];
      }
    }
    if (this.heroMix < 1) this.heroMix = still ? 1 : Math.min(1, this.heroMix + dt * (this.heroNext ? 3.4 : 1.05));

    const { look, frame: f } = this;
    const canvas = this.canvas!;
    f.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    // Al tomar impulso la lente se cierra un poco: tensión antes de salir.
    const fov = look.fov - this.charge * 1.6 + this.warp.value * 16;
    f.fy = 1 / Math.tan((fov * Math.PI) / 360);
    f.fx = f.fy / f.aspect;
    f.vx = look.vx;
    f.vy = look.vy;
    f.camX = 0;
    f.camY = look.camY;
    f.time = this.time;
    f.focus = this.focus.value;
    f.target = this.focus.target;
    f.scroll = this.scroll.value;
    f.count = this.order.length;
    f.hover = this.hoverId ? (this.items.get(this.hoverId)?.index ?? -1) : -1;
    f.travel = this.travel;
    f.warp = this.warp.value;
    f.opens = this.opens;
    if (this.view === "spectrum") f.lines = linesScale(this.order.map((item) => item.card.energy), f, this.ceiling);

    this.stepEchoes(dt);
    const layout = LAYOUTS[this.view];
    const goal = this.scratch;
    for (const item of this.items.values()) {
      (item.index < 0 ? hiddenPose : layout)(goal, item.card, f);
      const t = item.duration > 0 ? clamp((now - item.start) / item.duration) : 1;
      if (t >= 1) {
        // El giro del cursor sobre las portadas también se suaviza.
        const { bright, gray, edge, w, h, smear, y, x, z } = item.pose;
        item.pose.copy(goal);
        const k = 1 - Math.exp(-14 * dt);
        item.pose.bright = lerp(bright, goal.bright, k);
        item.pose.gray = lerp(gray, goal.gray, k);
        item.pose.edge = lerp(edge, goal.edge, k);
        if (this.view === "spectrum" || this.view === "wall") {
          item.pose.w = lerp(w, goal.w, k);
          item.pose.h = lerp(h, goal.h, k);
          item.pose.smear = lerp(smear, goal.smear, k);
          item.pose.x = lerp(x, goal.x, k);
          item.pose.y = lerp(y, goal.y, k);
          item.pose.z = lerp(z, goal.z, k);
        } else if (this.view === "time") item.pose.y = lerp(y, goal.y, k);
        continue;
      }
      const e = easeInOutCubic(t);
      item.from.yaw = nearestAngle(goal.yaw, item.from.yaw);
      item.from.roll = nearestAngle(goal.roll, item.from.roll);
      const { from } = item;
      item.pose.blend(from, goal, e);
      const lift = Math.sin(Math.PI * e) * item.arc;
      const { seed } = item.card;
      item.pose.y += lift * (0.25 + seed * 0.8);
      item.pose.z += lift * (hash(seed * 91) - 0.5) * 3.4;
      item.pose.roll += lift * (seed - 0.5) * 0.9;
      item.pose.yaw += lift * (hash(seed * 37) - 0.5) * 1.6;
      if (this.opens && item.game.id === this.focusId) {
        // Al entrar a la ficha la portada se mantiene hasta envolver la vista.
        if (this.view === "detail") item.pose.alpha = from.alpha * (1 - smoothstep(0.55, 0.96, t));
        else if (from.alpha < 0.05) item.pose.alpha = goal.alpha * smoothstep(0.02, 0.4, t);
      }
    }
  }

  private stepEchoes(dt: number) {
    const launching = this.view === "launch" && !this.still;
    this.echoMix = approach(this.echoMix, launching ? 1 : 0, 3, dt);
    if (this.echoMix < 0.01) {
      this.echoes = [];
      return;
    }
    const count = this.order.length;
    if (launching && this.echoes.length === 0 && count > 0 && count < RIBBONS) {
      for (let index = count; index < RIBBONS; index++) {
        const item = this.order[index % count];
        this.echoes.push({ item, card: { ...item.card, index, seed: hash(index + 1.37) }, pose: new Pose() });
      }
    }
    for (const { card, pose } of this.echoes) {
      LAYOUTS.launch(pose, card, this.frame);
      pose.alpha *= this.echoMix;
    }
  }

  // ── Dibujo ────────────────────────────────────────────────────────

  private readonly tick = (now: number) => {
    this.raf = 0;
    const { programs } = this;
    if (!programs || !this.gl || !this.canvas) return;
    const elapsed = now - this.last;
    if (elapsed < MIN_FRAME_MS) return this.schedule(0);
    const parallel = this.gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
    let ready = true;
    for (const p of Object.values(programs)) if (!p.ready(parallel)) ready = false;
    if (!ready) return this.schedule(0);

    const active = now < this.activeUntil || this.covers.busy;
    // En segundo plano, o sin animaciones, no se espera: la escena se aquieta de inmediato.
    if (!active && (this.still || !document.hasFocus())) this.sleepAt = Math.min(this.sleepAt, now + SETTLE_MS);
    const dt = Math.min(elapsed / 1000, 0.05);
    this.pace = approach(this.pace, active || now < this.sleepAt - SETTLE_MS ? 1 : 0, 3, dt);
    this.last = now;
    this.lastDraw = now;
    if (active) this.watchSpeed(elapsed);
    this.resize();
    this.covers.pump(now);
    this.step(now, dt);
    this.draw(now);
    this.onFrame.forEach((cb) => cb());
    if (this.onReady && this.libraryVisible()) {
      this.onReady();
      this.onReady = null;
    }
    if (active) this.schedule(0);
    else if (now < this.sleepAt) this.schedule(IDLE_GAP_MS);
  };

  /** Equipos modestos: si los cuadros se atrasan, baja la resolución de la escena. */
  private watchSpeed(elapsed: number) {
    this.slow = elapsed > 24 && elapsed < 250 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 40 && this.scale > 0.5) {
      this.scale = Math.max(0.5, this.scale * 0.8);
      this.slow = 0;
      this.resized = true;
    }
  }

  private resize() {
    if (!this.resized) return;
    this.resized = false;
    const gl = this.gl!;
    const canvas = this.canvas!;
    const cssW = Math.max(1, canvas.clientWidth);
    const cssH = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (cssW * cssH))) * this.scale;
    const width = Math.max(2, Math.round(cssW * dpr));
    const height = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width === width && canvas.height === height && this.scene) return;
    canvas.width = width;
    canvas.height = height;
    deleteTarget(gl, this.scene);
    this.bloom.forEach((t) => deleteTarget(gl, t));
    this.scene = createTarget(gl, width, height, this.hdr);
    this.bloom = [];
    for (let i = 1; i <= BLOOM_LEVELS; i++)
      this.bloom.push(createTarget(gl, Math.max(2, width >> i), Math.max(2, height >> i), this.hdr));
  }

  private fillInstances(now: number): { count: number; direct: number } {
    const [cx, , cz, yaw] = this.camera();
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const list: { depth: number; item: Item | null; pose: Pose; group: number; direct: boolean }[] = [];
    const add = (item: Item, pose: Pose, direct: boolean) => {
      if (pose.alpha < 0.004) return;
      const depth = sin * (pose.x - cx) - cos * (pose.z - cz);
      if (depth >= -8) list.push({ depth, item, pose, group: -1, direct });
    };
    for (const item of this.items.values()) add(item, item.pose, this.view === "launch" && item.game.id === this.focusId);
    for (const { item, pose } of this.echoes) add(item, pose, false);
    if (!this.labels.empty && (this.view === "time" || this.look.scrim > 0.5)) {
      this.groups.forEach((g, group) => {
        const first = this.order[g.start];
        if (!first || this.view !== "time" || first.pose.alpha < 0.05) return;
        const depth = sin * (first.pose.x - cx) - cos * (first.pose.z - cz) + 0.4;
        list.push({ depth, item: null, pose: first.pose, group, direct: false });
      });
    }
    // De atrás hacia adelante; el juego que se lanza se dibuja aparte, al final.
    list.sort((a, b) => Number(a.direct) - Number(b.direct) || b.depth - a.depth);
    if (this.data.length < list.length * FLOATS) this.data = new Float32Array(list.length * FLOATS * 2);
    const { data } = this;
    let direct = 0;
    list.forEach((entry, n) => {
      const o = n * FLOATS;
      if (entry.direct) direct = 1;
      if (!entry.item) return this.writeLabel(o, entry.group);
      const { pose: p } = entry;
      const { game } = entry.item;
      const slot = this.covers.get(game.id);
      const appear = slot && slot.state === "ready" ? smoothstep(0, 420, now - slot.readyAt) : 0;
      const cy = Math.cos(p.yaw);
      const sy = Math.sin(p.yaw);
      const cp = Math.cos(p.pitch);
      const sp = Math.sin(p.pitch);
      const cr = Math.cos(p.roll);
      const sr = Math.sin(p.roll);
      const w = p.w / 2;
      const h = p.h / 2;
      data[o] = p.x;
      data[o + 1] = p.y;
      data[o + 2] = p.z;
      data[o + 3] = cy * cr * w;
      data[o + 4] = cy * sr * w;
      data[o + 5] = -sy * w;
      const ux = sp * sy;
      data[o + 6] = (ux * cr - cp * sr) * h;
      data[o + 7] = (ux * sr + cp * cr) * h;
      data[o + 8] = sp * cy * h;
      const tint = slot?.tint ?? REST_TINT;
      data[o + 9] = tint[0];
      data[o + 10] = tint[1];
      data[o + 11] = tint[2];
      data[o + 12] = slot?.cell ?? 0;
      data[o + 13] = p.alpha;
      data[o + 14] = p.bright * appear;
      data[o + 15] = p.blur;
      data[o + 16] = p.smear;
      const focused = game.id === this.focusId && this.view !== "spectrum";
      const near = !focused ? 0 : this.view === "wall" ? 1 : 1 - smoothstep(0, 1, Math.abs(entry.item.index - this.focus.value));
      data[o + 17] = near;
      data[o + 18] = p.edge;
      data[o + 19] = p.gray;
    });
    return { count: list.length, direct };
  }

  private writeLabel(o: number, group: number) {
    const { data } = this;
    const { start } = this.groups[group];
    const anchor = this.order[start].pose;
    const d = start - this.focus.value;
    const height = 0.62;
    const width = height * LABEL_ASPECT;
    const cos = Math.cos(anchor.yaw);
    const sin = Math.sin(anchor.yaw);
    data.fill(0, o, o + FLOATS);
    data[o] = anchor.x - sin * 0.02 + cos * (width / 2 - anchor.w / 2 - 0.1) * 0.62;
    data[o + 1] = anchor.y + anchor.h / 2 + height * 0.55;
    data[o + 2] = anchor.z - 0.05 - sin * (width / 2 - anchor.w / 2) * 0.62;
    data[o + 3] = (cos * width) / 2;
    data[o + 5] = (-sin * width) / 2;
    data[o + 7] = height / 2;
    data.set(this.tint, o + 9);
    data[o + 12] = -group - 1;
    data[o + 13] = anchor.alpha * smoothstep(0.4, 1.6, d) * (1 - smoothstep(26, 40, d)) * 0.85;
    data[o + 14] = 1;
    data[o + 15] = clamp((d - 14) * 0.03, 0, 0.8);
  }

  private common(p: Program) {
    const f = this.frame;
    const [x, y, z, yaw] = this.camera();
    p.vec4("uCam", x, y, z, yaw);
    p.vec4("uLens", f.fx, f.fy, f.vx, f.vy);
    p.float("uTime", this.time);
    p.vec4v("uRipples[0]", this.ripples);
    p.float("uWater", 0.45 + this.charge * 0.5);
  }

  private draw(now: number) {
    const gl = this.gl!;
    const programs = this.programs!;
    const { look, frame: f, light, charge } = this;
    const scene = this.scene!;
    const warp = this.warp.value;
    const { palette } = this;
    const voidRgb = mixRgb(palette.void, palette.daylight, light);
    const inkRgb = mixRgb(palette.ink, palette.inkOnLight, light);
    const yaw = this.camera()[3];
    const { count, direct } = this.fillInstances(now);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, Math.max(1, count) * FLOATS), gl.DYNAMIC_DRAW);

    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.framebuffer);
    gl.viewport(0, 0, scene.width, scene.height);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // 1. Mundo: panorama, bruma y agua.
    const world = programs.world;
    world.use();
    gl.bindVertexArray(this.emptyVao);
    this.common(world);
    const a = this.heroA!;
    const b = this.heroB!;
    bindTexture(gl, 0, gl.TEXTURE_2D, a.texture);
    bindTexture(gl, 1, gl.TEXTURE_2D, b.texture);
    world.int("uPanoA", 0);
    world.int("uPanoB", 1);
    const rect = (name: string, pic: Picture) => {
      const skyHeight = (1 - f.vy) / f.fy;
      const w = Math.max((look.panoSpan * 2) / f.fx, skyHeight * look.panoFill * pic.aspect);
      const h = w / pic.aspect;
      // Imágenes más altas que el cielo: se recorta arriba y abajo por igual.
      const base = -Math.max(0, h - skyHeight * 1.06) * 0.42;
      world.vec4(name, w, h, (look.panoX - f.vx) / f.fx - yaw, base);
    };
    rect("uRectA", a);
    rect("uRectB", b);
    world.vec4("uTops", a.top, b.top, smoothstep(0, 1, this.heroMix), this.heroSeed);
    world.vec4("uPano", look.pano * (1 + charge * 0.08), look.panoBlur, look.mist * (1 + charge * 0.6), look.mirror);
    world.vec2("uReveal", this.reveal[0], this.reveal[1]);
    world.vec3("uVoid", voidRgb);
    world.vec3("uInk", inkRgb);
    world.vec3("uTint", this.tint);
    world.float("uLight", light);
    world.float("uArt", look.art);
    world.float("uBeta", this.view === "launch" ? warp : 0);
    const px = this.pointer.x;
    const down = Math.max(0.02, -(this.pointer.y - f.vy) / f.fy);
    const reach = Math.min(f.camY / down, 14);
    world.vec3("uPointer", [((px - f.vx) / f.fx) * reach, -reach, this.pointer.inside * smoothstep(0.02, 0.1, down)]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const drawn = count - direct;
    if (drawn > 0 && this.covers.texture) {
      const cover = programs.cover;
      const setupCover = () => {
        cover.use();
        gl.bindVertexArray(this.coverVao);
        this.common(cover);
        bindTexture(gl, 0, gl.TEXTURE_2D, this.covers.texture);
        bindTexture(gl, 1, gl.TEXTURE_2D_ARRAY, this.labels.texture);
        bindTexture(gl, 2, gl.TEXTURE_2D, (this.sharp ?? this.rest).texture);
        cover.int("uCovers", 0);
        cover.vec4("uSheet", this.covers.columns, this.covers.rows, this.covers.width, this.covers.height);
        cover.int("uLabels", 1);
        cover.int("uSharp", 2);
        cover.float("uSharpMix", this.sharp ? this.sharpMix : 0);
        cover.vec3("uInk", inkRgb);
        cover.vec3("uFog", mixRgb([voidRgb[0] + this.tint[0] * 0.05, voidRgb[1] + this.tint[1] * 0.05, voidRgb[2] + this.tint[2] * 0.05], voidRgb, light));
        cover.vec4("uAir", look.fog, this.view === "launch" ? 0 : 0.034, look.mirror * lerp(0.9, 0.4, light), 0.34);
        cover.float("uSheen", this.sheen);
        cover.float("uLight", light);
        cover.float("uSurface", look.mirror > 0.3 ? 1 : 0);
        cover.vec2("uDirect", 0, 1);
      };
      // 2. Reflejos en el agua.
      if (look.mirror > 0.02) {
        setupCover();
        cover.float("uMirror", 1);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drawn);
      }
      // 3. Halos.
      if (look.glow > 0.01) {
        const glow = programs.glow;
        glow.use();
        gl.bindVertexArray(this.coverVao);
        this.common(glow);
        bindTexture(gl, 0, gl.TEXTURE_2D, this.covers.texture);
        glow.int("uCovers", 0);
        glow.vec4("uSheet", this.covers.columns, this.covers.rows, this.covers.width, this.covers.height);
        glow.float("uSpread", this.view === "spectrum" ? 0.16 : 0.95);
        glow.vec3("uGlow", [look.glow * 0.34, look.glow * (0.9 + charge * 0.9), light * 0.8]);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drawn);
      }
      // 4. Portadas.
      setupCover();
      cover.float("uMirror", 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drawn);
    }

    // 5. Fotones.
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.emptyVao);
    const photon = programs.photon;
    photon.use();
    this.common(photon);
    const streak = 0.02 + charge * 0.22 + warp * 5.5;
    photon.vec4("uFlow", this.travel, streak, look.dust * (0.8 + charge + warp * 3) * (1 - light * 0.85), this.view === "launch" ? clamp(warp * 2) : 0);
    photon.vec2("uPixel", 2 / scene.width, 2 / scene.height);
    photon.vec3("uTint", this.tint);
    photon.vec3("uInk", inkRgb);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PHOTONS);

    // 6. Haces del inicio.
    const { beams } = this;
    if (beams.steam + beams.epic + beams.gog + beams.merged > 0.004) {
      const beam = programs.beam;
      beam.use();
      this.common(beam);
      beam.vec4("uBeams", beams.steam, beams.epic, beams.gog, beams.merged);
      palette.beams.forEach((c, i) => beam.vec3(`uBeamColor[${i}]`, c));
      beam.vec3("uInk", inkRgb);
      this.beamFrom.forEach((p, i) => beam.vec2(`uFrom[${i}]`, (p.x - f.vx) / f.fx, (p.y - f.vy) / f.fy));
      beam.vec2("uMeet", (this.beamMeet.x - f.vx) / f.fx, (this.beamMeet.y - f.vy) / f.fy);
      beam.float("uAspect", f.aspect);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    this.drawBloom(scene);
    this.drawFinal(scene, voidRgb, now);
    if (direct) this.drawDirect(count - 1, voidRgb, inkRgb);
  }

  private drawBloom(scene: Target) {
    const gl = this.gl!;
    const { down, up } = this.programs!;
    down.use();
    down.int("uSource", 0);
    down.float("uKnee", lerp(0.82, 1.25, this.light));
    let source = scene;
    this.bloom.forEach((target, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, target.width, target.height);
      bindTexture(gl, 0, gl.TEXTURE_2D, source.texture);
      down.vec3("uStep", [1 / source.width, 1 / source.height, i === 0 ? 1 : 0]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      source = target;
    });
    up.use();
    up.int("uSource", 0);
    up.float("uGain", 0.9);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const from = this.bloom[i];
      const to = this.bloom[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.framebuffer);
      gl.viewport(0, 0, to.width, to.height);
      bindTexture(gl, 0, gl.TEXTURE_2D, from.texture);
      up.vec3("uStep", [1 / from.width, 1 / from.height, 0]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
  }

  private drawFinal(scene: Target, voidRgb: Rgb, now: number) {
    const gl = this.gl!;
    const final = this.programs!.final;
    const { look, frame: f, charge, light } = this;
    const warp = this.warp.value;
    const rush = clamp(Math.abs(this.focus.velocity) / 26, 0, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, scene.width, scene.height);
    final.use();
    bindTexture(gl, 0, gl.TEXTURE_2D, scene.texture);
    bindTexture(gl, 1, gl.TEXTURE_2D, this.bloom[0].texture);
    final.int("uScene", 0);
    final.int("uBloom", 1);
    final.vec4("uLens", f.fx, f.fy, f.vx, f.vy);
    final.vec3("uOptics", [
      warp * 0.12 + rush * 0.035 + charge * 0.006,
      look.dispersion * (1 + charge * 2 + warp * 4),
      look.bloom * (1 + charge * 0.25) * lerp(1, 0.35, light),
    ]);
    final.vec4("uScrim", look.scrimX, look.scrimSoft, look.scrim, look.low);
    final.vec4("uFrame", look.vignette * lerp(1, 0.4, light), 1.6 / 255, look.high * lerp(1, 1.5, light), (now % 1000) / 1000);
    // Sube en un tercio del tiempo y el resto se apaga hacia el vacío.
    const heat = smoothstep(0, 0.34, this.flash);
    const white = 1.25 * (1 - smoothstep(0.34, 0.92, this.flash));
    final.vec4("uFlash", white + voidRgb[0], white * 1.03 + voidRgb[1], white * 1.1 + voidRgb[2], heat * heat);
    final.vec3("uVoid", voidRgb);
    final.float("uLight", light);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** El juego que se lanza va por encima de la óptica: el mundo se curva, él no. */
  private drawDirect(index: number, voidRgb: Rgb, inkRgb: Rgb) {
    const gl = this.gl!;
    const cover = this.programs!.cover;
    cover.use();
    gl.bindVertexArray(this.coverVao);
    this.common(cover);
    bindTexture(gl, 0, gl.TEXTURE_2D, this.covers.texture);
    bindTexture(gl, 1, gl.TEXTURE_2D_ARRAY, this.labels.texture);
    bindTexture(gl, 2, gl.TEXTURE_2D, (this.sharp ?? this.rest).texture);
    cover.int("uCovers", 0);
    cover.vec4("uSheet", this.covers.columns, this.covers.rows, this.covers.width, this.covers.height);
    cover.int("uLabels", 1);
    cover.int("uSharp", 2);
    cover.float("uSharpMix", this.sharp ? this.sharpMix : 0);
    cover.vec3("uInk", inkRgb);
    cover.vec3("uFog", voidRgb);
    cover.vec4("uAir", 99, 0, 0, 0.34);
    cover.float("uSheen", this.sheen % 3.2);
    cover.float("uLight", this.light);
    cover.float("uMirror", 0);
    cover.float("uSurface", 0);
    cover.vec2("uDirect", 1, 1 - smoothstep(0.08, 0.3, this.flash));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // Los atributos por instancia parten en la última: se desplaza el puntero.
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    [3, 3, 3, 3, 4, 4].reduce((offset, size, location) => {
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, FLOATS * 4, (index * FLOATS + offset) * 4);
      return offset + size;
    }, 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    [3, 3, 3, 3, 4, 4].reduce((offset, size, location) => {
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
      return offset + size;
    }, 0);
    gl.disable(gl.BLEND);
  }
}

/** Una sola escena para toda la aplicación. */
export const stage = new Stage();
