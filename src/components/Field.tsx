import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { stage } from "../engine/stage";
import { formatPlaytime, lastPlayedAt, playtimeMinutesOn } from "../lib/library";
import { lightDistance } from "../lib/time";
import type { LibraryEntry } from "../store/useLibrary";
import type { LibraryView } from "../types";
import styles from "./Field.module.css";

interface FieldProps {
  entries: LibraryEntry[];
  /** En el espectro no hay juego enfocado: un clic abre la ficha. */
  view: LibraryView | "spectrum";
  activeId: string | null;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
}

const DRAG_THRESHOLD = 6;
const RIVER_STEP_PX = 96;
const DOUBLE_CLICK_MS = 380;

const ndc = (x: number, y: number) => [(x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2] as const;

/** Lo que dice el rótulo: en el espectro importan las horas; en la biblioteca, la distancia. */
function describe(entry: LibraryEntry, view: FieldProps["view"]): string {
  const last = lastPlayedAt(entry.game);
  const minutes = playtimeMinutesOn(entry.game, entry.platforms);
  if (last === 0 && minutes === 0) return "Sin estrenar";
  if (view === "spectrum") return minutes > 0 ? formatPlaytime(minutes) : "Sin horas registradas";
  return last > 0 ? `a ${lightDistance(last)}` : formatPlaytime(minutes);
}

/**
 * Superficie sobre las portadas de la escena: rueda o arrastre para recorrer,
 * clic para enfocar un juego y otro clic para abrir su ficha. Para lectores de
 * pantalla es una lista con el juego enfocado como opción activa.
 */
export function Field({ entries, view, activeId, onSelect, onOpen }: FieldProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const hoverRef = useRef<string | null>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{ x: number; last: number; from: number; moved: boolean } | null>(null);
  const wheel = useRef(0);
  const lastClick = useRef(0);

  // Las portadas se mueven solas: lo que hay bajo el cursor se revisa en cada cuadro.
  useEffect(() => {
    const onFrame = () => {
      const at = pointer.current;
      const id = at && !drag.current?.moved ? stage.pick(...ndc(at.x, at.y)) : null;
      if (id !== hoverRef.current) {
        hoverRef.current = id;
        stage.setHover(id);
        setHovered(id);
      }
      const tag = tagRef.current;
      const rect = tag && id ? stage.rectOf(id) : null;
      if (!tag || !rect) return;
      const half = tag.offsetWidth / 2 + 12;
      const x = Math.min(Math.max(rect.x + rect.width / 2, half), window.innerWidth - half);
      tag.style.transform = `translate(${x}px, ${rect.y - 10}px) translate(-50%, -100%)`;
      tag.style.opacity = "1";
    };
    stage.onFrame.add(onFrame);
    return () => {
      stage.onFrame.delete(onFrame);
      stage.setHover(null);
    };
  }, []);

  const move = useCallback(
    (to: number) => {
      const entry = entries[Math.min(Math.max(to, 0), entries.length - 1)];
      if (entry) onSelect(entry.game.id);
    },
    [entries, onSelect],
  );
  const indexOfActive = () => Math.max(0, entries.findIndex((e) => e.game.id === activeId));

  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || view === "spectrum") return;
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const delta = raw * (e.deltaMode === 1 ? 33 : 1);
    if (view === "wall") return stage.scrollWall(delta / 80);
    // Una muesca de la rueda es un juego; un panel táctil manda muchos pasos pequeños.
    if (Math.abs(delta) >= 80) wheel.current = Math.sign(delta) * 50;
    else wheel.current += delta;
    const steps = Math.trunc(wheel.current / 50);
    if (steps === 0) return;
    wheel.current = 0;
    move(indexOfActive() + steps);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, last: e.clientX, from: indexOfActive(), moved: false };
  };

  const onPointerMove = (e: PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY };
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (view === "spectrum" || (!d.moved && Math.abs(dx) < DRAG_THRESHOLD)) return;
    d.moved = true;
    if (view === "wall") {
      const column = (window.innerHeight * 0.69) / stage.rows / 1.5;
      stage.scrollWall((d.last - e.clientX) / column);
      d.last = e.clientX;
    } else {
      const to = Math.round(d.from - dx / RIVER_STEP_PX);
      if (to !== indexOfActive()) move(to);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || e.button !== 0) return;
    // En un doble clic la portada ya va en camino: cuenta la que se eligió primero.
    const double = performance.now() - lastClick.current < DOUBLE_CLICK_MS;
    lastClick.current = performance.now();
    const id = double ? activeId : stage.pick(...ndc(e.clientX, e.clientY));
    if (!id) return;
    if (id === activeId || view === "spectrum") onOpen(id);
    else onSelect(id);
  };

  const options = useMemo(
    () =>
      entries.map(({ game }) => (
        <div key={game.id} id={`juego-${game.id}`} role="option" aria-selected={game.id === activeId}>
          {game.title}
        </div>
      )),
    [entries, activeId],
  );
  const tagged = hovered && hovered !== activeId ? entries.find((e) => e.game.id === hovered) : undefined;

  return (
    <>
      <div
        className={styles.field}
        role="listbox"
        // El espectro repite la biblioteca: con teclado se llega a los mismos juegos desde allí.
        tabIndex={view === "spectrum" ? -1 : 0}
        aria-hidden={view === "spectrum" || undefined}
        aria-label="Juegos"
        aria-activedescendant={activeId ? `juego-${activeId}` : undefined}
        data-hovering={hovered !== null || undefined}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => (pointer.current = null)}
      >
        <div className="visually-hidden" role="presentation">
          {options}
        </div>
      </div>
      {tagged && (
        <div key={tagged.game.id} ref={tagRef} className={styles.tag} aria-hidden="true">
          <span className={styles.tagTitle}>{tagged.game.title}</span>
          <span className={styles.tagMeta}>{describe(tagged, view)}</span>
        </div>
      )}
    </>
  );
}
