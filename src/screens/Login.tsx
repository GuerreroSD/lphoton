import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { PlatformIcon } from "../assets/icons/icons";
import { PlatformLinkButton, PrimaryButton, TextButton } from "../components/Button";
import { Logo } from "../components/Logo";
import { SteamApiKeyForm } from "../components/SteamApiKeyForm";
import { Toast } from "../components/Toast";
import { stage } from "../engine/stage";
import { cancelSteamLogin, isPlatformAvailable, linkPlatform, steamLogin, unlinkPlatform } from "../lib/accounts";
import { useStageView } from "../lib/scene";
import { errorMessage, inTauri } from "../lib/tauri";
import { useNight } from "../lib/theme";
import { useAppStore } from "../store/appStore";
import { useLibrary } from "../store/useLibrary";
import type { Platform } from "../types";
import styles from "./Login.module.css";

const PLATFORMS: Platform[] = ["steam", "epic", "gog"];

const NO_BEAMS = { steam: 0, epic: 0, gog: 0, merged: 0 };

/** Punto de la ventana en las coordenadas de la escena (-1..1). */
const toStage = (x: number, y: number) => ({ x: (x / window.innerWidth) * 2 - 1, y: 1 - (y / window.innerHeight) * 2 });

/** Inicio: iniciar sesión con Steam (o entrar con un perfil local) y vincular plataformas (§6.1). */
export function Login() {
  const username = useAppStore((s) => s.username);
  useStageView("login");
  useNight();
  useEffect(() => () => stage.setBeams(NO_BEAMS), []);
  return <main className={styles.screen}>{username ? <LinkPlatforms /> : <SignIn />}</main>;
}

function SignIn() {
  const setUsername = useAppStore((s) => s.setUsername);
  const signInWithSteam = useAppStore((s) => s.signInWithSteam);
  const [waiting, setWaiting] = useState(false);
  const [localOpen, setLocalOpen] = useState(false);
  const [localName, setLocalName] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Un rayo de luz cruza la ventana bajo el logo; se enciende al esperar a Steam.
  const rayRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const y = rayRef.current?.getBoundingClientRect().top ?? 0;
      const start = toStage(-0.1 * window.innerWidth, y);
      stage.setBeamPath([start, start, start], start);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);
  useEffect(() => stage.setBeams({ ...NO_BEAMS, merged: waiting ? 1 : 0.34 }), [waiting]);

  // Si se sale de la pantalla con el navegador aún abierto, el intento se cancela.
  useEffect(() => {
    if (!waiting) return;
    return () => void cancelSteamLogin();
  }, [waiting]);

  const onSteam = async () => {
    setError(null);
    setWaiting(true);
    try {
      signInWithSteam(await steamLogin());
    } catch (err) {
      const message = errorMessage(err);
      // "cancelado": el usuario pulsó Cancelar; no es un error.
      if (message !== "cancelado") setError(message);
    } finally {
      setWaiting(false);
    }
  };

  const onCancel = () => {
    void cancelSteamLogin();
    setWaiting(false);
  };

  const onLocal = (e: FormEvent) => {
    e.preventDefault();
    const clean = localName.trim().slice(0, 40);
    if (!clean) {
      setError("Escribe un nombre para tu perfil.");
      return;
    }
    setError(null);
    setUsername(clean);
  };

  return (
    <section className={styles.signin} aria-labelledby="signin-heading">
      <h1 className={styles.brand}>
        <Logo size="lg" />
      </h1>
      <span ref={rayRef} className={styles.ray} aria-hidden="true" />
      <div className={styles.enter}>
        <h2 id="signin-heading" className={styles.tagline}>
          Steam, Epic y GOG en un solo haz de luz
        </h2>
        {waiting ? (
          <>
            <p className={styles.note} role="status">
              Abrimos Steam en tu navegador. Inicia sesión allí y vuelve a LPhoton.
            </p>
            <TextButton onClick={onCancel}>Cancelar</TextButton>
          </>
        ) : (
          <>
            <PrimaryButton big onClick={() => void onSteam()}>
              <PlatformIcon platform="steam" className={styles.steamIcon} />
              Iniciar sesión con Steam
            </PrimaryButton>
            <p className={styles.note}>
              Tu contraseña se escribe en la página oficial de Steam, nunca en LPhoton. Solo recibimos tu nombre y tu
              avatar públicos.
            </p>
          </>
        )}
        {localOpen ? (
          <form className={styles.localForm} onSubmit={onLocal} noValidate>
            <label className={styles.field}>
              <span className={styles.label}>Nombre del perfil</span>
              <input
                className={styles.input}
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                maxLength={40}
                autoComplete="nickname"
                autoFocus
              />
            </label>
            <PrimaryButton type="submit">Continuar</PrimaryButton>
          </form>
        ) : (
          !waiting && <TextButton onClick={() => setLocalOpen(true)}>Continuar sin Steam, con un perfil local</TextButton>
        )}
        {error && <Toast tone="error">{error}</Toast>}
      </div>
    </section>
  );
}

