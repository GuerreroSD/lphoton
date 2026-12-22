import { useLayoutEffect, useRef, useState } from "react";
import type { StageGroup } from "../engine/stage";
import styles from "./Axis.module.css";

/** Separación mínima entre dos rótulos (px). */
const GAP = 14;

/**
 * Rótulos de los años bajo un espectro. Los que no caben se omiten: gana el más reciente,
 * salvo el último tramo ("Sin estrenar"), que siempre se nombra.
 */
export function Axis({ groups, count }: { groups: StageGroup[]; count: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const ticks = Array.from(ref.current?.children ?? []) as HTMLElement[];
    const endOf = (el: HTMLElement) => el.offsetLeft + el.offsetWidth;
    const last = ticks[ticks.length - 1];
    const limit = last && endOf(last) <= width ? last.offsetLeft - GAP : width;
    let edge = -Infinity;
    for (const el of ticks) {
      const fits = el === last ? endOf(el) <= width : el.offsetLeft >= edge && endOf(el) <= limit;
      el.style.visibility = fits ? "visible" : "hidden";
      if (fits) edge = endOf(el) + GAP;
    }
  }, [groups, width, count]);

  return (
    <div ref={ref} className={styles.axis} aria-hidden="true">
      {groups.map((g) => (
        <span key={g.label} className={styles.tick} style={{ left: `${(g.start / count) * 100}%` }}>
          {g.label}
        </span>
      ))}
    </div>
  );
}
