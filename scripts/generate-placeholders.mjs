// Genera portadas (600×900) y banners hero (1920×800) de muestra en public/placeholders/.
// Cada juego del modo demo recibe una escena original dibujada con código: cielo, luz,
// siluetas y niebla. Son SVG livianos; no se descarga ni se copia arte con copyright.
// Uso: node scripts/generate-placeholders.mjs

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const games = JSON.parse(readFileSync(join(root, "src/mock/mock-games.json"), "utf8"));
const outDir = join(root, "public/placeholders");
mkdirSync(outDir, { recursive: true });

/** Escena de cada juego: signo grande del cielo, colores (de arriba abajo), luz y qué se ve en el horizonte. */
const SCENES = {
  "resident-evil-1996": { mark: "I", sky: ["#0a0e29", "#2a3376", "#9a86e6"], light: "#f6edff", ink: "#05060f", glow: "#ffcf6b", land: "mansion", air: "stars" },
  "resident-evil-hd-remaster": { mark: "HD", sky: ["#03141a", "#0f5560", "#7fd6c2"], light: "#ecfff7", ink: "#02090b", glow: "#ffd98a", land: "mansion", front: "pines", air: "rain" },
  "resident-evil-0-hd-remaster": { mark: "0", sky: ["#060f1f", "#1f4675", "#8db8e6"], light: "#eef6ff", ink: "#03060d", glow: "#ffc76a", land: "train", front: "pines", air: "rain" },
  "resident-evil-2-2019": { mark: "2", sky: ["#14050b", "#74142a", "#ff5f45"], light: "#ffe0bd", ink: "#070306", glow: "#ffb45e", land: "city", air: "rain" },
  "resident-evil-3-2020": { mark: "3", sky: ["#1b0a03", "#933007", "#ffb545"], light: "#fff4cf", ink: "#0a0401", glow: "#ffdf8a", land: "city", air: "embers" },
  "resident-evil-4-2005": { mark: "4", sky: ["#10150a", "#506126", "#e2cf74"], light: "#fffadb", ink: "#060803", glow: "#ffe08a", land: "church", front: "pines", air: "dust" },
  "resident-evil-4-2023": { mark: "4", sky: ["#0a0611", "#4a2159", "#ff8b5e"], light: "#ffead2", ink: "#060309", glow: "#ffb867", land: "castle", air: "embers" },
  "resident-evil-5": { mark: "5", sky: ["#321406", "#c05a1b", "#ffd67f"], light: "#fffde8", ink: "#130702", glow: "#ffe9a8", land: "dunes", air: "dust" },
  "resident-evil-6": { mark: "6", sky: ["#02071a", "#0d4296", "#2fd3ff"], light: "#e4fcff", ink: "#02040d", glow: "#ff6fb1", land: "city", air: "rain" },
  "resident-evil-7-biohazard": { mark: "7", sky: ["#0a0f08", "#3d4a1e", "#c0ac52"], light: "#fff6ca", ink: "#040603", glow: "#ffd35c", land: "house", front: "trees", air: "dust" },
  "resident-evil-village": { mark: "VIII", sky: ["#0a1523", "#426991", "#dfecf8"], light: "#ffffff", ink: "#060b13", glow: "#ffc56b", land: "castle", front: "pines", air: "snow" },
  "resident-evil-requiem": { mark: "IX", sky: ["#110723", "#61278d", "#ffa6c6"], light: "#fff3de", ink: "#07030f", glow: "#ffd07a", land: "church", front: "trees", air: "stars" },
  "resident-evil-revelations": { mark: "R", sky: ["#02111f", "#0b5681", "#72e6ea"], light: "#ebffff", ink: "#010811", glow: "#ffd98a", land: "ship", air: "snow" },
  "resident-evil-revelations-2": { mark: "R2", sky: ["#170913", "#762250", "#ff806f"], light: "#ffe7cb", ink: "#0a0408", glow: "#fff0b8", land: "beacon", air: "dust" },
};

