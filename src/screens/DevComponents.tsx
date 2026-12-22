import { useState } from "react";
import {
  InstallButton, LightModeButton, NavButton, PlatformLinkButton, PlayButton, SkipButton, TextButton, type PreviewState,
} from "../components/Button";
import { Segmented, Switch } from "../components/Choice";
import { Logo } from "../components/Logo";
import { PlatformBadge } from "../components/PlatformBadge";
import { ProgressBar } from "../components/ProgressBar";
import { Toast } from "../components/Toast";
import styles from "./DevComponents.module.css";

type Row = { name: string; preview?: PreviewState; disabled?: boolean };
const ROWS: Row[] = [
  { name: "Normal" },
  { name: "Bajo el cursor", preview: "hover" },
  { name: "Deshabilitado", disabled: true },
];

/** Muestra de los componentes base y sus estados. */
export function DevComponents() {
  const [option, setOption] = useState<"a" | "b" | "c">("a");
  const [on, setOn] = useState(true);
  return (
    <main className={styles.page}>
      <Logo size="display" />
      {ROWS.map(({ name, preview, disabled }) => (
        <section key={name} className={styles.row} aria-label={name}>
          <h2 className={styles.name}>{name}</h2>
          <PlayButton big previewState={preview} disabled={disabled} />
          <PlayButton previewState={preview} disabled={disabled} />
          <InstallButton previewState={preview} disabled={disabled} />
          <SkipButton previewState={preview} disabled={disabled} />
          <LightModeButton previewState={preview} disabled={disabled} />
          <NavButton previewState={preview} selected={name === "Normal"}>
            Biblioteca
          </NavButton>
          <TextButton disabled={disabled}>Ver ficha</TextButton>
        </section>
      ))}
      <section className={styles.row} aria-label="Plataformas">
        <PlatformLinkButton platform="steam" linked />
        <PlatformLinkButton platform="epic" linked={false} />
        <PlatformLinkButton platform="gog" linked={false} busy />
        <PlatformBadge platform="steam" size="md" />
        <PlatformBadge platform="epic" size="md" />
        <PlatformBadge platform="gog" size="md" />
      </section>
      <section className={styles.row} aria-label="Controles">
        <Segmented
          label="Opciones"
          value={option}
          options={[
            { value: "a", label: "Preguntar" },
            { value: "b", label: "Siempre" },
            { value: "c", label: "Nunca" },
          ]}
          onChange={setOption}
        />
        <div className={styles.wide}>
          <Switch label="Interruptor" description="Con su descripción." checked={on} onChange={setOn} />
        </div>
        <div className={styles.wide}>
          <ProgressBar value={0.6} label="Progreso" />
        </div>
      </section>
      <Toast tone="success">Listo: tu cuenta tiene 14 juegos.</Toast>
      <Toast tone="error">No pudimos leer la biblioteca.</Toast>
      <Toast tone="info">Hay una versión nueva.</Toast>
    </main>
  );
}
