import assert from "node:assert/strict";
import { test, mock } from "node:test";
import { advertisers, rotateAds } from "../lib/advertising.mjs";

test("as cinco peças usam os destinos aprovados", () => {
  assert.deepEqual(advertisers.map(({ href }) => href), [
    "https://thermasmg.com.br/comprar-dayuse/",
    "https://grupobeijaflor.com/",
    "https://www.xododeminas.com.br/",
    "https://dedepecas.com.br/",
    "https://www.ramahtecnologia.com.br/pt",
  ]);
});

test("a rotação percorre as peças a cada 15 segundos e limpa o temporizador", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    const pieces = [];
    const stop = rotateAds(() => pieces.push((pieces.length + 1) % advertisers.length));
    mock.timers.tick(14_999);
    assert.deepEqual(pieces, []);
    mock.timers.tick(1);
    for (let step = 0; step < 4; step++) mock.timers.tick(15_000);
    assert.deepEqual(pieces, [1, 2, 3, 4, 0]);
    stop();
    mock.timers.tick(15_000);
    assert.equal(pieces.length, 5);
  } finally {
    mock.timers.reset();
  }
});
