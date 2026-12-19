import { NextResponse } from "next/server";
import { google } from "googleapis";
import { createClip, describeMp3, serveAudio } from "@/lib/timed-stream.mjs";

function createServiceAccountAuth() {
  const credsStr = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!credsStr) return null;

  try {
    const creds = JSON.parse(credsStr);
    if (!creds.client_email || !creds.private_key) return null;

    return new google.auth.GoogleAuth({
      credentials: creds,
      scopes: ['https://www.googleapis.com/auth/drive.readonly'],
    });
  } catch {
    return null;
  }
}

// Only cache validated offsets, never audio or per-listener timer state.
const profiles = new Map<string, NonNullable<ReturnType<typeof describeMp3>>>();
let cachedAuth: ReturnType<typeof createServiceAccountAuth> | undefined;

function getServiceAccountAuth() {
  if (cachedAuth === undefined) cachedAuth = createServiceAccountAuth();
  return cachedAuth;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const end = new URL(request.url).searchParams.get("endMs");
    if (end !== null && (!/^\d{1,9}$/.test(end) || Number(end) < 1)) return new Response(null, { status: 400 });
    const auth = getServiceAccountAuth();
    if (!auth) {
      return NextResponse.json({ error: 'Credentials not configured' }, { status: 500 });
    }

    const authClient = await auth.getClient();
    const accessToken = (await authClient.getAccessToken())?.token;
    if (!accessToken) {
      return NextResponse.json({ error: 'No access token' }, { status: 401 });
    }

    const drive = google.drive({ version: 'v3', auth });
    const metaResponse = await drive.files.get({
      fileId: id,
      fields: 'mimeType,size,version',
    });

    const mimeType = metaResponse.data.mimeType || 'audio/mpeg';
    const fileSize = Number(metaResponse.data.size);
    const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`;
    const read = (start: number, last: number) => fetch(driveUrl, {
      headers: { Authorization: `Bearer ${accessToken}`, Range: `bytes=${start}-${last}` },
      signal: request.signal,
      cache: "no-store",
    });

    let clip;
    if (end !== null) {
      if (!Number.isSafeInteger(fileSize) || fileSize < 2048) return new Response(null, { status: 415 });
      const key = JSON.stringify([id, metaResponse.data.version, fileSize]);
      let profile = profiles.get(key);
      if (!profile) {
        const head = await read(0, 2047);
        if (head.status !== 206 || head.headers.get("content-range") !== `bytes 0-2047/${fileSize}`) {
          await head.body?.cancel();
          return new Response(null, { status: 502 });
        }
        const detected = describeMp3(Buffer.from(await head.arrayBuffer()), fileSize);
        if (!detected) return new Response(null, { status: 415 });
        profile = detected;
        if (profiles.size >= 64) profiles.delete(profiles.keys().next().value!);
        profiles.set(key, profile);
      }
      clip = createClip(profile, Number(end));
      if (!clip) return new Response(null, { status: 416 });
    }
    return await serveAudio(request.headers.get("range"), fileSize, mimeType, read, clip);
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return new NextResponse(null, { status: 499 });
    }
    console.error('Error getting file:', error);
    return NextResponse.json({ error: error.message || 'Failed to get file' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';