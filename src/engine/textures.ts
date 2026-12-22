// Imágenes de la escena: portadas (todas en una hoja, para dibujarlas de una vez),
// panoramas del juego activo, portada en alta y rótulos de texto.
//
// Las imágenes llegan por el protocolo cover:// (otro origen): se piden con CORS
// para poder subirlas a la GPU.

import type { GL } from "./gl";

export interface StageGame {
  id: string;
  title: string;
  coverUrl: string;
  /** Portada en alta (600×900) para el juego enfocado; "" si no hay. */
  coverHdUrl: string;
  heroUrl: string;
  installed: boolean;
  minutes: number;
  /** Última sesión en ms; 0 si nunca se jugó. */
  lastPlayed: number;
}

export type Rgb = [number, number, number];

const NEUTRAL: Rgb = [0.16, 0.19, 0.26];
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

const sized = (width: number, height: number): ImageBitmapOptions => ({
  resizeWidth: width,
  resizeHeight: height,
  resizeQuality: "high",
});

/**
 * Pide una imagen y la decodifica una sola vez, fuera del hilo principal. Con un <img>,
 * el navegador se queda además con su propia copia: 90 MB con 150 portadas.
 */
async function loadBitmap(url: string, options?: ImageBitmapOptions): Promise<ImageBitmap> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} en ${url}`);
  const blob = await response.blob();
  if (blob.type !== "image/svg+xml") return createImageBitmap(blob, options);
  // Los SVG del modo demo solo se pueden leer desde un <img>.
  const img = new Image();
  img.src = url;
  await img.decode();
  return createImageBitmap(img, options);
}

let probe: CanvasRenderingContext2D | null = null;

/** Color con más vida de una imagen (en espacio lineal): tiñe filos, bruma y espectro. */
function vividColor(source: CanvasImageSource): Rgb {
  if (!probe) {
    const canvas = document.createElement("canvas");
    canvas.width = 10;
    canvas.height = 14;
    probe = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return NEUTRAL;
  probe.drawImage(source, 0, 0, 10, 14);
  const { data } = probe.getImageData(0, 0, 10, 14);
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    const saturation = max === 0 ? 0 : (max - min) / max;
    const weight = 0.02 + saturation * saturation * (max / 255);
    r += toLinear(data[i] / 255) * weight;
    g += toLinear(data[i + 1] / 255) * weight;
    b += toLinear(data[i + 2] / 255) * weight;
    total += weight;
  }
  // Se normaliza la intensidad: importa el tono, no si la portada es oscura.
  const peak = Math.max(r, g, b) / total;
  const gain = peak > 0 ? Math.min(0.62 / peak, 9) / total : 0;
  return [r * gain, g * gain, b * gain];
}

/** Portada tipográfica para los juegos sin imagen (Epic no tiene API pública de portadas). */
function drawMissingCover(title: string, seed: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 450;
  const ctx = canvas.getContext("2d")!;
  const hue = (seed * 137.5) % 360;
  ctx.fillStyle = `hsl(${hue} 45% 9%)`;
  ctx.fillRect(0, 0, 300, 450);
  for (const [x, y, radius, shift, alpha] of [
    [40, 90, 260, 0, 0.75],
    [280, 380, 300, 48, 0.6],
    [200, 40, 160, -40, 0.35],
  ]) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `hsl(${hue + shift} 80% 52% / ${alpha})`);
    glow.addColorStop(1, `hsl(${hue + shift} 80% 40% / 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 300, 450);
  }
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "alphabetic";
  let size = 38;
  let lines: string[] = [];
  for (; size >= 20; size -= 3) {
    ctx.font = `700 ${size}px "Chakra Petch", sans-serif`;
    lines = [];
    let line = "";
    for (const word of title.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > 248) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    if (lines.length <= 5 && lines.every((l) => ctx.measureText(l).width <= 248)) break;
  }
  lines.slice(0, 6).forEach((l, i, all) => ctx.fillText(l, 26, 418 - (all.length - 1 - i) * size * 1.08));
  return canvas;
}

interface Slot {
  game: StageGame;
  /** Celda de la hoja. */
  cell: number;
  state: "waiting" | "loading" | "uploaded" | "ready";
  readyAt: number;
  tint: Rgb;
}

const PARALLEL_LOADS = 8;

/**
 * Tamaño de una celda. Es divisible por 2 varias veces para que ningún nivel del
 * mipmap mezcle portadas vecinas. Bibliotecas muy grandes: celdas más chicas.
 */
function cellSize(games: number): [number, number] {
  if (games > 700) return [128, 192];
  if (games > 260) return [192, 288];
  return window.screen.height * window.devicePixelRatio > 1200 ? [320, 480] : [256, 384];
}

/** Veces que un número se divide por 2 (niveles de mipmap sin mezcla). */
const halvings = (n: number) => Math.log2(n & -n);

/**
 * Todas las portadas en una sola textura 2D. Un arreglo por capas sería más simple,
 * pero en Windows (WebGL sobre Direct3D) el driver le reserva además una copia en
 * RAM: con 150 portadas eran 100 MB de más.
 */
