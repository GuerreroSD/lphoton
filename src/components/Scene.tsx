import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { stage, type StageGame, type StagePalette } from "../engine/stage";
import { lastPlayedAt, totalPlaytimeMinutes } from "../lib/library";
import { useFlat } from "../lib/scene";
import { useAppStore } from "../store/appStore";
import type { Game } from "../types";
import { Ambient } from "./Ambient";
import styles from "./Scene.module.css";

function toStageGame(game: Game): StageGame {
  return {
    id: game.id,
    title: game.title,
    coverUrl: game.coverUrl,
    coverHdUrl: game.coverHdUrl ?? "",
    heroUrl: game.heroUrl,
    installed: game.sources.some((s) => s.installed),
    minutes: totalPlaytimeMinutes(game),
    lastPlayed: lastPlayedAt(game),
  };
}

/** Los colores de la escena son los de tokens.css, llevados a luz lineal. */
function readPalette(): StagePalette {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string): [number, number, number] => {
    const [r = 0, g = 0, b = 0] = css
      .getPropertyValue(`--palette-${name}-rgb`)
      .trim()
      .split(/\s+/)
      .map((v) => ((Number(v) / 255 + 0.055) / 1.055) ** 2.4);
    return [r, g, b];
  };
  return {
    void: color("void"),
    daylight: color("daylight"),
    ink: color("ink"),
    inkOnLight: color("neutral-dark"),
    beams: [color("accent"), color("primary"), color("alert")],
  };
}

/** Fondo de toda la aplicación: la escena 3D o, si no se puede, una versión plana. */
export function Scene() {
  return useFlat() ? <Ambient /> : <StageCanvas />;
}

function StageCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const games = useAppStore((s) => s.games);
  const activeGameId = useAppStore((s) => s.activeGameId);
  const signedIn = useAppStore((s) => s.username !== null && s.linkedPlatforms.length > 0);
  const loadLibrary = useAppStore((s) => s.loadLibrary);
  const setSceneFailed = useAppStore((s) => s.setSceneFailed);
  const stageGames = useMemo(() => games.map(toStageGame), [games]);
  const byDate = useMemo(
    () => stageGames.slice().sort((a, b) => b.lastPlayed - a.lastPlayed).map((g) => g.id),
    [stageGames],
  );

  // El fondo necesita la biblioteca en cualquier sección (la carga ocurre una sola vez).
  useEffect(() => {
    if (signedIn) void loadLibrary();
  }, [signedIn, loadLibrary]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const apply = () => stage.setPalette(readPalette());
    apply();
    if (document.readyState !== "complete") window.addEventListener("load", apply, { once: true });
    if (!stage.attach(canvasRef.current)) setSceneFailed(true);
    return () => {
      window.removeEventListener("load", apply);
      stage.detach();
    };
  }, [setSceneFailed]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => stage.setReducedMotion(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  // Antes que las pantallas, que ordenan y enfocan estos mismos juegos.
  useLayoutEffect(() => stage.setLibrary(stageGames), [stageGames]);

  // El juego activo ilumina la escena; al abrir en otra sección, el más reciente.
  useLayoutEffect(() => {
    const id = activeGameId ?? byDate[0] ?? null;
    if (id && !stage.includes(id)) stage.setOrder(byDate, []);
    stage.setFocus(id);
  }, [activeGameId, byDate]);

  // El cursor mueve la cámara y alumbra el agua, esté sobre lo que esté.
  useEffect(() => {
    const onMove = (e: PointerEvent) =>
      stage.setPointer({ x: (e.clientX / window.innerWidth) * 2 - 1, y: 1 - (e.clientY / window.innerHeight) * 2 });
    const onLeave = () => stage.setPointer(null);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />;
}

if (import.meta.env.DEV) Object.assign(window, { __stage: stage });
