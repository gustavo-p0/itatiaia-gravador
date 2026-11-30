export function formatFileName(name: string): string {
  const match = name.match(/itatiaia_(\d{4}-\d{2}-\d{2})/);
  if (match) {
    const [year, month, day] = match[1].split("-");
    return `${day}/${month}/${year}`;
  }
  return name.replace(".aac", "");
}

export function formatDuration(seconds: number): string {
  if (!seconds || !isFinite(seconds) || isNaN(seconds)) return "0:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export function formatListeningPoint(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return `${Math.floor(seconds)} s`;
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h${String(minutes % 60).padStart(2, "0")}` : `${minutes} min`;
}

export function formatClock(seconds: number): string {
  const total = Math.floor(seconds);
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  return parts.map(part => String(part).padStart(2, "0")).join(":");
}

const timeWords = new Intl.NumberFormat("pt-BR");

export function describeTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = Math.floor(seconds) % 60;
  const units: [number, string, string][] = [[hours, "hora", "horas"], [minutes, "minuto", "minutos"], [rest, "segundo", "segundos"]];
  return units.filter(([value]) => value > 0).map(([value, singular, plural]) => `${timeWords.format(value)} ${value === 1 ? singular : plural}`).join(", ") || "0 segundos";
}
