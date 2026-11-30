import assert from "node:assert/strict";
import { test } from "node:test";
import { groupRecordings, recordingDate } from "../lib/recordings.mjs";
import {
  checkpoint, discardCheckpoint, finishRecovery, readCheckpoint, readPosition, savePosition,
} from "../lib/listening-progress.mjs";

function storage(entries = {}) {
  const data = new Map(Object.entries(entries));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

test("gravações são agrupadas pela data da edição e ordenadas entre anos", () => {
  const old = { id: "a", name: "itatiaia_2025-12-31.mp3", createdTime: "2026-01-01T00:00:00Z" };
  const recent = { id: "b", name: "itatiaia_2026-01-02.mp3", createdTime: "" };
  const unknown = { id: "c", name: "gravação avulsa.mp3", createdTime: "" };
  assert.deepEqual(groupRecordings([old, unknown, recent]).map(({ key, files }) => [key, files.map(({ id }) => id)]),
    [["2026-01", ["b"]], ["2025-12", ["a"]], ["unknown", ["c"]]]);
  assert.deepEqual(groupRecordings([]), []);
});

test("data inválida no nome usa a data do Drive em Brasília quando disponível", () => {
  assert.equal(recordingDate({ name: "itatiaia_2025-02-30.mp3", createdTime: "2026-01-01T01:00:00Z" }), "2025-12-31");
});

test("retomada lê a chave antiga e rejeita progresso ausente ou corrompido", () => {
  const data = storage({ audio_pos_old: "4355.5", audio_pos_invalid: "12abc", audio_pos_zero: "-5" });
  assert.equal(readPosition(data, "old"), 4355.5);
  assert.equal(readPosition(data, "invalid"), 0);
  assert.equal(readPosition(data, "zero"), 0);
  assert.equal(readPosition(data, "missing"), 0);
});

test("ponto anterior sobrevive a novas escutas, recarga e troca de edição", () => {
  const data = storage();
  checkpoint(data, "a", 4355);
  savePosition(data, "a", 7);
  savePosition(data, "b", 28);
  checkpoint(data, "a", 7);
  assert.equal(readCheckpoint(data, "a"), 4355);
  assert.equal(readCheckpoint(data, "b"), 0);
  finishRecovery(data, "a", 4355);
  assert.equal(readCheckpoint(data, "a"), 0);
  assert.equal(readPosition(data, "a"), 4355);
  assert.equal(readPosition(data, "b"), 28);
});

test("falha ao persistir recuperação deixa o ponto anterior disponível", () => {
  const data = storage();
  checkpoint(data, "a", 120);
  data.setItem = () => { throw new Error("disco cheio"); };
  assert.throws(() => finishRecovery(data, "a", 120), /disco cheio/);
  assert.equal(readCheckpoint(data, "a"), 120);
});

test("descartar um ponto inválido não altera a posição atual", () => {
  const data = storage({ audio_restart_a: "121", audio_pos_a: "27" });
  discardCheckpoint(data, "a");
  assert.equal(readCheckpoint(data, "a"), 0);
  assert.equal(readPosition(data, "a"), 27);
});

test("se o ponto anterior não puder ser consumido, mantém o progresso atual", () => {
  const data = storage({ audio_restart_a: "120", audio_pos_a: "27" });
  data.removeItem = () => { throw new Error("armazenamento indisponível"); };
  assert.throws(() => finishRecovery(data, "a", 120), /armazenamento indisponível/);
  assert.equal(readCheckpoint(data, "a"), 120);
  assert.equal(readPosition(data, "a"), 27);
});
