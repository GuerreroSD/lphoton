// Búsqueda de la biblioteca. Entiende títulos (también por siglas o con una letra
// cambiada), frases como "instalados sin estrenar" o "menos de 5 horas", y órdenes
// como "jugar stray" o "tema claro". Todo ocurre en el equipo, sin red.

import type { LibraryEntry } from "../store/useLibrary";
import { PLATFORM_NAMES, type Platform } from "../types";
import { lastPlayedAt, playtimeMinutesOn } from "./library";

export type CommandId =
  | "settings" | "forums" | "profile" | "theme-light" | "theme-dark" | "wall" | "river" | "surprise" | "sync";

export interface SearchResult {
  /** Juegos que coinciden, del mejor al peor. */
  entries: LibraryEntry[];
  /** Cómo se entendió la frase (para mostrarlo). */
  understood: string[];
  /** `exact`: se escribió la orden completa, así que gana sobre los juegos que coincidan. */
  command: { id: CommandId; label: string; exact: boolean } | null;
  /** La frase pide jugar ("jugar stray"): Enter lanza en vez de abrir la ficha. */
  wantsPlay: boolean;
}

/** Minúsculas, sin tildes ni signos: "Battlefield™ 6" → "battlefield 6". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f™®©]/g, "")
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const COMMANDS: { id: CommandId; label: string; phrases: string[] }[] = [
  { id: "surprise", label: "Elegir un juego al azar", phrases: ["sorprendeme", "al azar", "azar", "aleatorio", "no se que jugar"] },
  { id: "settings", label: "Abrir Configuraciones", phrases: ["configuraciones", "configuracion", "ajustes", "opciones"] },
  { id: "profile", label: "Abrir Perfil", phrases: ["perfil", "estadisticas"] },
  { id: "forums", label: "Abrir Foros", phrases: ["foros", "comunidad"] },
  { id: "theme-light", label: "Cambiar al tema claro", phrases: ["tema claro", "modo claro"] },
  { id: "theme-dark", label: "Cambiar al tema oscuro", phrases: ["tema oscuro", "modo oscuro"] },
  { id: "wall", label: "Ver la biblioteca como muro", phrases: ["muro", "ver todo"] },
  { id: "river", label: "Ver la biblioteca como río", phrases: ["rio", "linea de tiempo"] },
  { id: "sync", label: "Sincronizar la biblioteca", phrases: ["sincronizar", "actualizar biblioteca"] },
];

function findCommand(q: string) {
  if (q.length < 3) return null;
  const found = COMMANDS.find((c) => c.phrases.some((p) => p === q || (q.length >= 4 && p.startsWith(q))));
  return found ? { id: found.id, label: found.label, exact: found.phrases.includes(q) } : null;
}

type Test = (e: LibraryEntry) => boolean;

const minutesOf = (e: LibraryEntry) => playtimeMinutesOn(e.game, e.platforms);
const isInstalled: Test = (e) => e.game.sources.some((s) => s.installed && e.platforms.includes(s.platform));
const neverPlayed: Test = (e) => lastPlayedAt(e.game) === 0 && minutesOf(e) === 0;
const DAY = 86_400_000;

interface Reading {
  tests: Test[];
  understood: string[];
  sort: ((a: LibraryEntry, b: LibraryEntry) => number) | null;
}

/** Frases que filtran. Cada una consume su parte del texto; el resto se busca en los títulos. */
const RULES: { pattern: RegExp; read: (m: RegExpMatchArray, out: Reading) => void }[] = [
  {
    pattern: /\b(no instalad[oa]s?|sin instalar)\b/,
    read: (_, o) => (o.tests.push((e) => !isInstalled(e)), o.understood.push("sin instalar")),
  },
  { pattern: /\binstalad[oa]s?\b/, read: (_, o) => (o.tests.push(isInstalled), o.understood.push("instalados")) },
  {
    pattern: /\b(sin estrenar|sin jugar|nunca (?:he )?(?:jugad[oa]s?|abiert[oa]s?)|(?:que )?no he jugado|nunca)\b/,
    read: (_, o) => (o.tests.push(neverPlayed), o.understood.push("sin estrenar")),
  },
  {
    pattern: /\b(olvidad[oa]s?|abandonad[oa]s?)\b/,
    read: (_, o) => {
      o.tests.push((e) => minutesOf(e) >= 60 && Date.now() - lastPlayedAt(e.game) > 365 * DAY);
      o.understood.push("sin abrir hace más de un año");
      o.sort = (a, b) => minutesOf(b) - minutesOf(a);
    },
  },
  {
    pattern: /\brecientes?\b/,
    read: (_, o) => (o.tests.push((e) => Date.now() - lastPlayedAt(e.game) < 30 * DAY), o.understood.push("últimos 30 días")),
  },
  {
    pattern: /\bmenos jugad[oa]s?\b/,
    read: (_, o) => {
      o.tests.push((e) => minutesOf(e) > 0);
      o.understood.push("de menos a más horas");
      o.sort = (a, b) => minutesOf(a) - minutesOf(b);
    },
  },
  {
    pattern: /\b(mas jugad[oa]s?|top)\b/,
    read: (_, o) => {
      o.tests.push((e) => minutesOf(e) > 0);
      o.understood.push("de más a menos horas");
      o.sort = (a, b) => minutesOf(b) - minutesOf(a);
    },
  },
  {
    pattern: /\b(menos|mas) de (\d{1,5}) ?(h|hrs?|horas?|min|minutos?)\b/,
    read: ([, side, amount, unit], o) => {
      const limit = Number(amount) * (unit.startsWith("m") ? 1 : 60);
      if (side === "menos") o.tests.push((e) => minutesOf(e) > 0 && minutesOf(e) < limit);
      else o.tests.push((e) => minutesOf(e) > limit);
      o.understood.push(`${side === "mas" ? "más" : "menos"} de ${amount} ${unit.startsWith("m") ? "min" : "h"}`);
    },
  },
  {
    pattern: /\b(?:en |de )?(steam|epic(?: games)?|gog)\b/,
    read: ([, name], o) => {
      const platform = name.split(" ")[0] as Platform;
      o.tests.push((e) => e.platforms.includes(platform));
      o.understood.push(PLATFORM_NAMES[platform]);
    },
  },
];

