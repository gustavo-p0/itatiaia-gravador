/** @typedef {{ points: number[][], reconstructed?: boolean, expectedDuration?: number }} BroadcastClock */

const radioTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hourCycle: "h23",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/**
 * Derive the clock from the media position, including after seeks and pauses.
 * Historical timestamps only apply to the original MP3. Allow for MP3 padding
 * and small differences in how browsers report duration.
 * @param {BroadcastClock | undefined} broadcast
 * @param {number} position
 * @param {number} duration
 */
export function broadcastTime(broadcast, position, duration) {
  if (!broadcast || !Number.isFinite(duration) || duration <= 0 ||
      !Number.isFinite(position) || position < 0 || position > duration) return null;
  if (broadcast.expectedDuration != null && Math.abs(duration - broadcast.expectedDuration) > 1) return null;

  const ms = Math.floor(position * 1000);
  const point = broadcast.points.findLast(([offset]) => offset <= ms);
  if (!point) return null;
  const [offset, timestamp] = point;
  return radioTime.format(timestamp + ms - offset);
}
