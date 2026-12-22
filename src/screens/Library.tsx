import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { InstallButton, PlayButton, TextButton } from "../components/Button";
import { Segmented } from "../components/Choice";
import { CoverGrid } from "../components/CoverGrid";
import { Field } from "../components/Field";
import { GameTitle } from "../components/GameTitle";
import { useLaunchFlow } from "../components/LaunchFlow";
import { LibraryFilters } from "../components/LibraryFilters";
import { PlatformBadges } from "../components/PlatformBadge";
import { PlatformHint } from "../components/PlatformHint";
import { Spectrum } from "../components/Spectrum";
import { Toast } from "../components/Toast";
import { stage, type StageGroup } from "../engine/stage";
import { compareTitles, formatPlaytime, lastPlayedAt, launchSource, playtimeMinutesOn, reportStartup } from "../lib/library";
import { useFlat, useStageView } from "../lib/scene";
import { search, type CommandId, type SearchResult } from "../lib/search";
import { ago, groupByEra, lightDistance } from "../lib/time";
import { NO_FILTERS, useAppStore } from "../store/appStore";
import { matchesFilters, useLibrary, type LibraryEntry } from "../store/useLibrary";
import type { LibrarySort, LibraryView } from "../types";
import styles from "./Library.module.css";

const VIEW_OPTIONS: { value: LibraryView; label: string }[] = [
  { value: "time", label: "Río" },
  { value: "wall", label: "Muro" },
];

const SORT_OPTIONS: { value: LibrarySort; label: string }[] = [
  { value: "title", label: "A–Z" },
  { value: "hours", label: "Más horas" },
  { value: "recent", label: "Por fecha" },
];

// RNF7: se mide una sola vez, cuando la portada enfocada ya está dibujada.
let startupReported = false;
/** La cámara llega desde el pasado solo la primera vez que se ve la biblioteca. */
let arrived = false;

const minutesOf = (e: LibraryEntry) => playtimeMinutesOn(e.game, e.platforms);

const SORTS: Record<LibrarySort, (a: LibraryEntry, b: LibraryEntry) => number> = {
  title: (a, b) => compareTitles(a.game, b.game),
  hours: (a, b) => minutesOf(b) - minutesOf(a) || compareTitles(a.game, b.game),
  recent: (a, b) => lastPlayedAt(b.game) - lastPlayedAt(a.game),
};

const NO_GROUPS: StageGroup[] = [];

/**
 * Biblioteca (§6.2). En el río la profundidad es tiempo: el juego más reciente
 * está al frente y el más antiguo, a años luz. En el muro se ve todo junto.
 */
