import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createSleepTimer, MAX_TIMER_MINUTES, SLEEP_TIMER_STORAGE_KEY } from "../lib/sleep-timer.mjs";

function setup(startTime = 100_000) {
  let now = startTime;
  let pauses = 0;
  const timer = createSleepTimer({
    now: () => now,
    onExpire: () => { pauses++; },
  });
  return {
    timer,
    advance(ms) { now += ms; },
    state() { return timer.getSnapshot(); },
    pauses() { return pauses; },
  };
}

test("contagem decrescente e pausa exatamente uma vez no prazo", () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  try {
    const { timer, advance, state, pauses } = setup();
    assert.equal(timer.start(1), true);
    assert.deepEqual(state(), { status: "running", remainingSeconds: 60 });
    advance(30_000);
    mock.timers.tick(30_000);
    assert.deepEqual(state(), { status: "running", remainingSeconds: 30 });
    advance(29_999);
    assert.equal(timer.check(), false);
    assert.equal(state().remainingSeconds, 1);
    advance(1);
    assert.equal(timer.check(), true);
    assert.deepEqual(state(), { status: "expired", remainingSeconds: 0 });
    assert.equal(timer.check(), true);
    mock.timers.tick(10_000);
    assert.equal(pauses(), 1);
    timer.dispose();
  } finally { mock.timers.reset(); }
});

test("o prazo real é recuperado após suspensão de callbacks", () => {
  const { timer, advance, state, pauses } = setup();
  try {
    timer.start(5);
    advance(330_000); // No timer callbacks during the suspension.
    assert.equal(timer.check(), true);
    assert.equal(state().status, "expired");
    assert.equal(pauses(), 1);
  } finally { timer.dispose(); }
});

test("cancelamento e substituição não deixam um prazo antigo ativo", () => {
  const { timer, advance, state, pauses } = setup();
  try {
    timer.start(5);
    advance(240_000);
    timer.start(10);
    advance(60_000);
    assert.equal(timer.check(), false);
    assert.deepEqual(state(), { status: "running", remainingSeconds: 540 });
    timer.cancel();
    advance(600_000);
    assert.equal(timer.check(), false);
    assert.equal(state().status, "inactive");
    assert.equal(pauses(), 0);
  } finally { timer.dispose(); }
});

test("retomar manualmente libera a trava sem reativar o timer", () => {
  const { timer, advance, state, pauses } = setup();
  try {
    timer.start(1);
    advance(60_000);
    assert.equal(timer.check(), true);
    timer.clearExpired();
    assert.equal(timer.check(), false);
    assert.equal(state().status, "inactive");
    assert.equal(pauses(), 1);
    timer.start(2);
    timer.clearExpired();
    assert.equal(state().status, "running");
  } finally { timer.dispose(); }
});

test("durações inválidas não alteram um timer ativo", () => {
  const { timer, state } = setup();
  try {
    timer.start(15);
    for (const invalid of [0, -1, 1.5, NaN, Infinity, MAX_TIMER_MINUTES + 1]) {
      assert.equal(timer.start(invalid), false);
      assert.deepEqual(state(), { status: "running", remainingSeconds: 900 });
    }
  } finally { timer.dispose(); }
});

test("dispose elimina callbacks pendentes sem disparar a pausa", () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  try {
    const { timer, advance, pauses } = setup();
    timer.start(1);
    timer.dispose();
    advance(90_000);
    mock.timers.tick(90_000);
    assert.equal(timer.check(), false);
    assert.equal(pauses(), 0);
  } finally { mock.timers.reset(); }
});

test("notifica somente mudanças efetivas do contador e permite cancelar a inscrição", () => {
  const { timer, advance } = setup();
  let notifications = 0;
  const unsubscribe = timer.subscribe(() => { notifications++; });
  try {
    timer.start(1);
    timer.check();
    assert.equal(notifications, 1);
    advance(1000);
    timer.check();
    assert.equal(notifications, 2);
    unsubscribe();
    advance(1000);
    timer.check();
    assert.equal(notifications, 2);
  } finally { timer.dispose(); }
});

function createStorage() {
  const data = new Map();
  return {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); },
  };
}

