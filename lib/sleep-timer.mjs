// One deadline for the whole listening session, independent of the recording.
export const MAX_TIMER_MINUTES = 720;

export function createSleepTimer({ onExpire, now = Date.now }) {
  let deadline = null;
  let interval;
  let state = { status: "inactive", remainingSeconds: 0 };
  const listeners = new Set();

  function publish(status, remainingSeconds = 0) {
    if (state.status === status && state.remainingSeconds === remainingSeconds) return;
    state = { status, remainingSeconds };
    for (const listener of listeners) listener();
  }

  function stopClock() {
    clearInterval(interval);
    interval = undefined;
    deadline = null;
  }

  function check() {
    if (deadline === null) return state.status === "expired";
    const remainingSeconds = Math.ceil((deadline - now()) / 1000);
    if (remainingSeconds <= 0) {
      stopClock();
      publish("expired");
      onExpire();
      return true;
    }
    publish("running", remainingSeconds);
    return false;
  }

  return {
    getSnapshot() { return state; },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    start(minutes) {
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_TIMER_MINUTES) return false;
      stopClock();
      deadline = now() + minutes * 60_000;
      check();
      interval = setInterval(check, 1000);
      return true;
    },
    cancel() {
      stopClock();
      publish("inactive");
    },
    check,
    clearExpired() {
      if (state.status === "expired") publish("inactive");
    },
    dispose() {
      stopClock();
      state = { status: "inactive", remainingSeconds: 0 };
    },
  };
}
