import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CheckGlyph } from "../assets/icons/icons";
import { TextButton } from "../components/Button";
import { ProgressBar } from "../components/ProgressBar";
import { stage } from "../engine/stage";
import { rumble } from "../lib/gamepad";
import { LAUNCH_STEPS, launchGame } from "../lib/launcher";
import { useFlat, useStageView } from "../lib/scene";
import { useNight } from "../lib/theme";
import { useAppStore } from "../store/appStore";
import { useLibrary } from "../store/useLibrary";
import { PLATFORM_NAMES, type LaunchProgress, type Platform } from "../types";
import styles from "./LaunchScreen.module.css";

const PLATFORMS: Platform[] = ["steam", "epic", "gog"];

/** Velocidad (fracción de la luz) según lo avanzado: cada paso real acelera el viaje. */
const speedFor = (progress: number) => 0.16 + 0.8 * progress ** 0.85;
const CRUISE = 0.24;

/** Pantalla de carga (§6.5): el juego viaja hacia la velocidad de la luz mientras arranca. */
export function LaunchScreen() {
  const flat = useFlat();
  useStageView("launch");
  useNight();

  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const setActiveGame = useAppStore((s) => s.setActiveGame);
  const { entries } = useLibrary();
  const game = entries.find((e) => e.game.id === id)?.game;

  const requested = params.get("plataforma") as Platform | null;
  const platform: Platform = requested && PLATFORMS.includes(requested) ? requested : "steam";
  const lightMode = params.get("ligero") === "1";

  const [progress, setProgress] = useState<LaunchProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ kind: "playing" | "handoff"; message: string | null } | null>(null);
  const [lightDetail, setLightDetail] = useState<string | null>(null);

  const externalId = game?.sources.find((s) => s.platform === platform)?.externalId;
  const title = game?.title ?? "";

  useEffect(() => {
    if (game) setActiveGame(id);
    // Solo importa que el juego exista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, game === undefined, setActiveGame]);

  useEffect(() => {
    if (!externalId) return;
    setProgress(null);
    setError(null);
    setOutcome(null);
    setLightDetail(null);
    stage.setWarp(speedFor(0));
    return launchGame(
      { gameId: id, title, platform, externalId, lightMode },
      {
        onProgress: (p) => {
          setProgress(p);
          stage.setWarp(speedFor(p.progress));
          if (p.step === "light-mode-applied") setLightDetail(p.detail ?? null);
        },
        onDone: (kind, message) => {
          setOutcome({ kind, message });
          if (kind === "playing") {
            setProgress((p) => ({ step: p?.step ?? "game-detected", progress: 1, detail: p?.detail }));
            stage.setWarp(1);
            stage.fireFlash();
            rumble(420);
          } else {
            stage.setWarp(CRUISE);
          }
        },
        onError: (message) => {
          setError(message);
          stage.setWarp(0);
        },
      },
    );
  }, [id, title, platform, externalId, lightMode]);

  // Al abrirse el juego, LPhoton pasa a la bandeja (la ventana se cierra sola). Esc vuelve a la ficha.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && navigate(`/juego/${id}`);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [id, navigate]);

  const playing = outcome?.kind === "playing";
  const steps = LAUNCH_STEPS.filter((s) => lightMode || s.id !== "light-mode-applied");
  const reached = playing ? steps.length : steps.findIndex((s) => s.id === progress?.step) + 1;
  const status =
    error ??
    (outcome?.kind === "handoff" ? outcome.message : null) ??
    (playing ? "Juego iniciado. LPhoton pasa a la bandeja." : `Desde ${PLATFORM_NAMES[platform]}`);

  return (
    <main className={styles.screen} data-arrived={(playing && !flat) || undefined}>
      {!flat && <Speed />}

      <section className={styles.center}>
        {flat && game?.coverUrl && <img className={styles.cover} src={game.coverUrl} alt="" width={300} height={450} />}
        <h1 className={styles.title}>{title || "Juego"}</h1>
        <p className={styles.status} role={error ? "alert" : "status"}>
          {status}
        </p>
        <div className={styles.bar}>
          <ProgressBar value={progress?.progress ?? 0.03} label="Progreso de inicio del juego" />
        </div>
        {(outcome || error) && (
          <TextButton className={styles.exit} onClick={() => navigate(error ? `/juego/${id}` : "/biblioteca")}>
            {error ? "Volver a la ficha" : "Volver a la biblioteca"}
          </TextButton>
        )}
      </section>

      <ol className={styles.steps} aria-label="Pasos">
        {steps.map((step, i) => {
          const done = i < reached;
          return (
            <li
              key={step.id}
              className={styles.step}
              data-state={done ? "done" : i === reached && !error && !outcome ? "doing" : "waiting"}
            >
              <span>
                {done ? step.done : step.doing}
                {done && step.id === "light-mode-applied" && lightDetail && (
                  <span className={styles.stepDetail}>{lightDetail}</span>
                )}
              </span>
              <span className={styles.mark} aria-hidden="true">
                {done && <CheckGlyph />}
              </span>
            </li>
          );
        })}
      </ol>
    </main>
  );
}

/** Velocidad de la escena en este instante, como fracción de c. */
function Speed() {
  const number = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // Una celda por cifra: en la letra de los títulos no miden lo mismo y el número temblaría.
    const onFrame = () => {
      const cells = number.current?.children;
      const text = stage.speed.toFixed(3).replace(".", ",");
      for (let i = 0; cells && i < cells.length; i++) if (cells[i].textContent !== text[i]) cells[i].textContent = text[i];
    };
    stage.onFrame.add(onFrame);
    return () => void stage.onFrame.delete(onFrame);
  }, []);
  return (
    <p className={styles.speed} aria-hidden="true">
      <span ref={number} className={styles.number}>
        {[..."0,000"].map((digit, i) => (
          <span key={i}>{digit}</span>
        ))}
      </span>
      <span className={styles.unit}>de la velocidad de la luz</span>
    </p>
  );
}