// ── Utilidades ──────────────────────────────────────────────────────────

/** Azar repetible: la misma escena sale igual cada vez que se genera. */
function random(seed) {
  let a = (seed * 2654435761) >>> 0;
  return (min = 0, max = 1) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return min + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (max - min);
  };
}

const n = (v) => Math.round(v * 10) / 10;
const escapeXml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const poly = (points, fill, extra = "") => `<path d="M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z" fill="${fill}"${extra}/>`;
const box = (x, y, w, h, fill, extra = "") => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${extra}/>`;

function mix(a, b, t) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

// ── Terreno ─────────────────────────────────────────────────────────────

/** Perfil de cerros: suma de ondas, más quebrado mientras más `rough`. */
function hills(w, h, y, amp, rough, r, fill) {
  const waves = Array.from({ length: 6 }, (_, i) => [r(0, 6.28), (i + 1) * r(0.7, 1.3), amp / (1 + i * rough)]);
  const points = [];
  for (let i = 0; i <= 90; i++) {
    const x = (w * i) / 90;
    points.push([x, y + waves.reduce((s, [p, f, a]) => s + Math.sin(p + (x / h) * 3.1 * f) * a, 0)]);
  }
  return poly([[0, h], ...points, [w, h]], fill);
}

function pines(w, h, y, size, r, fill, gap = 0.34) {
  let d = "";
  for (let x = -size; x < w + size; x += size * gap * r(0.6, 1.5)) {
    const s = size * r(0.55, 1.15);
    const top = y - s;
    const half = s * 0.2;
    d += `M${n(x)} ${n(top)}`;
    for (let k = 1; k <= 4; k++) {
      const ky = top + (s * k) / 4;
      d += `L${n(x + (half * k) / 4 + half * 0.25)} ${n(ky)}L${n(x + (half * k) / 7)} ${n(ky - s * 0.03)}`;
    }
    for (let k = 4; k >= 1; k--) {
      const ky = top + (s * k) / 4;
      d += `L${n(x - (half * k) / 7)} ${n(ky - s * 0.03)}L${n(x - (half * k) / 4 - half * 0.25)} ${n(ky)}`;
    }
    d += "Z";
  }
  return `<path d="${d}" fill="${fill}"/>${box(0, y - 2, w, h - y + 2, fill)}`;
}

/** Árboles secos: ramas que se dividen. */
function trees(w, h, y, size, r, color, count) {
  let d = "";
  const branch = (x, y0, angle, length, depth) => {
    const x1 = x + Math.cos(angle) * length;
    const y1 = y0 + Math.sin(angle) * length;
    d += `M${n(x)} ${n(y0)}Q${n((x + x1) / 2 + r(-1, 1) * length * 0.12)} ${n((y0 + y1) / 2)} ${n(x1)} ${n(y1)}`;
    if (depth > 0) for (const side of [-1, 1]) branch(x1, y1, angle + side * r(0.25, 0.75), length * r(0.6, 0.8), depth - 1);
  };
  let out = "";
  for (let i = 0; i < count; i++) {
    d = "";
    const edge = i % 2 === 0 ? r(-0.04, 0.14) : r(0.88, 1.04);
    const s = size * r(0.7, 1.1);
    branch(edge * w, y + 20, -Math.PI / 2 + r(-0.12, 0.12), s * 0.34, 5);
    out += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(s * 0.018)}" stroke-linecap="round"/>`;
  }
  return out;
}

// ── Lugares ─────────────────────────────────────────────────────────────
// Cada uno se dibuja en torno a (x, y): el centro de su base. `s` es su altura.

const windows = (x, y, cols, rows, w, h, gx, gy, r, glow, chance) => {
  let out = "";
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) if (r() < chance) out += box(x + i * gx, y + j * gy, w, h, glow, ` opacity="${n(r(0.55, 1))}"`);
  return out;
};

const roof = (x, y, w, h, fill) => poly([[x - w / 2, y], [x, y - h], [x + w / 2, y]], fill);

