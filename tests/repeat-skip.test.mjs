import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createRepeatSkip } from "../lib/repeat-skip.mjs";

test("clique curto salta uma vez", () => {
  const calls = [];
  const control = createRepeatSkip(() => calls.push(1));
  control.start();
  control.stop();
  assert.equal(calls.length, 1);
});

test("pressão longa repete após 500 ms e para ao soltar", () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  try {
    const calls = [];
    const control = createRepeatSkip(() => calls.push(1));
    control.start();
    mock.timers.tick(499);
    assert.equal(calls.length, 1);
    mock.timers.tick(1);
    assert.equal(calls.length, 2);
    mock.timers.tick(200);
    assert.equal(calls.length, 3);
    control.stop();
    mock.timers.tick(1000);
    assert.equal(calls.length, 3);
  } finally {
    mock.timers.reset();
  }
});

test("atingir o limite interrompe a repetição e permite um novo acionamento", () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  try {
    let attempts = 0;
    const control = createRepeatSkip(() => ++attempts < 3);
    control.start();
    control.start();
    mock.timers.tick(500);
    mock.timers.tick(200);
    mock.timers.tick(1000);
    assert.equal(attempts, 3);
    control.start();
    assert.equal(attempts, 4);
  } finally {
    mock.timers.reset();
  }
});
