// The recorder uses libmp3lame CBR, MPEG-1 Layer III, 96 kb/s, 44.1 kHz, mono.
// Keep time zero fixed so the player can seek and persist absolute positions.
const SAMPLE_RATE = 44100;
const SAMPLES_PER_FRAME = 1152;
const BYTES_PER_SECOND = 12000;
const MAX_CHUNK_SIZE = 2 * 1024 * 1024;

function frameBytes(count) {
  // LAME starts with an unpadded frame, then distributes padding across frames.
  const bytes = SAMPLES_PER_FRAME * BYTES_PER_SECOND;
  return Math.floor(bytes / SAMPLE_RATE) + Math.ceil((count - 1) * bytes / SAMPLE_RATE);
}

/** @param {Buffer} data @param {number} total */
export function describeMp3(data, total) {
  let first = 0;
  if (data.toString('ascii', 0, 3) === 'ID3') {
    if (data.length < 10 || data.subarray(6, 10).some(byte => byte > 127)) return null;
    first = 10 + data.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0);
  }
  const offset = first + frameBytes(1);
  const info = first + 21; // MPEG header plus mono side information
  const header = (at, padding) => data[at] === 0xff && data[at + 1] === 0xfb &&
    data[at + 2] === (padding ? 0x72 : 0x70) && (data[at + 3] & 0xc0) === 0xc0;
  if (!header(first, false) || !header(offset, false) || !header(offset + frameBytes(1), true) ||
      data.toString('ascii', info, info + 4) !== 'Info' || (data.readUInt32BE(info + 4) & 3) !== 3) return null;
  const frames = data.readUInt32BE(info + 8);
  if (frames < 2 || first + data.readUInt32BE(info + 12) !== total || offset + frameBytes(frames) !== total) return null;
  return { offset, frames };
}

/** @param {{offset:number,frames:number}} profile @param {number} endMs */
export function createClip(profile, endMs) {
  const frames = Math.floor(endMs * SAMPLE_RATE / (1000 * SAMPLES_PER_FRAME));
  if (!Number.isSafeInteger(frames) || frames <= 0 || frames >= profile.frames) return null;
  // WebKit may initially report duration zero for bare audio frames. Replace
  // the original Info frame, omitting the old seek table and encoder padding.
  const header = Buffer.alloc(frameBytes(1));
  const size = header.length + frameBytes(frames);
  header.writeUInt32BE(0xfffb70c0); // MPEG-1 Layer III, 96 kb/s, 44.1 kHz, mono
  header.write("Info", 21);
  header.writeUInt32BE(3, 25); // frame count and byte count only
  header.writeUInt32BE(frames, 29);
  header.writeUInt32BE(size, 33);
  return { offset: profile.offset - header.length, size, header };
}

function getMediaRange(rangeHeader, fileSize) {
  if (!Number.isSafeInteger(fileSize) || fileSize <= 0) return null;

  if (!rangeHeader) {
    return { start: 0, end: fileSize - 1 };
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match || (!match[1] && !match[2])) return null;

  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    const length = Math.min(suffixLength, fileSize);
    return { start: fileSize - length, end: fileSize - 1 };
  }

  const start = Number(match[1]);
  if (!Number.isSafeInteger(start) || start < 0 || start >= fileSize) return null;

  const requestedEnd = match[2] ? Number(match[2]) : fileSize - 1;
  if (!Number.isSafeInteger(requestedEnd) || requestedEnd < start) return null;

  return {
    start,
    end: Math.min(requestedEnd, fileSize - 1),
  };
}

/**
 * Hide the original Info duration and translate every range, including Safari's
 * two-byte probes and suffix requests, into the same finite MP3 resource.
 * @param {string|null} range
 * @param {number} total
 * @param {string} mime
 * @param {(start: number, end: number) => Promise<Response>} read
 * @param {{offset: number, size: number, header: Buffer}} [clip]
 */
export async function serveAudio(range, total, mime, read, clip) {
  const size = clip?.size ?? total;
  const offset = clip?.offset ?? 0;
  const part = getMediaRange(range, size);
  if (!part) {
    return new Response(null, { status: 416, headers: {
      "Accept-Ranges": "bytes", "Content-Range": `bytes */${Number.isSafeInteger(size) && size > 0 ? size : '*'}`,
    } });
  }
  const start = offset + part.start;
  // The client sees the entire requested interval, including open ranges.
  // Only the upstream Drive reads are divided into 2 MiB blocks.
  const end = offset + part.end;
  const fetchChunk = async (from) => {
    const to = Math.min(end, from + MAX_CHUNK_SIZE - 1);
    const result = await read(from, to);
    const length = result.headers.get("content-length");
    if (result.status !== 206 || !result.body || result.headers.get("content-range") !== `bytes ${from}-${to}/${total}` ||
        (length !== null && Number(length) !== to - from + 1)) {
      await result.body?.cancel();
      return null;
    }
    return result.body;
  };
  const first = await fetchChunk(start);
  if (!first) return new Response(null, { status: 502 });
  const headers = new Headers({
    "Content-Type": clip ? "audio/mpeg" : mime,
    "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes",
    "Cache-Control": clip ? "private, no-store" : "public, max-age=3600",
  });
  if (range) headers.set("Content-Range", `bytes ${part.start}-${part.end}/${size}`);
  let body = end - start < MAX_CHUNK_SIZE ? first : joinChunks(first, start, end, fetchChunk);
  if (clip && part.start < clip.header.length) {
    let at = part.start;
    body = body.pipeThrough(new TransformStream({
      transform(bytes, controller) {
        if (at < clip.header.length) bytes.set(clip.header.subarray(at, at + bytes.length));
        at += bytes.length;
        controller.enqueue(bytes);
      },
    }));
  }
  return new Response(body, { status: range ? 206 : 200, headers });
}

// Wait for downstream demand before reading another block. Never buffer a
// whole recording, and release the Drive response when playback is abandoned.
function joinChunks(first, start, end, fetchChunk) {
  let reader = first.getReader();
  let next = start + MAX_CHUNK_SIZE;
  let cancelled = false;
  return new ReadableStream({
    async pull(controller) {
      while (!cancelled) {
        const { value, done } = await reader.read();
        if (cancelled) return;
        if (!done) { controller.enqueue(value); return; }
        if (next > end) { controller.close(); return; }
        const chunk = await fetchChunk(next);
        if (!chunk) throw new Error("Invalid audio range");
        if (cancelled) { await chunk.cancel(); return; }
        reader = chunk.getReader();
        next += MAX_CHUNK_SIZE;
      }
    },
    cancel() {
      cancelled = true;
      return reader.cancel();
    },
  });
}
