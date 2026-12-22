import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { stage, type StageGroup } from "../engine/stage";
import { formatPlaytime, playtimeMinutesOn } from "../lib/library";
import type { LibraryEntry } from "../store/useLibrary";
import { Axis } from "./Axis";
import styles from "./Spectrum.module.css";

interface SpectrumProps {
  entries: LibraryEntry[];
  groups: StageGroup[];
  activeId: string | null;
  onSeek: (id: string) => void;
}

/** Líneas a cada lado del juego enfocado que crecen con él. */
const LENS = 7;

/**
 * La biblioteca como espectro: una línea por juego, del color de su portada y
 * tan alta como sus horas. Sirve para saltar a cualquier punto del río.
 */
export function Spectrum(props: SpectrumProps) {
  return props.entries.length < 2 ? null : <Lines {...props} />;
}

function Lines({ entries, groups, activeId, onSeek }: SpectrumProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState(-1);
  const seeking = useRef(false);
  const count = entries.length;
  const index = Math.max(0, entries.findIndex((e) => e.game.id === activeId));

  const energies = useMemo(() => {
    // Escala logarítmica: un juego de mil horas no aplasta a los demás.
    const level = (minutes: number) => Math.log1p(minutes / 45);
    const minutes = entries.map((e) => playtimeMinutesOn(e.game, e.platforms));
    const max = level(Math.max(60, ...minutes));
    return minutes.map((m) => level(m) / max);
  }, [entries]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => setWidth(canvas.clientWidth));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || width === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const colors: (string | null)[] = entries.map(() => null);
    const slot = width / Math.max(1, count);
    const line = Math.min(3, Math.max(1, slot * 0.42));
    let drawn = "";

    const draw = () => {
      let pending = 0;
      entries.forEach((e, i) => {
        colors[i] ??= stage.colorOf(e.game.id);
        if (!colors[i]) pending++;
      });
      const at = stage.focusPosition;
      const ink = getComputedStyle(canvas).color;
      const state = `${at.toFixed(3)} ${pending} ${ink}`;
      if (state === drawn) return;
      drawn = state;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      entries.forEach((_, i) => {
        // Las líneas cercanas al juego enfocado crecen, como bajo una lupa.
        const near = Math.max(0, 1 - Math.abs(i - at) / LENS) ** 2;
        const lit = i === hovered ? 1 : 0.7 + 0.3 * near;
        const h = 3 + (height - 4) * Math.min(1, energies[i] * 0.84 + near * 0.16 + (i === hovered ? 0.12 : 0));
        ctx.globalAlpha = lit;
        ctx.fillStyle = colors[i] ?? ink;
        ctx.fillRect((i + 0.5) * slot - line / 2, height - h, line, h);
      });
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink;
      ctx.fillRect((at + 0.5) * slot - 1, 0, 2, height);
    };
    draw();
    stage.onFrame.add(draw);
    return () => void stage.onFrame.delete(draw);
  }, [entries, energies, count, width, hovered]);

  const at = (e: PointerEvent) => {
    const box = canvasRef.current!.getBoundingClientRect();
    return Math.min(count - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * count)));
  };
  const seek = (e: PointerEvent) => {
    const i = at(e);
    setHovered(i);
    if (seeking.current && entries[i] && i !== index) onSeek(entries[i].game.id);
  };

  const current = entries[index];
  const over = hovered >= 0 ? entries[hovered] : undefined;
  return (
    <div
      className={styles.spectrum}
      role="slider"
      tabIndex={0}
      aria-label="Recorrer la biblioteca"
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={index + 1}
      aria-valuetext={current?.game.title}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        seeking.current = true;
        seek(e);
      }}
      onPointerMove={seek}
      onPointerUp={() => (seeking.current = false)}
      onPointerCancel={() => (seeking.current = false)}
      onPointerLeave={() => setHovered(-1)}
    >
      {over && (
        <p className={styles.reading} style={{ left: `clamp(110px, ${((hovered + 0.5) / count) * 100}%, 100% - 110px)` }}>
          <b>{over.game.title}</b> {playtimeMinutesOn(over.game, over.platforms) > 0 && formatPlaytime(playtimeMinutesOn(over.game, over.platforms))}
        </p>
      )}
      <canvas ref={canvasRef} className={styles.lines} />
      <Axis groups={groups} count={count} />
    </div>
  );
}
