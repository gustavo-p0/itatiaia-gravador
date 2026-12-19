import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createSleepTimer, MAX_TIMER_MINUTES } from "../lib/sleep-timer.mjs";

function setup() {
  let now = 100_000;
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
  mock.timers.enable({ apis: ["setInterval"] });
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
  mock.timers.enable({ apis: ["setInterval"] });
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