export class CoverSheet {
  texture: WebGLTexture | null = null;
  columns = 1;
  rows = 1;
  width = 256;
  height = 384;
  private readonly slots = new Map<string, Slot>();
  private nextCell = 0;
  private loading = 0;
  private uploads: { slot: Slot; image: ImageBitmap }[] = [];
  private stale = 0;
  private lastMips = 0;
  private generation = 0;
  /** Prioridad de carga: menor primero (distancia al juego enfocado). */
  priority: (id: string) => number = () => 0;

  constructor(private readonly gl: GL) {}

  sync(games: StageGame[]) {
    const fresh = games.filter((g) => this.slots.get(g.id)?.game.coverUrl !== g.coverUrl);
    if (!this.texture || this.nextCell + fresh.length > this.columns * this.rows) this.allocate(games);
    else fresh.forEach((game) => this.add(game));
    games.forEach((game) => {
      const slot = this.slots.get(game.id);
      if (slot) slot.game = game;
    });
  }

  private add(game: StageGame) {
    this.slots.set(game.id, { game, cell: this.nextCell++, state: "waiting", readyAt: 0, tint: NEUTRAL });
  }

  private allocate(games: StageGame[]) {
    const { gl } = this;
    if (this.texture) gl.deleteTexture(this.texture);
    [this.width, this.height] = cellSize(games.length);
    // Una hoja casi cuadrada, con espacio para algunos juegos nuevos.
    const cells = games.length + 12;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.columns = Math.min(Math.ceil(Math.sqrt((cells * this.height) / this.width)), Math.floor(max / this.width));
    this.rows = Math.min(Math.ceil(cells / this.columns), Math.floor(max / this.height));
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    const levels = Math.min(halvings(this.width), halvings(this.height)) + 1;
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.SRGB8_ALPHA8, this.columns * this.width, this.rows * this.height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);

    this.generation++;
    this.uploads.forEach((u) => u.image.close());
    this.uploads = [];
    this.loading = 0;
    this.stale = 0;
    this.nextCell = 0;
    const tints = new Map(Array.from(this.slots, ([id, s]) => [id, s.tint]));
    this.slots.clear();
    games.slice(0, this.columns * this.rows).forEach((game) => {
      this.add(game);
      const tint = tints.get(game.id);
      if (tint) this.slots.get(game.id)!.tint = tint;
    });
  }

  get(id: string): Slot | undefined {
    return this.slots.get(id);
  }

  get busy(): boolean {
    return this.loading > 0 || this.uploads.length > 0 || this.stale > 0;
  }

  /** Una vez por cuadro: pide imágenes nuevas y sube a la GPU las que llegaron. */
  pump(now: number) {
    const { gl } = this;
    if (!this.texture) return;
    while (this.loading < PARALLEL_LOADS) {
      let best: Slot | null = null;
      let bestScore = Infinity;
      for (const slot of this.slots.values()) {
        if (slot.state !== "waiting") continue;
        const score = this.priority(slot.game.id);
        if (score < bestScore) {
          best = slot;
          bestScore = score;
        }
      }
      if (!best) break;
      void this.load(best);
    }

    if (this.uploads.length > 0) {
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      const started = performance.now();
      do {
        const { slot, image } = this.uploads.shift()!;
        const x = (slot.cell % this.columns) * this.width;
        const y = Math.floor(slot.cell / this.columns) * this.height;
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, image);
        image.close();
        slot.state = "uploaded";
        this.stale++;
      } while (this.uploads.length > 0 && performance.now() - started < 3);
    }

    // Los mipmaps se rehacen por tandas: es una operación sobre toda la hoja.
    if (this.stale > 0 && (this.stale >= 12 || now - this.lastMips > 90)) {
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.lastMips = now;
      this.stale = 0;
      for (const slot of this.slots.values()) {
        if (slot.state === "uploaded") {
          slot.state = "ready";
          slot.readyAt = now;
        }
      }
    }
  }

  private async load(slot: Slot) {
    const { generation } = this;
    slot.state = "loading";
    this.loading++;
    let image: ImageBitmap;
    try {
      if (!slot.game.coverUrl) throw new Error("sin portada");
      image = await loadBitmap(slot.game.coverUrl, sized(this.width, this.height));
    } catch {
      await document.fonts.ready;
      image = await createImageBitmap(drawMissingCover(slot.game.title, slot.cell + 3), sized(this.width, this.height));
    }
    if (generation !== this.generation) {
      image.close();
      return;
    }
    slot.tint = vividColor(image);
    this.uploads.push({ slot, image });
    this.loading--;
  }

  dispose() {
    this.generation++;
    if (this.texture) this.gl.deleteTexture(this.texture);
  }
}

export interface Picture {
  texture: WebGLTexture;
  aspect: number;
  /** Último nivel del mipmap que aún tiene forma (los siguientes son un color). */
  top: number;
}

