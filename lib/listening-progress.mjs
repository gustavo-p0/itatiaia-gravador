/** @typedef {Pick<Storage, "getItem" | "setItem" | "removeItem"> | null} PlaybackStorage */

export function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** @param {PlaybackStorage} storage @param {string} key */
function readSeconds(storage, key) {
  try {
    const seconds = Number(storage?.getItem(key));
    return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  } catch {
    return 0;
  }
}

/** @param {PlaybackStorage} storage @param {string} id */
export const readPosition = (storage, id) => readSeconds(storage, `audio_pos_${id}`);
/** @param {PlaybackStorage} storage @param {string} id */
export const readCheckpoint = (storage, id) => readSeconds(storage, `audio_restart_${id}`);

/** @param {PlaybackStorage} storage @param {string} id @param {number} seconds */
export function savePosition(storage, id, seconds) {
  if (!storage || !Number.isFinite(seconds) || seconds < 0) throw new Error("Progresso indisponível");
  storage.setItem(`audio_pos_${id}`, String(seconds));
}

/** @param {PlaybackStorage} storage @param {string} id @param {number} seconds */
export function checkpoint(storage, id, seconds) {
  if (!storage || !Number.isFinite(seconds) || seconds <= 0) throw new Error("Ponto anterior indisponível");
  const previous = readCheckpoint(storage, id);
  if (previous > 0) return previous;
  storage.setItem(`audio_restart_${id}`, String(seconds));
  return seconds;
}

/** @param {PlaybackStorage} storage @param {string} id @param {number} seconds */
export function finishRecovery(storage, id, seconds) {
  const original = readPosition(storage, id);
  savePosition(storage, id, seconds);
  try {
    discardCheckpoint(storage, id);
  } catch (failure) {
    try { savePosition(storage, id, original); } catch { /* The separate recovery point remains available. */ }
    throw failure;
  }
}

/** @param {PlaybackStorage} storage @param {string} id */
export function discardCheckpoint(storage, id) {
  if (!storage) throw new Error("Ponto anterior indisponível");
  storage.removeItem(`audio_restart_${id}`);
}
