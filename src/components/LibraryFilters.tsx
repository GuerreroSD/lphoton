import { useMemo } from "react";
import { PlatformIcon } from "../assets/icons/icons";
import { NO_FILTERS, useAppStore, type LibraryFilters as Filters } from "../store/appStore";
import { matchesFilters, type LibraryEntry } from "../store/useLibrary";
import { PLATFORM_NAMES } from "../types";
import styles from "./LibraryFilters.module.css";

type Toggle = "installedOnly" | "unplayedOnly" | "recentOnly";

const TOGGLES: { key: Toggle; label: string; hint?: string }[] = [
  { key: "installedOnly", label: "Instalados" },
  { key: "unplayedOnly", label: "Sin estrenar", hint: "Los que nunca has abierto" },
  { key: "recentOnly", label: "Recientes", hint: "Jugados en los últimos 30 días" },
];

/** Filtros de la biblioteca (§6.2). Se pueden combinar; "Todos" los quita. */
export function LibraryFilters({ entries }: { entries: LibraryEntry[] }) {
  const filters = useAppStore((s) => s.filters);
  const platforms = useAppStore((s) => s.linkedPlatforms);
  const togglePlatformFilter = useAppStore((s) => s.togglePlatformFilter);
  const setFilters = useAppStore((s) => s.setFilters);
  const none = !filters.installedOnly && !filters.unplayedOnly && !filters.recentOnly && filters.platforms.length === 0;

  const counts = useMemo(() => {
    const count = (only: Partial<Filters>) =>
      entries.filter((e) => matchesFilters(e, { ...NO_FILTERS, platforms: filters.platforms, ...only })).length;
    return {
      installedOnly: count({ installedOnly: true }),
      unplayedOnly: count({ unplayedOnly: true }),
      recentOnly: count({ recentOnly: true }),
    };
  }, [entries, filters.platforms]);

  return (
    <div className={styles.filters} role="group" aria-label="Filtros de la biblioteca">
      <button type="button" className={styles.filter} aria-pressed={none} onClick={() => setFilters(NO_FILTERS)}>
        Todos <span className={styles.count}>{entries.length}</span>
      </button>
      {TOGGLES.map(({ key, label, hint }) => (
        <button
          key={key}
          type="button"
          className={styles.filter}
          aria-pressed={filters[key]}
          title={hint}
          onClick={() => setFilters({ [key]: !filters[key] })}
        >
          {label} <span className={styles.count}>{counts[key]}</span>
        </button>
      ))}
      {platforms.length > 1 &&
        platforms.map((p) => (
          <button
            key={p}
            type="button"
            className={`${styles.filter} ${styles.platform}`}
            aria-pressed={filters.platforms.includes(p)}
            aria-label={`Solo ${PLATFORM_NAMES[p]}`}
            title={`Solo ${PLATFORM_NAMES[p]}`}
            onClick={() => togglePlatformFilter(p)}
          >
            <PlatformIcon platform={p} className={styles.icon} />
          </button>
        ))}
    </div>
  );
}
