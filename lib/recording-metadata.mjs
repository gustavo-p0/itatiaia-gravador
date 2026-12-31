import history from "../data/broadcast-history.json" with { type: "json" };

// The historical workflow encoded these MP3s at a constant 96 kbit/s.
const legacyBytesPerSecond = 96_000 / 8;

/**
 * One point per accepted WAV part, measured in milliseconds. Reject the whole
 * map if a seek could land on an invalid point.
 * @param {string} value
 */
function parseClock(value) {
  const points = [];
  for (const part of value.split("|")) {
    const match = /^(\d{1,8}):(\d{13})$/.exec(part);
    if (!match) return null;
    const offset = Number(match[1]);
    const timestamp = Number(match[2]);
    const last = points.at(-1);
    if (!last ? offset !== 0 : offset <= last[0] || timestamp <= last[1]) return null;
    points.push([offset, timestamp]);
  }
  return points;
}

/**
 * Only the broadcast clock belongs in the public catalog. Other Drive
 * properties can contain unrelated information about the uploader.
 * @param {{ name?: string | null, size?: string | number | null, properties?: Record<string, string> | null }} entry
 */
export function recordingForPlayer({ properties, ...file }) {
  const clock = properties?.["dn-clock"];
  if (clock != null) {
    const points = parseClock(clock);
    return points ? { ...file, broadcast: { points } } : file;
  }

  const date = /^itatiaia_(\d{4}-\d{2}-\d{2})\.mp3$/i.exec(file.name ?? "")?.[1];
  const legacy = date && history[/** @type {keyof typeof history} */ (date)];
  if (!legacy) return file;
  // Some browsers initially report only the duration of the first HTTP chunk.
  // Prefer the full size from Drive, falling back to the audio element if absent.
  const size = Number(file.size);
  const broadcast = { points: legacy.points, reconstructed: true };
  if (file.size == null) return { ...file, broadcast: { ...broadcast, expectedDuration: legacy.duration } };
  if (!Number.isSafeInteger(size) || Math.abs(size / legacyBytesPerSecond - legacy.duration) > 1) return file;
  return { ...file, broadcast };
}
