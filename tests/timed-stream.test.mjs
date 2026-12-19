import { test } from "node:test";
import assert from "node:assert/strict";
import { describeMp3, createClip, serveAudio } from "../lib/timed-stream.mjs";

// FFmpeg's mono Info frame and the first two audio frames, with a small ID3 tag.
function header() {
  const bytes = Buffer.alloc(2048);
  bytes.write("ID3"); bytes[3] = 4; bytes[9] = 35;
  bytes.writeUInt32BE(0xfffb70c0, 45);
  bytes.write("Info", 66);
  bytes.writeUInt32BE(15, 70);
  bytes.writeUInt32BE(461, 74);
  bytes.writeUInt32BE(144822, 78);
  bytes.writeUInt32BE(0xfffb70c4, 358);
  bytes.writeUInt32BE(0xfffb72c4, 671);
  return bytes;
}

const total = 144867;
const profile = describeMp3(header(), total);

test("corte do MP3 não inclui a duração original nem um quadro incompleto", () => {
  assert.deepEqual(profile, { offset: 358, frames: 461 });
  // 76 complete audio frames for 2 s, with LAME padding.
  const clip = createClip(profile, 2000);
  assert.equal(clip.size, 23824 + 313);
  assert.equal(clip.header.readUInt32BE(29), 76);
  assert.equal(clip.header.readUInt32BE(33), clip.size);
  assert.equal(createClip(profile, 10), null);
  assert.equal(createClip(profile, 15000), null);
});

test("recusa VBR, ID3 inválido, outros perfis e tamanhos divergentes", () => {
  for (const i of [0, 7, 46, 47, 48, 66, 77, 81, 358, 673]) {
    const invalid = header();
    invalid[i] ^= 0xff;
    assert.equal(describeMp3(invalid, total), null, 'byte ' + i);
  }
  assert.equal(describeMp3(header().slice(0, 300), total), null);
  assert.equal(describeMp3(header(), total + 1), null);
});

function remote(start, end) {
  return Promise.resolve(new Response(new Uint8Array(end - start + 1), {
    status: 206, headers: { 'Content-Range': `bytes ${start}-${end}/${total}` },
  }));
}

test("o navegador só enxerga o MP3 virtual, inclusive em buscas abertas e de sufixo", async () => {
  for (const [range, a, b] of [['bytes=0-', 0, 24136], ['bytes=0-1', 0, 1], ['bytes=100-999999', 100, 24136],
    ['bytes=-8', 24129, 24136], ['bytes=24136-', 24136, 24136]]) {
    const response = await serveAudio(range, total, "audio/mpeg", async (start, end) => {
      assert.deepEqual([start, end], [45 + a, 45 + b]);
      return remote(start, end);
    }, createClip(profile, 2000));
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), `bytes ${a}-${b}/24137`);
    assert.equal(response.headers.get("content-length"), String(b - a + 1));
    assert.equal((await response.arrayBuffer()).byteLength, b - a + 1);
  }
});

test("fim virtual, ranges inválidos e respostas fora da faixa não vazam áudio", async () => {
  for (const range of ['bytes=24137-', 'bytes=4-3', 'bytes=-', 'bytes=0-1,2-3']) {
    const res = await serveAudio(range, total, "audio/mpeg", () => assert.fail(), createClip(profile, 2000));
    assert.equal(res.status, 416);
    assert.equal(res.headers.get("content-range"), "bytes */24137");
  }
  for (const read of [() => remote(0, 1000), () => new Response("unexpected")]) {
    assert.equal((await serveAudio('bytes=0-1', total, "audio/mpeg", read, createClip(profile, 2000))).status, 502);
  }
});

test("sem timer, preserva o arquivo original e o limite de 2 MiB por transferência", async () => {
  const res = await serveAudio('bytes=0-2097151', 8000000, "audio/aac", (start, end) => {
    assert.deepEqual([start, end], [0, 2097151]);
    return new Response(new Uint8Array(end + 1), { status: 206, headers: { 'Content-Range': 'bytes 0-2097151/8000000' } });
  });
  assert.equal(res.headers.get('content-range'), 'bytes 0-2097151/8000000');
  assert.equal(res.headers.get('content-type'), 'audio/aac');
});

test("sem Range, anuncia a duração inteira e transmite o trecho em blocos de até 2 MiB", async () => {
  const calls = [];
  const size = 2097160;
  const totalSize = 3000000;
  const res = await serveAudio(null, totalSize, "audio/mpeg", async (a, b) => {
    calls.push([a, b]);
    return new Response(new Uint8Array(b - a + 1), {
      status: 206, headers: { "Content-Range": `bytes ${a}-${b}/${totalSize}` },
    });
  }, { offset: 358, size, header: Buffer.alloc(0) });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-length"), String(size));
  assert.equal(res.headers.has("content-range"), false);
  assert.equal((await res.arrayBuffer()).byteLength, size);
  assert.deepEqual(calls, [[358, 2097509], [2097510, 2097517]]);
});

test("a duração do cabeçalho é idêntica em sondagens parciais e no recurso completo", async () => {
  const clip = createClip(profile, 2000);
  for (const [a, b] of [[0,1], [20,35], [312,320], [315,324]]) {
    const res = await serveAudio(`bytes=${a}-${b}`, total, "audio/mpeg", remote, clip);
    const expected = Buffer.concat([clip.header, Buffer.alloc(12)]);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), expected.subarray(a, b + 1));
  }
});

test("uma busca aberta pode alcançar o fim após múltiplos blocos e parar no cancelamento", async () => {
  const calls = [];
  const res = await serveAudio('bytes=100-', 9000000, 'audio/mpeg', async (a, b) => {
    calls.push([a, b]);
    return new Response(new Uint8Array(b - a + 1), {
      status: 206, headers: { 'Content-Range': `bytes ${a}-${b}/9000000` },
    });
  });
  assert.equal(res.headers.get('content-range'), 'bytes 100-8999999/9000000');
  assert.equal(res.headers.get('content-length'), '8999900');
  await res.body.cancel();
  assert.deepEqual(calls, [[100, 2097251]]);
});
