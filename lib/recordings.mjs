/** @typedef {{ id: string, name: string, createdTime: string, size?: string | number | null, broadcast?: import("./broadcast-clock.mjs").BroadcastClock }} Recording */

const driveDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});
const editionDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC", weekday: "long", day: "numeric", month: "long",
});
const monthDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "numeric", month: "short" });

/** @param {{ name: string, createdTime: string }} file */
export function recordingDate(file) {
  const namedDate = /itatiaia_(\d{4}-\d{2}-\d{2})(?=\D|$)/i.exec(file.name)?.[1];
  if (namedDate) {
    const parsed = new Date(namedDate);
    if (!isNaN(+parsed) && parsed.toISOString().startsWith(namedDate)) return namedDate;
  }
  const created = new Date(file.createdTime);
  if (isNaN(+created)) return "";
  const date = Object.fromEntries(driveDate.formatToParts(created).map(part => [part.type, part.value]));
  return `${date.year}-${date.month}-${date.day}`;
}

/** @param {string} text */
function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** @param {Recording} file @param {boolean} [compact] */
export function recordingLabel(file, compact = false) {
  const date = recordingDate(file);
  return date ? capitalize((compact ? shortDate : editionDate).format(new Date(date))) : file.name;
}

/** @param {Recording[]} files */
export function groupRecordings(files) {
  const dates = files.map(file => ({ file, date: recordingDate(file) }));
  dates.sort((a, b) => b.date.localeCompare(a.date));
  /** @type {Map<string, Recording[]>} */
  const groups = new Map();
  for (const { file, date } of dates) {
    const key = date.slice(0, 7) || "unknown";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)?.push(file);
  }
  return Array.from(groups, ([key, files]) => ({
    key, files, label: key === "unknown" ? "Sem data" : capitalize(monthDate.format(new Date(`${key}-01`))),
  }));
}
