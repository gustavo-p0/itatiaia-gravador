/**
 * @param {Pick<HTMLMediaElement, "duration" | "currentTime" | "seeking" | "error" | "addEventListener" | "removeEventListener">} audio
 * @param {number} seconds
 * @param {AbortSignal} signal
 */
export function seekForRecovery(audio, seconds, signal) {
  if (signal.aborted || audio.error || !Number.isFinite(audio.duration) || seconds < 0 || seconds > audio.duration) {
    return Promise.reject(new Error("Busca indisponível"));
  }
  if (!audio.seeking && Math.abs(audio.currentTime - seconds) < 0.05) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(fail, 15_000);
    function cleanup() {
      clearTimeout(timeout);
      audio.removeEventListener("seeked", seeked);
      audio.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
    }
    function fail() {
      cleanup();
      reject(new Error("A busca não foi concluída"));
    }
    function seeked() {
      if (audio.seeking || Math.abs(audio.currentTime - seconds) >= 0.1) return;
      cleanup();
      resolve(undefined);
    }
    audio.addEventListener("seeked", seeked);
    audio.addEventListener("error", fail);
    signal.addEventListener("abort", fail);
    try {
      audio.currentTime = seconds;
    } catch {
      fail();
    }
  });
}

/** @param {HTMLMediaElement} audio @param {AbortSignal} signal */
export function waitForMetadata(audio, signal) {
  if (signal.aborted) return Promise.reject(new Error("Recuperação cancelada"));
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(fail, 15_000);
    function cleanup() {
      clearTimeout(timeout);
      audio.removeEventListener("loadedmetadata", ready);
      audio.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
    }
    function ready() { cleanup(); resolve(undefined); }
    function fail() { cleanup(); reject(new Error("Gravação indisponível")); }
    audio.addEventListener("loadedmetadata", ready);
    audio.addEventListener("error", fail);
    signal.addEventListener("abort", fail);
  });
}
