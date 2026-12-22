import { memo, useState } from "react";
import { Link } from "react-router-dom";
import { DownloadGlyph, PlayGlyph } from "../assets/icons/icons";
import { formatPlaytime, launchSource, playtimeMinutesOn } from "../lib/library";
import { useAppStore } from "../store/appStore";
import type { LibraryEntry } from "../store/useLibrary";
import styles from "./GameCover.module.css";

interface GameCoverProps {
  entry: LibraryEntry;
  onPlay: (entry: LibraryEntry) => void;
}

/** Portada de la grilla plana. Los juegos sin instalar se ven atenuados. */
export const GameCover = memo(function GameCover({ entry, onPlay }: GameCoverProps) {
  const { game, platforms } = entry;
  const setActiveGame = useAppStore((s) => s.setActiveGame);
  const [failed, setFailed] = useState(!game.coverUrl);
  const installed = launchSource(game, platforms)?.installed ?? false;
  const minutes = playtimeMinutesOn(game, platforms);

  return (
    <div className={styles.cover} data-away={!installed || undefined} onFocus={() => setActiveGame(game.id)}>
      <Link
        to={`/juego/${game.id}`}
        className={styles.art}
        aria-label={installed ? game.title : `${game.title} (no instalado)`}
        draggable={false}
      >
        {failed ? (
          <span className={styles.fallback}>{game.title}</span>
        ) : (
          <img
            src={game.coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            width={600}
            height={900}
            onError={() => setFailed(true)}
          />
        )}
      </Link>
      <div className={styles.caption} aria-hidden="true">
        <span className={styles.title}>{game.title}</span>
        <span className={styles.meta}>{minutes > 0 ? formatPlaytime(minutes) : "Sin estrenar"}</span>
      </div>
      {/* Fuera del orden de tabulación: con teclado se juega desde la ficha (Enter en la portada). */}
      <button
        type="button"
        className={styles.action}
        tabIndex={-1}
        aria-label={installed ? `Jugar ${game.title}` : `Instalar ${game.title}`}
        onClick={() => onPlay(entry)}
      >
        {installed ? <PlayGlyph /> : <DownloadGlyph />}
      </button>
    </div>
  );
});