const PLACES = {
  mansion(x, y, s, c, r) {
    const f = c.ink;
    const body = [box(x - s * 0.95, y - s * 0.46, s * 1.9, s * 0.5, f), poly([[x - s, y - s * 0.44], [x - s * 0.82, y - s * 0.66], [x + s * 0.82, y - s * 0.66], [x + s, y - s * 0.44]], f)];
    for (const k of [-0.7, 0, 0.7]) body.push(box(x + s * k - s * 0.17, y - s * 0.6, s * 0.34, s * 0.6, f), roof(x + s * k, y - s * 0.58, s * 0.44, s * 0.3, f));
    body.push(box(x + s * 0.27, y - s * 0.95, s * 0.17, s, f), roof(x + s * 0.355, y - s * 0.93, s * 0.25, s * 0.36, f), box(x - s * 0.45, y - s * 0.8, s * 0.07, s * 0.3, f));
    body.push(windows(x - s * 0.86, y - s * 0.36, 13, 2, s * 0.045, s * 0.1, s * 0.137, s * 0.17, r, c.glow, 0.42), box(x + s * 0.335, y - s * 0.84, s * 0.04, s * 0.09, c.glow));
    return body.join("");
  },
  castle(x, y, s, c, r) {
    const f = c.ink;
    let out = box(x - s * 0.5, y - s * 0.5, s, s * 0.55, f);
    for (const [k, w, h] of [[-0.62, 0.17, 0.62], [-0.36, 0.13, 0.86], [-0.1, 0.24, 1], [0.17, 0.12, 1.22], [0.4, 0.18, 0.78], [0.66, 0.14, 0.56]]) {
      out += box(x + s * (k - w / 2), y - s * h, s * w, s * h, f) + box(x + s * (k - w * 0.62), y - s * h, s * w * 1.24, s * 0.045, f) + roof(x + s * k, y - s * h + 1, s * w * 1.35, s * w * 2.1, f);
      out += windows(x + s * (k - w * 0.12), y - s * h * 0.86, 1, 3, s * 0.028, s * 0.075, 0, s * h * 0.24, r, c.glow, 0.7);
    }
    return out;
  },
  church(x, y, s, c, r) {
    const f = c.ink;
    return [
      box(x - s * 0.12, y - s * 0.5, s * 0.62, s * 0.52, f), poly([[x - s * 0.14, y - s * 0.48], [x + s * 0.18, y - s * 0.76], [x + s * 0.54, y - s * 0.48]], f),
      box(x - s * 0.3, y - s * 0.84, s * 0.24, s * 0.86, f), roof(x - s * 0.18, y - s * 0.82, s * 0.32, s * 0.5, f),
      box(x - s * 0.186, y - s * 1.5, s * 0.012, s * 0.22, f), box(x - s * 0.22, y - s * 1.44, s * 0.08, s * 0.012, f),
      `<circle cx="${n(x - s * 0.18)}" cy="${n(y - s * 0.66)}" r="${n(s * 0.045)}" fill="${c.glow}"/>`,
      windows(x + s * 0.0, y - s * 0.38, 4, 1, s * 0.05, s * 0.2, s * 0.12, 0, r, c.glow, 0.8),
    ].join("");
  },
  house(x, y, s, c, r) {
    const f = c.ink;
    return [
      box(x - s * 0.62, y - s * 0.46, s * 1.24, s * 0.48, f), poly([[x - s * 0.74, y - s * 0.44], [x - s * 0.36, y - s * 0.84], [x + s * 0.36, y - s * 0.84], [x + s * 0.74, y - s * 0.44]], f),
      roof(x - s * 0.1, y - s * 0.6, s * 0.42, s * 0.36, f), box(x + s * 0.22, y - s * 1.0, s * 0.09, s * 0.3, f), box(x - s * 0.86, y - s * 0.24, s * 1.7, s * 0.04, f),
      ...[-0.8, -0.5, 0.5, 0.78].map((k) => box(x + s * k, y - s * 0.24, s * 0.03, s * 0.26, f)),
      box(x - s * 0.13, y - s * 0.72, s * 0.07, s * 0.1, c.glow), windows(x - s * 0.48, y - s * 0.38, 5, 1, s * 0.08, s * 0.13, s * 0.21, 0, r, c.glow, 0.6),
    ].join("");
  },
  city(x, y, s, c, r, w) {
    let out = "";
    for (const [depth, tone] of [[1.05, mix(c.sky[1], c.ink, 0.45)], [0.72, mix(c.sky[1], c.ink, 0.8)], [0.4, c.ink]]) {
      for (let at = -20; at < w + 20; ) {
        const bw = s * r(0.13, 0.3);
        // Más alta hacia el centro de la escena: ahí apunta la mirada.
        const near = Math.exp(-(((at - x) / (s * 1.5)) ** 2));
        const bh = s * depth * (r(0.35, 0.75) + near * 0.75);
        out += box(at, y - bh, bw, bh + 4, tone);
        if (r() < 0.3) out += box(at + bw * 0.45, y - bh - s * 0.13, s * 0.012, s * 0.14, tone);
        out += windows(at + bw * 0.14, y - bh + s * 0.05, Math.floor(bw / (s * 0.05)), Math.floor(bh / (s * 0.075)), s * 0.018, s * 0.03, s * 0.047, s * 0.072, r, c.glow, 0.13 + (1 - depth) * 0.12);
        at += bw * r(0.86, 1.12);
      }
    }
    return out;
  },
  dunes(x, y, s, c, r, w, h) {
    let out = "";
    for (const [k, t] of [[0, 0.35], [0.12, 0.65]]) {
      const top = mix(c.sky[1], c.ink, t);
      out += hills(w, h, y - s * 0.1 + s * k, s * 0.09, 0.9, r, top);
    }
    // Mesetas a contraluz.
    for (const [k, mw, mh] of [[-0.9, 0.7, 0.42], [0.75, 0.5, 0.6]]) out = poly([[x + s * (k - mw / 2 - 0.12), y], [x + s * (k - mw / 2), y - s * mh], [x + s * (k + mw / 2), y - s * mh * 0.96], [x + s * (k + mw / 2 + 0.16), y]], mix(c.sky[1], c.ink, 0.25)) + out;
    return out;
  },
  train(x, y, s, c, r, w) {
    const f = c.ink;
    let out = box(0, y - s * 0.03, w, s * 0.06, f);
    for (let i = 0; i < 6; i++) {
      const cx = x - s * 0.2 + i * s * 0.98;
      out += box(cx, y - s * 0.4, s * 0.92, s * 0.36, f) + box(cx + s * 0.04, y - s * 0.44, s * 0.84, s * 0.06, f) + windows(cx + s * 0.08, y - s * 0.31, 7, 1, s * 0.075, s * 0.1, s * 0.116, 0, r, c.glow, 0.82);
    }
    // Locomotora y su humo.
    out += box(x - s * 1.02, y - s * 0.36, s * 0.8, s * 0.32, f) + box(x - s * 0.44, y - s * 0.52, s * 0.24, s * 0.5, f) + box(x - s * 0.9, y - s * 0.56, s * 0.1, s * 0.24, f);
    for (let i = 0; i < 9; i++) out += `<circle cx="${n(x - s * 0.85 + i * s * 0.16)}" cy="${n(y - s * (0.66 + i * 0.055 + r(0, 0.05)))}" r="${n(s * (0.06 + i * 0.022))}" fill="${mix(c.sky[2], c.sky[1], 0.55)}" opacity="${n(0.55 - i * 0.05)}"/>`;
    return `${out}<circle cx="${n(x - s * 1.02)}" cy="${n(y - s * 0.22)}" r="${n(s * 0.035)}" fill="${c.light}"/>`;
  },
  ship(x, y, s, c, r) {
    const f = c.ink;
    return [
      poly([[x - s * 1.15, y - s * 0.3], [x + s * 1.0, y - s * 0.24], [x + s * 0.86, y + s * 0.03], [x - s * 0.92, y + s * 0.03]], f),
      box(x - s * 0.5, y - s * 0.46, s * 1.1, s * 0.2, f), box(x - s * 0.36, y - s * 0.6, s * 0.8, s * 0.18, f), box(x - s * 0.2, y - s * 0.72, s * 0.4, s * 0.16, f),
      poly([[x + s * 0.24, y - s * 0.58], [x + s * 0.28, y - s * 0.88], [x + s * 0.42, y - s * 0.86], [x + s * 0.42, y - s * 0.58]], f), box(x - s * 0.08, y - s * 1.05, s * 0.014, s * 0.36, f), box(x - s * 0.86, y - s * 0.62, s * 0.012, s * 0.34, f),
      windows(x - s * 0.46, y - s * 0.4, 14, 1, s * 0.03, s * 0.035, s * 0.074, 0, r, c.glow, 0.75), windows(x - s * 0.31, y - s * 0.54, 10, 1, s * 0.03, s * 0.035, s * 0.074, 0, r, c.glow, 0.75),
    ].join("");
  },
  beacon(x, y, s, c, r, w) {
    const f = c.ink;
    const top = y - s * 1.12;
    return [
      poly([[x, top], [x - w * 0.9, top - s * 0.5], [x - w * 0.9, top - s * 0.06]], "url(#beam)"), poly([[x, top], [x + w * 0.9, top - s * 0.12], [x + w * 0.9, top + s * 0.4]], "url(#beam)"),
      poly([[x - s * 0.13, y], [x - s * 0.08, y - s * 1.02], [x + s * 0.08, y - s * 1.02], [x + s * 0.13, y]], f), box(x - s * 0.12, y - s * 1.06, s * 0.24, s * 0.04, f), box(x - s * 0.06, y - s * 1.18, s * 0.12, s * 0.13, f), roof(x, y - s * 1.17, s * 0.18, s * 0.1, f),
      `<circle cx="${n(x)}" cy="${n(top)}" r="${n(s * 0.045)}" fill="${c.light}"/>`,
      box(x + s * 0.2, y - s * 0.34, s * 0.95, s * 0.38, f), ...[0.24, 0.55, 0.86, 1.1].map((k) => box(x + s * k, y - s * 0.46, s * 0.08, s * 0.2, f)), windows(x + s * 0.3, y - s * 0.24, 8, 1, s * 0.03, s * 0.06, s * 0.1, 0, r, c.glow, 0.6),
    ].join("");
  },
};

