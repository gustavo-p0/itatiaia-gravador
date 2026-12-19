// One deadline for the whole listening session, independent of the recording.
export const MAX_TIMER_MINUTES = 720;
export const SLEEP_TIMER_STORAGE_KEY = "dn_sleep_timer_deadline";

export function createSleepTimer({ onExpire, now = Date.now }) {
  let deadline = null;
  let interval;
  let timeout;
  let storage;
  let publishedDeadline = null;
  let state = { status: "inactive", remainingSeconds: 0 };
  const listeners = new Set();

  function publish(status, remainingSeconds = 0) {
    if (publishedDeadline === deadline && state.status === status && state.remainingSeconds === remainingSeconds) return;
    publishedDeadline = deadline;
    state = { status, remainingSeconds };
    for (const listener of listeners) listener();
  }

  function remember(value) {
    try {
      if (value === null) storage?.removeItem(SLEEP_TIMER_STORAGE_KEY);
      else storage?.setItem(SLEEP_TIMER_STORAGE_KEY, String(value));
    } catch { /* Timer still works if the browser blocks storage. */ }
  }

  function stopClock() {
    clearInterval(interval);
    clearTimeout(timeout);
    interval = undefined;
    timeout = undefined;
    deadline = null;
  }

  function check() {
    if (deadline === null) return state.status === "expired";
    const remainingSeconds = Math.ceil((deadline - now()) / 1000);
    if (remainingSeconds <= 0) {
      stopClock();
      // Keep the expired deadline in storage until the next explicit play or cancel.
      publish("expired");
      onExpire();
      return true;
    }
    publish("running", remainingSeconds);
    return false;
  }

  function schedule() {
    if (check()) return;
    interval = setInterval(check, 1000);
    // A second trigger at the absolute deadline, independent of interval drift.
    timeout = setTimeout(check, Math.max(0, deadline - now()));
  }

  return {
    getSnapshot() { return state; },
    getDeadline() { return deadline; },
    mediaEndMs(position, duration, rate = 1) {
      if (deadline === null || !Number.isFinite(duration) || !Number.isFinite(position) || rate <= 0) return null;
      const remaining = deadline - now();
      const end = Math.floor(position * 1000 + remaining * rate);
      // Near the natural end keep the whole recording and carry the timer over.
      return remaining > 0 && end > 0 && end < duration * 1000 ? end : null;
    },
    endOfClip() {
      if (deadline === null) return;
      // A physical frame boundary can precede the wall deadline by milliseconds.
      deadline = Math.min(deadline, now());
      remember(deadline);
      check();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    restore(sessionStorage) {
      storage = sessionStorage;
      // Never replace a live timer if storage is unavailable.
      if (deadline !== null || state.status === "expired") return;
      let saved;
      try { saved = Number(storage?.getItem(SLEEP_TIMER_STORAGE_KEY)); } catch { return; }
      if (!Number.isSafeInteger(saved) || saved <= 0 || saved - now() > MAX_TIMER_MINUTES * 60_000) {
        remember(null);
        return;
      }
      deadline = saved;
      schedule();
    },
    start(minutes) {
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_TIMER_MINUTES) return false;
      stopClock();
      deadline = now() + minutes * 60_000;
      remember(deadline);
      schedule();
      return true;
    },
    cancel() {
      stopClock();
      remember(null);
      publish("inactive");
    },
    check,
    clearExpired() {
      if (state.status === "expired") {
        remember(null);
        publish("inactive");
      }
    },
    dispose() {
      stopClock();
      // Keep session storage so a reload restores the same timer.
      storage = undefined;
      state = { status: "inactive", remainingSeconds: 0 };
    },
  };
}
