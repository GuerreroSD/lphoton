// Instalación de juegos que están en la biblioteca pero no en el equipo.
// LPhoton no descarga nada por su cuenta: abre la instalación en el cliente de
// la tienda (Steam, Epic o GOG Galaxy). En Steam, además, sigue el progreso
// midiendo lo que ya está escrito en el disco.

import type { GameSource } from "../types";
import { inTauri, invoke } from "./tauri";

export type InstallState = "none" | "queued" | "downloading" | "installed";

export interface InstallStatus {
  state: InstallState;
  /** Lo que ya está en el disco; null si el disco no permite medirlo. */
  writtenBytes: number | null;
  totalBytes: number;
}

export async function installGame(source: GameSource): Promise<void> {
  if (inTauri) {
    await invoke("install_game", { platform: source.platform, externalId: source.externalId });
    return;
  }
  demoStarted.set(source.externalId, Date.now());
}

// Modo demo: una descarga simulada de 8 GB que dura ~12 s.
const demoStarted = new Map<string, number>();
const DEMO_TOTAL = 8 * 1024 ** 3;

export async function getInstallStatus(appid: string): Promise<InstallStatus> {
  if (inTauri) return invoke<InstallStatus>("install_status", { appid: Number(appid) });
  const started = demoStarted.get(appid);
  if (!started) return { state: "none", writtenBytes: null, totalBytes: 0 };
  const elapsed = Date.now() - started;
  if (elapsed < 2000) return { state: "queued", writtenBytes: null, totalBytes: 0 };
  const done = Math.min(1, (elapsed - 2000) / 10000);
  return { state: "downloading", writtenBytes: Math.round(done * DEMO_TOTAL), totalBytes: DEMO_TOTAL };
}

/**
 * Une dos lecturas seguidas sin que el avance retroceda: al terminar, Steam saca
 * los archivos de la carpeta que se mide y la cuenta bajaría justo al final.
 */
export function followProgress(before: InstallStatus | null, now: InstallStatus | null): InstallStatus | null {
  if (now?.state !== "downloading" || before?.state !== "downloading" || before.totalBytes !== now.totalBytes) return now;
  if (before.writtenBytes === null || before.writtenBytes <= (now.writtenBytes ?? 0)) return now;
  return { ...now, writtenBytes: before.writtenBytes };
}

/** Con espacio duro: el número y su unidad no se separan al cambiar de línea. */
export function formatBytes(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toLocaleString("es-CL", { maximumFractionDigits: 1 })}\u00a0GB`;
  return `${Math.round(bytes / 1024 ** 2).toLocaleString("es-CL")}\u00a0MB`;
}
