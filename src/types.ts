// Modelos compartidos entre la UI y los wrappers de src/lib/.
// Deben coincidir con los structs serializados por el backend Rust (fases 2+).

export type Platform = "steam" | "epic" | "gog";

export const PLATFORM_NAMES: Record<Platform, string> = {
  steam: "Steam",
  epic: "Epic Games",
  gog: "GOG",
};

/** Un juego en una tienda concreta. Un mismo `Game` puede tener varias. */
export interface GameSource {
  platform: Platform;
  /** AppID de Steam, AppName de Epic o productId de GOG. */
  externalId: string;
  installed: boolean;
  playtimeMinutes: number;
  /** ISO 8601, o null si nunca se jugó. */
  lastPlayed: string | null;
}

export interface Game {
  id: string;
  title: string;
  sources: GameSource[];
  /** Detalles: vienen en los datos simulados; con datos reales se piden aparte (getGameDetails). */
  genre?: string;
  developer?: string;
  protagonist?: string;
  releaseYear?: number;
  description?: string;
  /** Portada vertical 2:3 (600×900). */
  coverUrl: string;
  /** Portada en alta (600×900) para el juego enfocado, si la tienda la tiene. */
  coverHdUrl?: string;
  /** Banner horizontal: ilumina la escena y es el fondo de la ficha. */
  heroUrl: string;
  /** Logo del juego con fondo transparente, si la tienda lo tiene. */
  logoUrl?: string;
}

export interface GameDetails {
  description?: string;
  genre?: string;
  developer?: string;
  protagonist?: string;
  releaseYear?: number;
}

export interface SyncResult {
  games: Game[];
  /** Aviso no bloqueante (p. ej. falló la Web API y se muestran solo los instalados). */
  warning: string | null;
}

export interface SteamStatus {
  /** Steam está instalado en este equipo. */
  detected: boolean;
  steamId: string | null;
  hasApiKey: boolean;
}

export interface AppMetrics {
  cpuPercent: number;
  ramMb: number;
}

export interface ClientLoad {
  platform: Platform;
  /** El cliente nativo está abierto. */
  running: boolean;
  /** true si el cliente nativo consume muchos recursos en segundo plano. */
  high: boolean;
  ramMb: number;
}

export type LaunchStep = "client-started" | "license-validated" | "game-detected" | "light-mode-applied";

export interface LaunchProgress {
  step: LaunchStep;
  /** 0..1 */
  progress: number;
  /** Texto opcional del backend (p. ej. "Se liberaron 450 MB de RAM…"). */
  detail?: string | null;
}

export type LightModePreference = "ask" | "always" | "never";
export type Theme = "dark" | "light";
/** Formación de la biblioteca: río ordenado por última sesión, o muro con todo a la vista. */
export type LibraryView = "time" | "wall";
export type LibrarySort = "recent" | "title" | "hours";

/** Comunidad (RF4): solución técnica o mod de rendimiento guardado por el usuario. */
export type FixKind = "fix" | "mod";

export const FIX_KIND_LABELS: Record<FixKind, string> = {
  fix: "Solución técnica",
  mod: "Mod de rendimiento",
};

export interface CommunityFix {
  id: number;
  gameId: string;
  kind: FixKind;
  title: string;
  description: string;
  url: string | null;
  votes: number;
  /** Segundos Unix. */
  createdAt: number;
}

export interface NewFix {
  gameId: string;
  kind: FixKind;
  title: string;
  description: string;
  url: string | null;
}
