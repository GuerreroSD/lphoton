// Fechas en palabras. En LPhoton la distancia a un juego es el tiempo desde la
// última vez que se abrió, y se mide en luz: "9 días luz", "8 años luz".

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-CL")} ${n === 1 ? one : many}`;

/** Días de calendario entre dos momentos (hoy = 0, ayer = 1). */
function calendarDays(ms: number, now: number): number {
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((midnight(now) - midnight(ms)) / DAY));
}

/** "hoy", "ayer", "hace 9 días", "hace 4 meses", "hace 8 años". */
export function ago(ms: number, now = Date.now()): string {
  const days = calendarDays(ms, now);
  if (days === 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 45) return `hace ${plural(days, "día", "días")}`;
  if (days < 700) return `hace ${plural(Math.round(days / 30.4), "mes", "meses")}`;
  return `hace ${plural(Math.round(days / 365.25), "año", "años")}`;
}

/** Distancia en luz hasta la última sesión. */
export function lightDistance(ms: number, now = Date.now()): string {
  const elapsed = Math.max(0, now - ms);
  if (elapsed < DAY) return plural(Math.max(1, Math.round(elapsed / HOUR)), "hora luz", "horas luz");
  const days = elapsed / DAY;
  if (days < 45) return plural(Math.round(days), "día luz", "días luz");
  if (days < 700) return plural(Math.round(days / 30.4), "mes luz", "meses luz");
  return plural(Math.round(days / 365.25), "año luz", "años luz");
}

/** Rótulo del tramo del río al que pertenece una fecha (0 = nunca se jugó). */
export function era(ms: number, now = Date.now()): string {
  if (ms <= 0) return "Sin estrenar";
  const days = calendarDays(ms, now);
  if (days <= 7) return "Esta semana";
  if (days <= 30) return "Este mes";
  return String(new Date(ms).getFullYear());
}

/** Tramos de una lista ordenada por fecha: rótulo y posición del primero de cada uno. */
export function groupByEra(dates: number[]): { label: string; start: number }[] {
  const groups: { label: string; start: number }[] = [];
  dates.forEach((ms, start) => {
    const label = era(ms);
    if (groups[groups.length - 1]?.label !== label) groups.push({ label, start });
  });
  return groups;
}

export function longDate(ms: number): string {
  return new Date(ms).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });
}
