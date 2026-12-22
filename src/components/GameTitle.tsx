import type { CSSProperties } from "react";
import styles from "./GameTitle.module.css";

/** Ancho aproximado de un texto en la letra de los títulos (Chakra Petch 700), en em. */
function emWidth(text: string): number {
  let width = 0;
  for (const c of text) {
    if (/[\s.,:;'’!|Iijl]/.test(c)) width += 0.26;
    else if (/[frt1()-]/.test(c)) width += 0.39;
    else if (/[mMW™@]/.test(c)) width += 0.85;
    else if (/[w\p{Lu}0-9&]/u.test(c)) width += 0.65;
    else width += 0.57;
  }
  return Math.max(width, 1);
}

const SPACE = 0.26;
const MAX_LINES = 3;

/** Líneas que ocupa un texto en una columna de `width` em. */
function linesIn(width: number, words: number[]): number {
  let lines = 1;
  let used = -SPACE;
  for (const word of words) {
    if (used + SPACE + word > width) {
      lines++;
      used = word;
    } else used += SPACE + word;
  }
  return lines;
}

/** Columna mínima (en em) para que el nombre quepa en tres líneas sin cortar palabras. */
function fitWidth(title: string): number {
  const words = title.split(/\s+/).map(emWidth);
  // Un nombre largo no llena las tres líneas: queda algo de aire.
  let width = Math.max(...words, emWidth(title) / 2.5);
  while (linesIn(width, words) > MAX_LINES) width += 0.1;
  return width;
}

interface GameTitleProps {
  title: string;
  as?: "h1" | "h2";
  id?: string;
  className?: string;
}

/**
 * Nombre de un juego en grande. El tamaño se ajusta al ancho disponible (--col):
 * nunca corta una palabra ni pasa de tres líneas.
 */
export function GameTitle({ title, as: Tag = "h2", id, className }: GameTitleProps) {
  const style = { "--fit": fitWidth(title).toFixed(2) } as CSSProperties;
  return (
    <Tag id={id} className={className ? `${styles.title} ${className}` : styles.title} style={style}>
      {title}
    </Tag>
  );
}
