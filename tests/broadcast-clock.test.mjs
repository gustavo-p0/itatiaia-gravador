import assert from "node:assert/strict";
import { test } from "node:test";
import { recordingForPlayer } from "../lib/recording-metadata.mjs";
import { broadcastTime } from "../lib/broadcast-clock.mjs";

const recording = { id: "a", name: "itatiaia_2026-12-30.mp3", createdTime: "2026-12-30T07:02:52Z" };
const start = Date.parse("2026-12-30T00:13:00-03:00");
const duration = 3 * 3600 + 47 * 60;

test("o primeiro segundo do MP3 pode ser 00:13 na rádio, sem deslocar a posição do arquivo", () => {
  const { broadcast, ...file } = recordingForPlayer({
    ...recording, properties: { "dn-clock": `0:${start}`, internal: "privado" },
  });
  assert.deepEqual(file, recording);
  assert.equal(broadcastTime(broadcast, 0, duration), "00:13");
  assert.equal(broadcastTime(broadcast, 3600.75, duration), "01:13");
  assert.equal(broadcastTime(broadcast, duration, duration), "04:00");
  assert.equal(broadcastTime(broadcast, 59.999, duration), "00:13");
  assert.equal(broadcastTime(broadcast, 60, duration), "00:14");
  assert.equal(broadcastTime(broadcast, 0, 60), "00:13");
});

test("a hora respeita os intervalos entre partes, inclusive ao voltar pela barra", () => {
  const { broadcast } = recordingForPlayer({
    ...recording, properties: { "dn-clock": `0:${start}|60500:${start + 175000}` },
  });
  assert.equal(broadcastTime(broadcast, 60.5, duration), "00:15");
  assert.equal(broadcastTime(broadcast, 60.499, duration), "00:14");
  assert.equal(broadcastTime(broadcast, 70.5, duration), "00:16");
});

test("usa o fuso de Brasília e muda de dia mesmo em reprodução fora do Brasil", () => {
  const timestamp = Date.parse("2026-12-30T23:59:59.750-03:00");
  const { broadcast } = recordingForPlayer({ ...recording, properties: { "dn-clock": `0:${timestamp}` } });
  assert.equal(broadcastTime(broadcast, 0, 60), "23:59");
  assert.equal(broadcastTime(broadcast, 0.25, 60), "00:00");
});

test("a edição antiga precisa coincidir com a duração registrada no workflow", () => {
  const { broadcast } = recordingForPlayer(recording);
  assert.equal(broadcast.reconstructed, true);
  assert.equal(broadcastTime(broadcast, 0, 13924.93), "00:08");
  assert.equal(broadcastTime(broadcast, 13, 13924.93), "00:09");
  assert.equal(broadcastTime(broadcast, 0, 1200), null);
  assert.equal(broadcastTime(broadcast, 0, 0), null);
});

test("o tamanho total do MP3 no Drive permite reconhecer a edição mesmo com metadados parciais no navegador", () => {
  const { broadcast } = recordingForPlayer({ ...recording, size: "167099603" });
  assert.equal(broadcastTime(broadcast, 0, 194.98), "00:08");
  assert.equal(broadcast.reconstructed, true);
  assert.equal(recordingForPlayer({ ...recording, size: "125000" }).broadcast, undefined);
});

test("não apresenta horários inventados para arquivos avulsos, valores inválidos ou sem referência", () => {
  for (const properties of [undefined, {}, { "dn-clock": "0:NaN" }, { "dn-clock": "0:0" }, { "dn-clock": `1:${start}` }]) {
    const { broadcast } = recordingForPlayer({ ...recording, name: "avulso.mp3", properties });
    assert.equal(broadcastTime(broadcast, 0, duration), null);
  }
  const { broadcast } = recordingForPlayer({ ...recording, properties: { "dn-clock": `0:${start}` } });
  for (const position of [NaN, -1, Infinity, duration + 1]) {
    assert.equal(broadcastTime(broadcast, position, duration), null);
  }
});

test("um mapa incompleto ou fora de ordem não deve selecionar outro horário", () => {
  for (const value of [`0:${start}|0:${start + 1}`, `0:${start}|1000:${start - 1}`, `0:${start}|erro`]) {
    const file = recordingForPlayer({ ...recording, properties: { "dn-clock": value } });
    assert.equal(file.broadcast, undefined);
  }
});