function uploadPicture(gl: GL, source: TexImageSource, width: number, height: number): Picture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
  gl.texStorage2D(gl.TEXTURE_2D, levels, gl.SRGB8_ALPHA8, width, height);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { texture, aspect: width / height, top: Math.max(0, Math.floor(Math.log2(Math.min(width, height))) - 1) };
}

/** Panorama hecho con la portada difuminada, para juegos sin banner. */
function panoramaFromCover(img: CanvasImageSource): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 208;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "blur(22px) saturate(1.2)";
  ctx.drawImage(img, -40, -420, 720, 1080);
  return canvas;
}

/** Ancho máximo de un banner en la GPU: Steam los tiene de hasta 3840. */
const MAX_HERO_WIDTH = 1920;

export interface Hero extends Picture {
  /** false: no hay banner; se usó la portada difuminada. */
  real: boolean;
}

/** Panoramas recientes (los últimos se conservan para volver sin esperar). */
export class HeroCache {
  private readonly items = new Map<string, Hero>();
  private readonly pending = new Map<string, Promise<Hero | null>>();
  private closed = false;

  constructor(
    private readonly gl: GL,
    private readonly limit = 4,
  ) {}

  peek(id: string): Hero | undefined {
    return this.items.get(id);
  }

  async get(game: StageGame): Promise<Hero | null> {
    const cached = this.items.get(game.id);
    if (cached) {
      this.items.delete(game.id);
      this.items.set(game.id, cached);
      return cached;
    }
    let job = this.pending.get(game.id);
    if (!job) {
      job = this.load(game).finally(() => this.pending.delete(game.id));
      this.pending.set(game.id, job);
    }
    return job;
  }

  private async load(game: StageGame): Promise<Hero | null> {
    let picture: Hero | null = null;
    try {
      if (!game.heroUrl) throw new Error("sin banner");
      let image = await loadBitmap(game.heroUrl);
      if (image.width > MAX_HERO_WIDTH) {
        const full = image;
        image = await createImageBitmap(full, sized(MAX_HERO_WIDTH, Math.round((MAX_HERO_WIDTH * full.height) / full.width)));
        full.close();
      }
      if (!this.closed) picture = { ...uploadPicture(this.gl, image, image.width, image.height), real: true };
      image.close();
    } catch {
      try {
        if (!game.coverUrl) return null;
        const cover = await loadBitmap(game.coverUrl);
        const canvas = panoramaFromCover(cover);
        cover.close();
        if (!this.closed) picture = { ...uploadPicture(this.gl, canvas, canvas.width, canvas.height), real: false };
      } catch {
        return null;
      }
    }
    if (picture) this.items.set(game.id, picture);
    return picture;
  }

  /** Libera los más antiguos, salvo los que se están mostrando. */
  trim(inUse: (Picture | null)[]) {
    for (const [id, hero] of this.items) {
      if (this.items.size <= this.limit) return;
      if (inUse.some((p) => p?.texture === hero.texture)) continue;
      this.gl.deleteTexture(hero.texture);
      this.items.delete(id);
    }
  }

  dispose() {
    this.closed = true;
    for (const hero of this.items.values()) this.gl.deleteTexture(hero.texture);
    this.items.clear();
  }
}

/** Portada en alta del juego enfocado. */
export async function loadSharpCover(gl: GL, game: StageGame): Promise<Picture | null> {
  if (!game.coverHdUrl) return null;
  try {
    const bitmap = await loadBitmap(game.coverHdUrl, sized(600, 900));
    const picture = uploadPicture(gl, bitmap, 600, 900);
    bitmap.close();
    return picture;
  } catch {
    return null;
  }
}

export const LABEL_ASPECT = 4;

/** Rótulos dentro de la escena (años). */
export class LabelArray {
  texture: WebGLTexture;
  private texts: string[] = [];

  constructor(private readonly gl: GL) {
    // Mientras no hay años que mostrar, una textura mínima: el shader siempre necesita una.
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R8, 1, 1, 1);
  }

  get empty(): boolean {
    return this.texts.length === 0;
  }

  async set(texts: string[]) {
    if (texts.join("|") === this.texts.join("|")) return;
    this.texts = texts;
    if (texts.length === 0) return;
    await document.fonts.load('700 100px "Chakra Petch"').catch(() => undefined);
    if (texts !== this.texts) return;
    const { gl } = this;
    const width = 1024;
    const height = width / LABEL_ASPECT;
    gl.deleteTexture(this.texture);
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.R8, width, height, texts.length);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    texts.forEach((text, layer) => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      let size = 268;
      do {
        ctx.font = `700 ${size}px "Chakra Petch", sans-serif`;
        size -= 8;
      } while (ctx.measureText(text).width > width - 24 && size > 40);
      ctx.fillText(text, width / 2, height / 2 + size * 0.36);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, width, height, 1, gl.RED, gl.UNSIGNED_BYTE, canvas);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  dispose() {
    this.gl.deleteTexture(this.texture);
  }
}
