import assert from "node:assert/strict";
import { test } from "node:test";
import { advertisers } from "../lib/advertising.mjs";

test("as cinco peças usam os destinos aprovados", () => {
  assert.deepEqual(advertisers.map(({ href }) => href), [
    "https://thermasmg.com.br/comprar-dayuse/",
    "https://grupobeijaflor.com/",
    "https://www.xododeminas.com.br/",
    "https://dedepecas.com.br/",
    "https://www.ramahtecnologia.com.br/pt",
  ]);
});
