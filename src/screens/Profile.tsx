import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Axis } from "../components/Axis";
import { TextButton } from "../components/Button";
import { Field } from "../components/Field";
import { PlatformBadge } from "../components/PlatformBadge";
import { stage } from "../engine/stage";
import { lastPlayedAt, totalPlaytimeMinutes } from "../lib/library";
import { useFlat, useStageView } from "../lib/scene";
import { groupByEra } from "../lib/time";
import { NO_FILTERS, useAppStore } from "../store/appStore";
import { matchesFilters, useLibrary } from "../store/useLibrary";
import { PLATFORM_NAMES, type Platform } from "../types";
import styles from "./Profile.module.css";

function formatHours(minutes: number): string {
  if (minutes > 0 && minutes < 60) return "< 1 h";
  return `${Math.round(minutes / 60).toLocaleString("es-CL")} h`;
}

/**
 * Perfil (§6.7): tu biblioteca como espectro de emisión. Cada juego es una línea
 * del color de su portada y tan alta como sus horas; al acercarte vuelve a ser portada.
 */
export function Profile() {
  const flat = useFlat();
  const navigate = useNavigate();
  const linked = useAppStore((s) => s.linkedPlatforms);
  const { entries, recent } = useLibrary();
  const ids = useMemo(() => recent.map((e) => e.game.id), [recent]);
  const groups = useMemo(() => groupByEra(recent.map((e) => lastPlayedAt(e.game))), [recent]);
  useStageView("spectrum");
  useLayoutEffect(() => stage.setOrder(ids, []), [ids]);

  // Las líneas crecen todo lo que deja el panel de la derecha.
  const sideRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const side = sideRef.current;
    if (!side) return;
    const measure = () => {
      const { left, bottom } = side.getBoundingClientRect();
      stage.setCeiling({ x: (left / window.innerWidth) * 2 - 1.04, y: 1 - ((bottom + 22) / window.innerHeight) * 2 });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(side);
    observer.observe(document.documentElement);
    return () => observer.disconnect();
  }, []);

  const minutes = entries.reduce((sum, e) => sum + totalPlaytimeMinutes(e.game), 0);
  const days = Math.round(minutes / 60 / 24);
  const installed = entries.filter((e) => e.game.sources.some((s) => s.installed)).length;
  const unplayed = entries.filter((e) => matchesFilters(e, { ...NO_FILTERS, unplayedOnly: true })).length;

  const byPlatform = linked.map((platform) => {
    const sources = entries.flatMap((e) => e.game.sources.filter((s) => s.platform === platform));
    return {
      platform,
      games: sources.length,
      installed: sources.filter((s) => s.installed).length,
      minutes: sources.reduce((sum, s) => sum + s.playtimeMinutes, 0),
    };
  });

  const topPlayed = entries
    .map((e) => ({ game: e.game, minutes: totalPlaytimeMinutes(e.game) }))
    .filter((e) => e.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 5);

  return (
    <div className={styles.profile}>
      <h1 className="visually-hidden">Perfil</h1>
      {!flat && <Field entries={recent} view="spectrum" activeId={null} onSelect={() => undefined} onOpen={(id) => navigate(`/juego/${id}`)} />}

      <div className={styles.panels}>
        <section className={styles.summary} aria-label="Resumen">
          <UsernameField />
          <p className={styles.hours}>{formatHours(minutes)}</p>
          <p className={styles.days}>
            {days >= 2 ? `${days.toLocaleString("es-CL")} días enteros jugando` : "de juego"}
          </p>
          <p className={styles.totals}>
            {entries.length} {entries.length === 1 ? "juego" : "juegos"} · {installed}{" "}
            {installed === 1 ? "instalado" : "instalados"} · {unplayed} sin estrenar
          </p>
        </section>

        <div ref={sideRef} className={styles.side}>
          <section aria-labelledby="profile-top">
            <h2 id="profile-top" className={styles.heading}>
              Más jugados
            </h2>
            {topPlayed.length === 0 ? (
              <p className={styles.note}>Aún no hay horas de juego registradas.</p>
            ) : (
              <ol>
                {topPlayed.map(({ game, minutes: m }) => (
                  <li key={game.id}>
                    <Link
                      to={`/juego/${game.id}`}
                      className={styles.topItem}
                      onPointerEnter={() => stage.setHover(game.id)}
                      onPointerLeave={() => stage.setHover(null)}
                      onFocus={() => stage.setHover(game.id)}
                      onBlur={() => stage.setHover(null)}
                    >
                      <span className={styles.topTitle}>{game.title}</span>
                      <span className={styles.topHours}>{formatHours(m)}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-labelledby="profile-platforms">
            <h2 id="profile-platforms" className={styles.heading}>
              Por plataforma
            </h2>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="visually-hidden">Plataforma</span>
                  </th>
                  <th scope="col">Juegos</th>
                  <th scope="col">Instalados</th>
                  <th scope="col">Horas</th>
                </tr>
              </thead>
              <tbody>
                {byPlatform.map((row) => (
                  <tr key={row.platform}>
                    <th scope="row">
                      <span className={styles.platformCell}>
                        <PlatformBadge platform={row.platform} />
                        {PLATFORM_NAMES[row.platform as Platform]}
                      </span>
                    </th>
                    <td>{row.games}</td>
                    <td>{row.installed}</td>
                    <td>{formatHours(row.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {linked.length > 1 && (
              <p className={styles.note}>Un juego que tienes en dos tiendas se cuenta en cada una.</p>
            )}
          </section>
        </div>
      </div>

      {!flat && (
        <div className={styles.axis}>
          <Axis groups={groups} count={ids.length} />
        </div>
      )}
    </div>
  );
}

function UsernameField() {
  const navigate = useNavigate();
  const username = useAppStore((s) => s.username);
  const steamAccount = useAppStore((s) => s.steamAccount);
  const setUsername = useAppStore((s) => s.setUsername);
  const signOut = useAppStore((s) => s.signOut);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(username ?? "");

  const onSignOut = () => {
    signOut();
    navigate("/login");
  };

  if (steamAccount) {
    return (
      <div className={styles.nameRow}>
        {steamAccount.avatar ? (
          <img className={styles.avatar} src={steamAccount.avatar} alt="" width={52} height={52} />
        ) : (
          <span className={styles.avatar} aria-hidden="true">
            {steamAccount.name.trim().charAt(0).toUpperCase() || "?"}
          </span>
        )}
        <span className={styles.nameBlock}>
          <span className={styles.name}>{steamAccount.name}</span>
          <span className={styles.accountKind}>Cuenta de Steam</span>
        </span>
        <TextButton onClick={onSignOut}>Cerrar sesión</TextButton>
      </div>
    );
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (clean) setUsername(clean.slice(0, 40));
    setEditing(false);
  };

  if (!editing) {
    return (
      <div className={styles.nameRow}>
        <span className={styles.avatar} aria-hidden="true">
          {(username ?? "Invitado").trim().charAt(0).toUpperCase() || "?"}
        </span>
        <span className={styles.name}>{username ?? "Invitado"}</span>
        <TextButton
          onClick={() => {
            setDraft(username ?? "");
            setEditing(true);
          }}
        >
          Cambiar nombre
        </TextButton>
        <TextButton onClick={onSignOut}>Iniciar sesión con Steam</TextButton>
      </div>
    );
  }

  return (
    <form className={styles.nameRow} onSubmit={onSubmit}>
      <label htmlFor="profile-name" className="visually-hidden">
        Nombre
      </label>
      <input
        id="profile-name"
        className={styles.input}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        maxLength={40}
        autoFocus
        autoComplete="off"
        spellCheck={false}
      />
      <TextButton type="submit">Guardar</TextButton>
      <TextButton onClick={() => setEditing(false)}>Cancelar</TextButton>
    </form>
  );
}