/** Una persona de espaldas a la cámara, a contraluz. */
function figure(x, y, s, fill) {
  const p = (dx, dy) => `${n(x + dx * s)} ${n(y + dy * s)}`;
  return `<circle cx="${n(x)}" cy="${n(y - s * 0.92)}" r="${n(s * 0.075)}" fill="${fill}"/><path d="M${p(-0.05, -0.85)}L${p(0.05, -0.85)}L${p(0.15, -0.79)}L${p(0.19, -0.44)}L${p(0.14, -0.43)}L${p(0.11, -0.64)}L${p(0.13, -0.3)}L${p(0.1, 0)}L${p(0.03, 0)}L${p(0.01, -0.36)}L${p(-0.04, 0)}L${p(-0.11, 0)}L${p(-0.12, -0.3)}L${p(-0.11, -0.64)}L${p(-0.15, -0.43)}L${p(-0.2, -0.44)}L${p(-0.15, -0.79)}Z" fill="${fill}"/>`;
}

function weather(kind, w, h, c, r) {
  const dots = (count, min, max, color, top = 0, bottom = h) =>
    Array.from({ length: count }, () => `<circle cx="${n(r(0, w))}" cy="${n(r(top, bottom))}" r="${n(r(min, max))}" fill="${color}" opacity="${n(r(0.25, 0.95))}"/>`).join("");
  const area = (w * h) / 540000;
  if (kind === "rain") {
    const drops = Array.from({ length: Math.round(120 * area) }, () => {
      const [x, y, l] = [r(-40, w), r(0, h), r(18, 60)];
      return `M${n(x)} ${n(y)}l${n(l * 0.2)} ${n(l)}`;
    }).join("");
    return `<path d="${drops}" stroke="${c.light}" stroke-width="1.2" opacity="0.2" fill="none"/>`;
  }
  if (kind === "embers") return dots(Math.round(80 * area), 0.8, 3.2, c.glow, h * 0.2);
  if (kind === "snow") return dots(Math.round(120 * area), 0.8, 3.4, "#ffffff");
  if (kind === "stars") return dots(Math.round(90 * area), 0.5, 1.6, c.light, 0, h * 0.45);
  return dots(Math.round(50 * area), 0.6, 2, c.light, h * 0.15);
}

