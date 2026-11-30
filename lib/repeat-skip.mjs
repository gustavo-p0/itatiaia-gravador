export function createRepeatSkip(skip) {
  let timer;
  let active = false;
  function stop() {
    active = false;
    clearTimeout(timer);
  }
  function advance(delay) {
    if (!active) return;
    if (skip() === false) stop();
    if (active) timer = setTimeout(() => advance(200), delay);
  }
  return {
    start() {
      if (active) return;
      active = true;
      advance(500);
    },
    stop,
  };
}
