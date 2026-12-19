import assert from "node:assert/strict";
import { test } from "node:test";
import { seekForRecovery, waitForMetadata } from "../lib/recovery-seek.mjs";

function media() {
  return Object.assign(new EventTarget(), { duration: 5000, currentTime: 7, seeking: false, error: null });
}

test("restaurar espera a confirmação da busca", async () => {
  const audio = media();
  let restored = false;
  const pending = seekForRecovery(audio, 4355, new AbortController().signal).then(() => { restored = true; });
  await Promise.resolve();
  assert.equal(restored, false);
  audio.dispatchEvent(new Event("seeked"));
  await pending;
  assert.equal(audio.currentTime, 4355);
});

test("falha de mídia ou troca de gravação cancela a recuperação", async () => {
  const audio = media();
  const signal = new AbortController();
  const failed = seekForRecovery(audio, 4355, signal.signal);
  audio.dispatchEvent(new Event("error"));
  await assert.rejects(failed);
  const switched = seekForRecovery(audio, 1200, signal.signal);
  signal.abort();
  await assert.rejects(switched);
});

test("ignora eventos de outra busca até atingir o ponto anterior", async () => {
  const audio = media();
  let settled = false;
  const pending = seekForRecovery(audio, 1200, new AbortController().signal);
  void pending.then(() => { settled = true; }, () => { settled = true; });

  audio.currentTime = 7;
  audio.dispatchEvent(new Event("seeked"));
  audio.seeking = true;
  audio.currentTime = 1200;
  audio.dispatchEvent(new Event("seeked"));
  await Promise.resolve();
  assert.equal(settled, false);

  audio.seeking = false;
  audio.dispatchEvent(new Event("seeked"));
  await pending;
});

test("a recuperação aguarda a gravação completa e pode ser interrompida", async () => {
  const audio = media();
  for (const outcome of ["loadedmetadata", "error", "abort"]) {
    const request = new AbortController();
    const pending = waitForMetadata(audio, request.signal);
    if (outcome === "abort") request.abort();
    else audio.dispatchEvent(new Event(outcome));
    if (outcome === "loadedmetadata") await pending;
    else await assert.rejects(pending);
  }
});