test("a recarga conserva o prazo absoluto do timer", () => {
  const storage = createStorage();
  const first = setup();
  const second = setup(130_000);
  try {
    first.timer.restore(storage);
    first.timer.start(2);
    assert.equal(storage.getItem(SLEEP_TIMER_STORAGE_KEY), "220000");
    first.timer.dispose();
    second.timer.restore(storage);
    assert.deepEqual(second.state(), { status: "running", remainingSeconds: 90 });
    second.advance(90_000);
    assert.equal(second.timer.check(), true);
    assert.equal(second.pauses(), 1);
    assert.equal(storage.getItem(SLEEP_TIMER_STORAGE_KEY), "220000");
  } finally { first.timer.dispose(); second.timer.dispose(); }
});

test("uma recarga depois do prazo não permite reinício automático", () => {
  const storage = createStorage();
  storage.setItem(SLEEP_TIMER_STORAGE_KEY, "90000");
  const { timer, state, pauses } = setup();
  try {
    timer.restore(storage);
    assert.equal(timer.check(), true);
    assert.equal(state().status, "expired");
    assert.equal(pauses(), 1);
    timer.clearExpired();
    assert.equal(timer.check(), false);
    assert.equal(storage.getItem(SLEEP_TIMER_STORAGE_KEY), null);
  } finally { timer.dispose(); }
});

test("cancelamento remove o prazo persistido", () => {
  const storage = createStorage();
  const { timer } = setup();
  const reopened = setup(160_000);
  try {
    timer.restore(storage);
    timer.start(1);
    timer.cancel();
    timer.dispose();
    reopened.timer.restore(storage);
    assert.equal(reopened.state().status, "inactive");
    assert.equal(reopened.pauses(), 0);
  } finally { timer.dispose(); reopened.timer.dispose(); }
});

test("corrupção ou bloqueio do armazenamento não impede a escuta", () => {
  const storage = createStorage();
  storage.setItem(SLEEP_TIMER_STORAGE_KEY, "invalid");
  const { timer, state } = setup();
  try {
    timer.restore(storage);
    assert.equal(state().status, "inactive");
    assert.equal(storage.getItem(SLEEP_TIMER_STORAGE_KEY), null);
    const blocked = {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); },
      removeItem() { throw new Error("blocked"); },
    };
    timer.restore(blocked);
    assert.equal(timer.start(1), true);
    assert.equal(state().remainingSeconds, 60);
    timer.cancel();
    assert.equal(state().status, "inactive");
  } finally { timer.dispose(); }
});

test("um timer já expirado não é rearmado por uma segunda restauração", () => {
  const storage = createStorage();
  storage.setItem(SLEEP_TIMER_STORAGE_KEY, "90000");
  const { timer, pauses } = setup();
  try {
    timer.restore(storage);
    timer.restore(storage);
    assert.equal(timer.check(), true);
    assert.equal(pauses(), 1);
  } finally { timer.dispose(); }
});

test("o fim do áudio acompanha o prazo absoluto ao buscar, pausar e trocar de gravação", () => {
  const { timer, advance } = setup();
  try {
    assert.equal(timer.mediaEndMs(120, 1200), null);
    timer.start(5);
    assert.equal(timer.mediaEndMs(120, 1200), 420000);
    advance(60500);
    assert.equal(timer.mediaEndMs(120, 1200), 359500);
    assert.equal(timer.mediaEndMs(15, 1200), 254500);
    assert.equal(timer.mediaEndMs(15, 1200, 2), 494000);
    assert.equal(timer.mediaEndMs(15, 200), null);
    assert.equal(timer.mediaEndMs(0, 1200), 239500);
    timer.cancel();
    assert.equal(timer.mediaEndMs(0, 1200), null);
  } finally { timer.dispose(); }
});

test("fim físico do trecho trava o avanço uma só vez e respeita o cancelamento", () => {
  const { timer, advance, pauses } = setup();
  const storage = createStorage();
  try {
    timer.restore(storage);
    timer.start(1);
    timer.cancel();
    timer.endOfClip();
    assert.equal(pauses(), 0);
    timer.start(1);
    advance(59980);
    timer.endOfClip();
    timer.endOfClip();
    assert.equal(timer.check(), true);
    assert.equal(pauses(), 1);
    assert.equal(storage.getItem(SLEEP_TIMER_STORAGE_KEY), "159980");
    timer.clearExpired();
    assert.equal(timer.check(), false);
  } finally { timer.dispose(); }
});