function LinkPlatforms() {
  const navigate = useNavigate();
  const username = useAppStore((s) => s.username) ?? "";
  const steamAccount = useAppStore((s) => s.steamAccount);
  const signOut = useAppStore((s) => s.signOut);
  const linked = useAppStore((s) => s.linkedPlatforms);
  const setPlatformLinked = useAppStore((s) => s.setPlatformLinked);
  const [busy, setBusy] = useState<Platform | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  // La biblioteca se lee desde la caché/escaneo local; el conteo sale de ahí.
  const { entries, status } = useLibrary();
  const syncing = useAppStore((s) => s.syncing);
  const detected = linked.length > 0 && status === "ready" ? entries.length : null;

  // Cada tienda vinculada emite un haz desde su botón; se juntan en la luz blanca de la biblioteca.
  const listRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const place = useCallback(() => {
    const rects = [...(listRef.current?.children ?? [])].map((b) => b.getBoundingClientRect());
    if (rects.length !== 3) return;
    const middle = rects[1].top + rects[1].height / 2;
    stage.setBeamPath(
      rects.map((r) => toStage(r.right, r.top + r.height / 2)),
      toStage(window.innerWidth * 0.52, middle),
    );
    if (resultRef.current) resultRef.current.style.top = `${middle}px`;
  }, []);
  useLayoutEffect(() => {
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [place, detected]);
  useEffect(() => {
    const level = (p: Platform) => (linked.includes(p) ? 1 : busy === p ? 0.3 : 0);
    stage.setBeams({
      steam: level("steam"),
      epic: level("epic"),
      gog: level("gog"),
      merged: linked.length > 0 ? 0.55 + linked.length * 0.15 : 0,
    });
  }, [linked, busy]);

  const togglePlatform = async (platform: Platform) => {
    setBusy(platform);
    setLinkError(null);
    try {
      if (linked.includes(platform)) {
        await unlinkPlatform(platform);
        setPlatformLinked(platform, false);
      } else {
        await linkPlatform(platform);
        setPlatformLinked(platform, true);
      }
    } catch (err) {
      setLinkError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className={styles.corner}>
        <Logo />
      </div>
      <section className={styles.link} aria-labelledby="link-heading" onScroll={place}>
        <div className={styles.account}>
          {steamAccount?.avatar ? (
            <img className={styles.avatar} src={steamAccount.avatar} alt="" width={44} height={44} />
          ) : (
            <span className={styles.avatar} aria-hidden="true">
              {username.trim().charAt(0).toUpperCase() || "?"}
            </span>
          )}
          <div>
            <p className={styles.welcome}>Hola, {username}</p>
            <TextButton onClick={signOut}>{steamAccount ? "Usar otra cuenta" : "Cambiar de perfil"}</TextButton>
          </div>
        </div>
        <h1 id="link-heading" className={styles.title}>
          Vincula tus tiendas
        </h1>
        <div ref={listRef} className={styles.platformList}>
          {PLATFORMS.map((p) => (
            <PlatformLinkButton
              key={p}
              platform={p}
              linked={linked.includes(p)}
              busy={busy === p}
              unavailable={!isPlatformAvailable(p)}
              disabled={busy !== null || !isPlatformAvailable(p)}
              onClick={() => togglePlatform(p)}
            />
          ))}
        </div>
        {linkError && <Toast tone="error">{linkError}</Toast>}
        {inTauri && linked.includes("steam") && (
          <details className={styles.key}>
            <summary>Ver también los juegos que no tienes instalados</summary>
            <SteamApiKeyForm />
          </details>
        )}
      </section>

      <div ref={resultRef} className={styles.result} role="status">
        {detected === null ? (
          <p className={styles.waitingHint}>Elige al menos una y tu biblioteca aparecerá aquí.</p>
        ) : syncing && detected === 0 ? (
          <p className={styles.waitingHint}>Buscando tus juegos…</p>
        ) : (
          <>
            <p className={styles.count}>{detected.toLocaleString("es-CL")}</p>
            <p className={styles.countLabel}>{detected === 1 ? "juego en tu biblioteca" : "juegos en tu biblioteca"}</p>
          </>
        )}
        {detected !== null && (
          <PrimaryButton big className={styles.go} onClick={() => navigate("/biblioteca")}>
            Entrar
          </PrimaryButton>
        )}
      </div>
    </>
  );
}