// ── Escena completa ─────────────────────────────────────────────────────

/** `sun` y `at`: centro de la luz y del lugar (fracción del ancho); `horizon`: alto del horizonte. */
function scene(game, index, w, h, { sun, at, horizon, radius, place, person, mark }) {
  const c = SCENES[game.id];
  const r = random(index + 11);
  const [sx, sy, y] = [w * sun[0], h * sun[1], h * horizon];
  const far = mix(c.sky[2], c.sky[1], 0.55);
  const middle = mix(c.sky[1], c.ink, 0.35);
  const fog = (cy, ry, opacity) => `<ellipse cx="${n(w * at)}" cy="${n(cy)}" rx="${n(w * 0.8)}" ry="${n(ry)}" fill="url(#fog)" opacity="${opacity}"/>`;
  return `<defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="${n(horizon + 0.04)}"><stop offset="0" stop-color="${c.sky[0]}"/><stop offset="0.55" stop-color="${c.sky[1]}"/><stop offset="1" stop-color="${c.sky[2]}"/></linearGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="${c.light}" stop-opacity="0.95"/><stop offset="0.22" stop-color="${mix(c.light, c.sky[2], 0.4)}" stop-opacity="0.55"/><stop offset="0.55" stop-color="${c.sky[2]}" stop-opacity="0.2"/><stop offset="1" stop-color="${c.sky[2]}" stop-opacity="0"/></radialGradient>
    <radialGradient id="fog"><stop offset="0" stop-color="${mix(c.sky[2], c.light, 0.25)}"/><stop offset="1" stop-color="${c.sky[2]}" stop-opacity="0"/></radialGradient>
    <linearGradient id="mark" x1="0" y1="0" x2="0" y2="1"><stop offset="0.1" stop-color="${c.light}" stop-opacity="0.96"/><stop offset="0.95" stop-color="${c.light}" stop-opacity="0.35"/></linearGradient>
    <radialGradient id="beam" gradientUnits="userSpaceOnUse" cx="${n(w * at)}" cy="${n(y - place * 1.12)}" r="${n(w * 0.75)}"><stop offset="0" stop-color="${c.light}" stop-opacity="0.75"/><stop offset="1" stop-color="${c.light}" stop-opacity="0"/></radialGradient>
    <radialGradient id="edges" cx="${n(at)}" cy="0.45" r="0.85"><stop offset="0.5" stop-color="${c.ink}" stop-opacity="0"/><stop offset="1" stop-color="${c.ink}" stop-opacity="0.75"/></radialGradient>
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.ink}" stop-opacity="0"/><stop offset="0.75" stop-color="${c.ink}"/></linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#sky)"/>
  ${c.air === "stars" ? weather("stars", w, h, c, r) : ""}
  <circle cx="${n(sx)}" cy="${n(sy)}" r="${n(radius * 4.6)}" fill="url(#halo)"/>
  ${mark ? mark() : `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(radius)}" fill="${c.light}"/>`}
  ${hills(w, h, y - h * 0.05, h * 0.045, 0.55, r, far)}
  ${fog(y - h * 0.02, h * 0.09, 0.7)}
  ${hills(w, h, y - h * 0.005, h * 0.02, 0.6, r, middle)}
  ${PLACES[c.land](w * at, y + h * 0.02, place, c, r, w, h)}
  ${hills(w, h, y + h * 0.035, h * 0.009, 0.8, r, c.ink)}
  ${fog(y + h * 0.05, h * 0.05, 0.4)}
  ${c.front === "pines" ? pines(w, h, y + h * 0.16, h * 0.17, r, c.ink) : ""}
  ${c.front === "trees" ? trees(w, h, y + h * 0.16, h * (w > h ? 0.62 : 0.4), r, c.ink, w > h ? 5 : 2) : ""}
  ${box(0, y + h * 0.05, w, h * (0.95 - horizon), "url(#ground)")}
  ${person ? figure(w * person[0], y + h * 0.07, person[1], c.ink) : ""}
  ${c.air !== "stars" ? weather(c.air, w, h, c, r) : ""}
  <rect width="${w}" height="${h}" fill="url(#edges)"/>`;
}

const FONT = `font-family="Bahnschrift, 'Arial Narrow', 'Segoe UI', sans-serif" font-weight="700"`;

function cover(game, index) {
  const [w, h] = [600, 900];
  const subtitle = game.title.replace(/^Resident Evil:?\s*/i, "").replace(/\s*\(\d{4}\)/, "").replace(/^\d+:?\s*/, "").toUpperCase();
  const mark = () => {
    const text = SCENES[game.id].mark;
    const size = [0, 520, 400, 330, 270][text.length];
    // El signo hace de luna: es lo que ilumina la escena.
    return `<text x="${w / 2}" y="${430 + size * 0.02}" text-anchor="middle" ${FONT} font-size="${size}" fill="url(#mark)" letter-spacing="${text.length > 1 ? -10 : 0}">${text}</text>`;
  };
  const size = Math.min(76, 760 / Math.max(subtitle.length, 1));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  ${scene(game, index, w, h, { sun: [0.5, 0.36], at: 0.5, horizon: 0.6, radius: 96, place: 190, person: SCENES[game.id].land === "dunes" && [0.5, 100], mark })}
  <text x="${w / 2 + 5}" y="${subtitle ? 758 : 790}" text-anchor="middle" ${FONT} font-size="${subtitle ? 32 : 46}" letter-spacing="${subtitle ? 11 : 9}" fill="#ffffff">RESIDENT EVIL</text>
  ${subtitle ? `<text x="${w / 2}" y="${762 + size}" text-anchor="middle" ${FONT} font-size="${n(size)}" letter-spacing="2" fill="${SCENES[game.id].light}">${escapeXml(subtitle)}</text>` : ""}
  <text x="${w / 2}" y="874" text-anchor="middle" ${FONT} font-size="15" letter-spacing="3" fill="#ffffff" opacity="0.55">${game.releaseYear} · PORTADA DE MUESTRA</text>
</svg>
`;
}

/** Sin texto: la ficha escribe el nombre a la izquierda, por eso todo ocurre a la derecha. */
function hero(game, index) {
  const [w, h] = [1920, 800];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  ${scene(game, index, w, h, { sun: [0.66, 0.36], at: 0.68, horizon: 0.7, radius: 120, place: 300, person: [0.49, 120] })}
</svg>
`;
}

/** Sin líneas vacías ni espacios al final (las capas opcionales los dejan). */
const tidy = (svg) => svg.replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n");

games.forEach((game, i) => {
  if (!SCENES[game.id]) throw new Error(`Falta la escena de ${game.id} en SCENES`);
  writeFileSync(join(outDir, `${game.id}-cover.svg`), tidy(cover(game, i)));
  writeFileSync(join(outDir, `${game.id}-hero.svg`), tidy(hero(game, i)));
});

console.log(`Generados ${games.length * 2} placeholders en public/placeholders/`);