const YEAR = /\b(?:(?:de|en|del) )?((?:19|20)\d\d)\b/;
const FILLER = /\b(juegos?|mis|los|las|que|tengo|con|de|en|y)\b/g;

const initials = (words: string[]) => words.map((w) => (/^\d/.test(w) ? w : w[0])).join("");

/** Cantidad de letras cambiadas, sobrantes o faltantes entre dos palabras. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** Tolera errores de tipeo según el largo: "skirym" encuentra "skyrim". */
const nearly = (typed: string, word: string) =>
  typed.length >= 4 &&
  typed[0] === word[0] &&
  distance(typed, word.slice(0, Math.max(typed.length, word.length - 1))) <= (typed.length >= 6 ? 2 : 1);

/** Los números deben calzar: "resident evil 2" no es "resident evil 4 (2005)". */
const begins = (word: string, typed: string) => (/^\d$/.test(typed) ? word === typed : word.startsWith(typed));

/** Puntaje de un título frente al texto buscado; 0 = no coincide. */
export function scoreTitle(title: string, query: string): number {
  const t = normalize(title);
  if (!query) return 1;
  if (t === query) return 100;
  const words = t.split(" ");
  const wanted = query.split(" ");
  if (wanted.every((w, i) => words[i] !== undefined && begins(words[i], w))) return 90;
  if (wanted.every((w) => words.some((x) => begins(x, w)))) return words[0].startsWith(wanted[0]) ? 80 : 70;
  const compact = query.replace(/ /g, "");
  if (compact.length >= 2) {
    // Siglas: "re4", "gta", "rdr2"; también sin artículos ("tlou" y "lou").
    if (initials(words).startsWith(compact)) return 60;
    if (initials(words.filter((w) => !["the", "of", "and"].includes(w))).startsWith(compact)) return 55;
  }
  if (query.length >= 3 && t.includes(query)) return 50;
  if (wanted.every((w) => words.some((x) => begins(x, w) || nearly(w, x)))) return 20;
  return 0;
}

/** Interpreta lo escrito. `entries` debe venir ordenado por última sesión. */
export function search(text: string, entries: LibraryEntry[]): SearchResult {
  const typed = normalize(text);
  if (!typed) return { entries, understood: [], command: null, wantsPlay: false };

  const command = findCommand(typed);
  const verb = typed.match(/^(jugar|juega|lanzar|lanza|abrir|abre|instalar|instala)\s+(?=\S)/);
  const wantsPlay = !!verb && /^(jug|lanz)/.test(verb[1]);
  let rest = verb ? typed.slice(verb[0].length) : typed;

  const out: Reading = { tests: [], understood: [], sort: null };
  const consume = (pattern: RegExp, read: (m: RegExpMatchArray) => void) => {
    const m = rest.match(pattern);
    if (!m) return;
    read(m);
    rest = rest.replace(pattern, " ").replace(/\s+/g, " ").trim();
  };
  // Si el texto completo ya es un título ("epic mickey"), no se interpreta como filtro.
  const literal = entries.some((e) => scoreTitle(e.game.title, rest) >= 70);
  if (!literal) {
    RULES.forEach((rule) => consume(rule.pattern, (m) => rule.read(m, out)));
    consume(YEAR, ([, year]) => {
      out.tests.push((e) => {
        const at = lastPlayedAt(e.game);
        return at > 0 && new Date(at).getFullYear() === Number(year);
      });
      out.understood.push(`última vez en ${year}`);
    });
    if (out.tests.length > 0) rest = rest.replace(FILLER, " ").replace(/\s+/g, " ").trim();
  }

  const passing = entries.filter((e) => out.tests.every((test) => test(e)));
  const scored = passing
    .map((entry, order) => ({ entry, order, score: scoreTitle(entry.game.title, rest) }))
    .filter((r) => r.score > 0);
  scored.sort((a, b) => (rest ? b.score - a.score : 0) || (out.sort?.(a.entry, b.entry) ?? 0) || a.order - b.order);
  // Con coincidencias buenas, las dudosas solo estorban.
  const best = scored[0]?.score ?? 0;
  const useful = rest && best >= 50 ? scored.filter((r) => r.score >= 50) : scored;
  return { entries: useful.map((r) => r.entry), understood: out.understood, command, wantsPlay };
}
