import type { ReactNode } from "react";
import type { LibraryEntry } from "../store/useLibrary";
import styles from "./CoverGrid.module.css";
import { GameCover } from "./GameCover";

interface CoverGridProps {
  entries: LibraryEntry[];
  onPlay: (entry: LibraryEntry) => void;
  header: ReactNode;
  controls: ReactNode;
  /** Qué mostrar si no hay portadas. */
  empty: ReactNode;
}

/** Biblioteca sin escena 3D: una grilla de portadas que corre en cualquier equipo. */
export function CoverGrid({ entries, onPlay, header, controls, empty }: CoverGridProps) {
  return (
    <div className={styles.library}>
      <header className={styles.header}>
        {header}
        {controls}
      </header>
      {entries.length === 0 ? (
        empty
      ) : (
        <ul className={styles.grid} aria-label="Portadas">
          {entries.map((e) => (
            <li key={e.game.id}>
              <GameCover entry={e} onPlay={onPlay} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