export function Library() {
  const { status, recent } = useLibrary();
  const flat = useFlat();
  const navigate = useNavigate();
  const { play, checking, dialog, dialogOpen } = useLaunchFlow();
  const activeId = useAppStore((s) => s.activeGameId);
  const setActiveGame = useAppStore((s) => s.setActiveGame);
  const filters = useAppStore((s) => s.filters);
  const setFilters = useAppStore((s) => s.setFilters);
  const libraryView = useAppStore((s) => s.libraryView);
  const setLibraryView = useAppStore((s) => s.setLibraryView);
  const wallSort = useAppStore((s) => s.wallSort);
  const setWallSort = useAppStore((s) => s.setWallSort);
  const searchOpen = useAppStore((s) => s.searchOpen);
  const query = useAppStore((s) => s.query);
  const setQuery = useAppStore((s) => s.setQuery);
  const openSearch = useAppStore((s) => s.openSearch);
  const closeSearch = useAppStore((s) => s.closeSearch);
  const setTheme = useAppStore((s) => s.setTheme);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);

  const filtered = useMemo(() => recent.filter((e) => matchesFilters(e, filters)), [recent, filters]);
  const searching = searchOpen && query.trim() !== "";
  const result = useMemo(() => search(searching ? query : "", filtered), [searching, query, filtered]);
  // Al buscar, los resultados llegan nadando por el río: el mejor, al frente.
  const view: LibraryView = searchOpen ? "time" : libraryView;
  const entries = useMemo(() => {
    if (searching) return result.entries;
    return view === "wall" ? filtered.slice().sort(SORTS[wallSort]) : filtered;
  }, [searching, result, view, filtered, wallSort]);
  const groups = useMemo(() => (searching || view === "wall" ? NO_GROUPS : groupByEra(entries.map((e) => lastPlayedAt(e.game)))), [searching, view, entries]);
  const ids = useMemo(() => entries.map((e) => e.game.id), [entries]);
  const active = entries.find((e) => e.game.id === activeId);

  // ── La escena sigue a la interfaz ──
  useLayoutEffect(() => stage.setOrder(ids, groups), [ids, groups]);
  useStageView(view);

  // Siempre hay un juego enfocado: el más reciente, o el mejor resultado al buscar.
  useLayoutEffect(() => {
    const first = ids[0];
    if (!first) return;
    const current = useAppStore.getState().activeGameId;
    if (searching || !current || !ids.includes(current)) setActiveGame(first);
    if (!arrived) {
      arrived = true;
      stage.arrive();
    }
  }, [ids, searching, setActiveGame]);

  const total = recent.length;
  useEffect(() => {
    if (startupReported || status !== "ready") return;
    const report = () => {
      if (startupReported) return;
      startupReported = true;
      void reportStartup(total).then((ms) => ms !== null && console.info(`[LPhoton] startup_ms=${ms}`));
    };
    if (flat || total === 0) requestAnimationFrame(report);
    else stage.onReady = report;
  }, [status, total, flat]);

  // ── Acciones ──
  const open = useCallback((id: string) => navigate(`/juego/${id}`), [navigate]);
  const playEntry = (e: LibraryEntry) => {
    const source = launchSource(e.game, e.platforms);
    if (source?.installed) void play(e.game.id, source.platform);
    else open(e.game.id);
  };
  const surprise = () => {
    const pool = entries.filter((e) => e.game.id !== activeId);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    stage.setFocus(pick.game.id, "voyage");
    setActiveGame(pick.game.id);
  };
  const run = (command: CommandId) => {
    closeSearch();
    if (command === "settings") navigate("/configuraciones");
    else if (command === "forums") navigate("/foros");
    else if (command === "profile") navigate("/perfil");
    else if (command === "theme-light") setTheme("light");
    else if (command === "theme-dark") setTheme("dark");
    else if (command === "wall") setLibraryView("wall");
    else if (command === "river") setLibraryView("time");
    else if (command === "sync") void refreshLibrary();
    else surprise();
  };

  // ── Teclado ──
  const moveBy = (delta: number) => {
    const at = Math.max(0, ids.indexOf(activeId ?? ""));
    const next = ids[Math.min(Math.max(at + delta, 0), ids.length - 1)];
    if (next) setActiveGame(next);
  };
  const jumpGroup = (direction: 1 | -1) => {
    if (groups.length < 2) return moveBy(direction * stage.rows * 6);
    const at = Math.max(0, ids.indexOf(activeId ?? ""));
    const starts = groups.map((g) => g.start);
    const to = direction > 0 ? starts.find((s) => s > at) : starts.filter((s) => s < at).pop();
    moveBy((to ?? (direction > 0 ? ids.length - 1 : 0)) - at);
  };
  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  onKeyRef.current = (e) => {
    if (dialogOpen || flat || e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    const typing = target.matches("input, textarea");
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const rows = view === "wall" ? stage.rows : 1;
    const moves: Record<string, () => void> = {
      ArrowDown: () => moveBy(1),
      ArrowUp: () => moveBy(-1),
      PageDown: () => jumpGroup(1),
      PageUp: () => jumpGroup(-1),
      ...(typing
        ? {}
        : {
            ArrowRight: () => moveBy(rows),
            ArrowLeft: () => moveBy(-rows),
            Home: () => moveBy(-ids.length),
            End: () => moveBy(ids.length),
          }),
    };
    if (moves[e.key]) {
      e.preventDefault();
      moves[e.key]();
    } else if (e.key === "Enter" && !typing && !target.matches("button, a") && activeId) {
      e.preventDefault();
      open(activeId);
    } else if (e.key === "Escape" && searchOpen) {
      closeSearch();
    } else if (e.key === " " && !typing && !target.matches("button, a")) {
      e.preventDefault();
      surprise();
    } else if (!typing && e.key.length === 1 && e.key !== " ") {
      // Basta con empezar a escribir para buscar.
      e.preventDefault();
      openSearch();
      setQuery(e.key);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => onKeyRef.current(e);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const searchBox = (
    <SearchBox
      result={result}
      active={active}
      onOpen={open}
      onPlay={playEntry}
      onCommand={run}
      onClearFilters={filtered.length < recent.length ? () => setFilters(NO_FILTERS) : undefined}
    />
  );

  if (flat) {
    return (
      <>
        <CoverGrid
          entries={entries}
          onPlay={playEntry}
          header={searchOpen ? searchBox : <h1 className={styles.flatTitle}>Biblioteca</h1>}
          controls={<LibraryFilters entries={recent} />}
          empty={<EmptyState status={status} total={total} />}
        />
        {dialog}
      </>
    );
  }

  return (
    <div className={styles.library}>
      <h1 className="visually-hidden">Biblioteca</h1>
      <Field entries={entries} view={view} activeId={activeId} onSelect={setActiveGame} onOpen={open} />

      <div className={styles.notices}>
        <PlatformHint />
        <SyncWarning />
      </div>

      {searchOpen ? (
        <section className={styles.headline}>{searchBox}</section>
      ) : entries.length === 0 ? (
        <section className={styles.headline}>
          <EmptyState status={status} total={total} />
        </section>
      ) : (
        view === "time" &&
        active && (
          <section key={active.game.id} className={styles.headline} aria-label="Juego enfocado">
            <p className={styles.distance}>
              <Distance entry={active} />
              <span className={styles.path} aria-hidden="true" />
            </p>
            <GameTitle title={active.game.title} />
            <Facts entry={active} />
            <Actions entry={active} checking={checking} onPlay={playEntry} onOpen={open} />
          </section>
        )
      )}

      <div className={styles.dock}>
        {view === "wall" && active ? (
          <section key={active.game.id} className={styles.strip} aria-label="Juego enfocado">
            <div className={styles.stripText}>
              <h2 className={styles.stripTitle}>{active.game.title}</h2>
              <Facts entry={active} />
            </div>
            <Actions entry={active} checking={checking} onPlay={playEntry} onOpen={open} />
          </section>
        ) : (
          <Spectrum entries={entries} groups={groups} activeId={activeId} onSeek={setActiveGame} />
        )}
        <div className={styles.controls}>
          <LibraryFilters entries={recent} />
          <Syncing />
          <div className={styles.modes}>
            {view === "wall" && <Segmented label="Ordenar" value={wallSort} options={SORT_OPTIONS} onChange={setWallSort} />}
            <button type="button" className={styles.surprise} title="Un juego al azar (barra espaciadora)" onClick={surprise}>
              Sorpréndeme
            </button>
            <Segmented label="Vista" value={view} options={VIEW_OPTIONS} onChange={(v) => (closeSearch(), setLibraryView(v))} />
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}

function Distance({ entry }: { entry: LibraryEntry }) {
  const last = lastPlayedAt(entry.game);
  return <span>{last > 0 ? `A ${lightDistance(last)}` : "Luz que aún no ves"}</span>;
}

/** Horas, última sesión y tiendas. */
function Facts({ entry }: { entry: LibraryEntry }) {
  const minutes = minutesOf(entry);
  const last = lastPlayedAt(entry.game);
  const installed = launchSource(entry.game, entry.platforms)?.installed;
  const facts = [
    minutes > 0 ? formatPlaytime(minutes) : last > 0 ? null : "Sin estrenar",
    last > 0 ? ago(last) : null,
    installed ? null : "no instalado",
  ].filter(Boolean);
  return (
    <p className={styles.facts}>
      <span>{facts.join(" · ")}</span>
      <PlatformBadges platforms={entry.platforms} />
    </p>
  );
}

interface ActionsProps {
  entry: LibraryEntry;
  checking: boolean;
  onPlay: (e: LibraryEntry) => void;
  onOpen: (id: string) => void;
}

function Actions({ entry, checking, onPlay, onOpen }: ActionsProps) {
  const installed = launchSource(entry.game, entry.platforms)?.installed;
  // Con el cursor sobre JUGAR la escena toma impulso.
  const charge = (on: boolean) => installed && stage.setCharge(on);
  return (
    <div className={styles.actions}>
      {installed ? (
        <PlayButton
          big
          disabled={checking}
          aria-label={`Jugar ${entry.game.title}`}
          onClick={() => onPlay(entry)}
          onPointerEnter={() => charge(true)}
          onPointerLeave={() => charge(false)}
        />
      ) : (
        <InstallButton big aria-label={`Instalar ${entry.game.title}`} onClick={() => onPlay(entry)} />
      )}
      <TextButton onClick={() => onOpen(entry.game.id)}>Ver ficha</TextButton>
    </div>
  );
}

interface SearchBoxProps {
  result: SearchResult;
  active: LibraryEntry | undefined;
  onOpen: (id: string) => void;
  onPlay: (e: LibraryEntry) => void;
  onCommand: (id: CommandId) => void;
  onClearFilters?: () => void;
}

/** La búsqueda ocupa el lugar del título: lo que escribes es el titular. */
function SearchBox({ result, active, onOpen, onPlay, onCommand, onClearFilters }: SearchBoxProps) {
  const query = useAppStore((s) => s.query);
  const setQuery = useAppStore((s) => s.setQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);

  const typed = query.trim() !== "";
  const { command, entries, understood, wantsPlay } = result;
  const commandFirst = command !== null && (command.exact || entries.length === 0);
  const match = typed && entries.length > 0 ? active : undefined;

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (commandFirst) onCommand(command.id);
    else if (match && (wantsPlay || e.ctrlKey)) onPlay(match);
    else if (match) onOpen(match.game.id);
  };

  let hint: ReactNode = "Prueba con un nombre, sus siglas, “sin estrenar”, “menos de 5 horas” o “tema claro”.";
  if (typed && commandFirst) {
    hint = (
      <TextButton onClick={() => onCommand(command.id)}>
        {command.label} <kbd className={styles.key}>Enter</kbd>
      </TextButton>
    );
  } else if (typed && entries.length === 0) {
    hint = (
      <>
        Nada coincide con “{query.trim()}”.{" "}
        {onClearFilters && <TextButton onClick={onClearFilters}>Buscar sin los filtros</TextButton>}
      </>
    );
  } else if (typed) {
    hint = [`${entries.length} ${entries.length === 1 ? "juego" : "juegos"}`, ...understood].join(" · ");
  }

  return (
    <div className={styles.search} role="search">
      <label htmlFor="library-search" className="visually-hidden">
        Buscar en la biblioteca
      </label>
      <input
        id="library-search"
        ref={inputRef}
        className={styles.searchInput}
        data-long={query.length > 12 || undefined}
        value={query}
        placeholder="Buscar"
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className={styles.hint} role="status">
        {hint}
      </div>
      {match && !commandFirst && (
        <div key={match.game.id} className={styles.match}>
          <p className={styles.matchTitle}>{match.game.title}</p>
          <Facts entry={match} />
          <Actions entry={match} checking={false} onPlay={onPlay} onOpen={onOpen} />
        </div>
      )}
    </div>
  );
}

function EmptyState({ status, total }: { status: string; total: number }) {
  const syncing = useAppStore((s) => s.syncing);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const setFilters = useAppStore((s) => s.setFilters);
  if (status === "idle" || status === "loading") {
    return (
      <p className="visually-hidden" role="status">
        Cargando tu biblioteca…
      </p>
    );
  }
  if (status === "error") {
    return (
      <div role="alert">
        <h2 className={styles.emptyTitle}>No pudimos cargar tu biblioteca</h2>
        <TextButton onClick={() => void refreshLibrary()} disabled={syncing}>
          {syncing ? "Buscando tus juegos…" : "Intentar de nuevo"}
        </TextButton>
      </div>
    );
  }
  if (total === 0) {
    return (
      <div role="status">
        <h2 className={styles.emptyTitle}>{syncing ? "Buscando tus juegos…" : "Tu biblioteca está vacía"}</h2>
        {!syncing && (
          <p className={styles.emptyText}>
            No encontramos juegos en tus plataformas vinculadas. <Link to="/configuraciones">Revisar plataformas</Link>
          </p>
        )}
      </div>
    );
  }
  return (
    <div role="status">
      <h2 className={styles.emptyTitle}>Ningún juego coincide</h2>
      <p className={styles.emptyText}>No hay juegos con esos filtros a la vez.</p>
      <TextButton onClick={() => setFilters(NO_FILTERS)}>Ver toda la biblioteca</TextButton>
    </div>
  );
}

function Syncing() {
  const syncing = useAppStore((s) => s.syncing);
  // Las sincronizaciones rápidas no se anuncian: un parpadeo no informa nada.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!syncing) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 700);
    return () => clearTimeout(timer);
  }, [syncing]);
  return slow ? (
    <p className={styles.syncing} role="status">
      Sincronizando…
    </p>
  ) : null;
}

function SyncWarning() {
  const warning = useAppStore((s) => s.syncWarning);
  const syncing = useAppStore((s) => s.syncing);
  if (!warning || syncing) return null;
  return (
    <Toast tone="error">
      {warning} <Link to="/configuraciones">Ver cómo solucionarlo</Link>
    </Toast>
  );
}
