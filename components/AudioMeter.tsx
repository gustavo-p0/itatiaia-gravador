"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";

type CapturableAudio = HTMLAudioElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
  webkitCaptureStream?: () => MediaStream;
};

const bands = 12;
const captureOf = (audio: CapturableAudio) => audio.captureStream ?? audio.mozCaptureStream ?? audio.webkitCaptureStream;

export interface AudioMeterHandle {
  prepare: () => void;
}

const AudioMeter = forwardRef<AudioMeterHandle, {
  audioRef: RefObject<HTMLAudioElement | null>;
  active: boolean;
}>(function AudioMeter({ audioRef, active }, ref) {
  const meter = useRef<HTMLSpanElement>(null);
  const [song, setSong] = useState("");
  const context = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);

  // The capture must start after the element is really playing: Chrome hands out a silent
  // stream when captureStream() runs before the first audio frame, so both the meter and
  // recognition wait for a timeupdate and share a single capture.
  const ensureStream = useCallback((audio: CapturableAudio) => {
    if (stream.current) return stream.current;
    const capture = captureOf(audio);
    if (!capture) return null;
    try {
      return (stream.current = capture.call(audio));
    } catch {
      return null;
    }
  }, []);

  useImperativeHandle(ref, () => ({
    prepare() {
      const audio = audioRef.current as CapturableAudio | null;
      // Without a capture stream there is nothing to analyse, and creating a context would
      // only risk the platform suspending the audio session in the background.
      if (!audio || !captureOf(audio) || typeof AudioContext === "undefined") return;
      try {
        const audioContext = context.current ??= new AudioContext();
        if (audioContext.state !== "running") void audioContext.resume().catch(() => {});
      } catch {
        // The meter is optional; playback never depends on it.
      }
    },
  }), [audioRef]);

  useEffect(() => () => {
    const audioContext = context.current;
    context.current = null;
    stream.current = null;
    if (audioContext) void audioContext.close().catch(() => {});
  }, []);

  useEffect(() => {
    const audio = audioRef.current as CapturableAudio | null;
    const display = meter.current;
    const audioContext = context.current;
    if (!active || !audio || !display || !audioContext) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const bars = Array.from(display.children) as HTMLElement[];
    const bin = (band: number) => Math.round(2 * Math.pow(300, band / bands));
    let attached = false;
    let analyser: AnalyserNode | undefined;
    let source: MediaStreamAudioSourceNode | undefined;
    let silent: GainNode | undefined;
    let data = new Uint8Array(0);
    let levels = new Array<number>(bands).fill(0);
    let frame = 0;

    function draw() {
      frame = 0;
      if (!analyser || motion.matches || document.hidden) return;
      analyser.getByteFrequencyData(data);
      for (let band = 0; band < bands; band++) {
        let peak = 0;
        for (let i = bin(band); i < bin(band + 1); i++) peak = Math.max(peak, data[i]);
        levels[band] = Math.max(peak / 255, levels[band] * 0.9);
        bars[band].style.setProperty("--level", String(1 + Math.min(4, Math.floor(levels[band] * 5))));
      }
      frame = requestAnimationFrame(draw);
    }

    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      levels.fill(0);
      for (const bar of bars) bar.style.removeProperty("--level");
    }

    function sync() {
      reset();
      if (analyser && !motion.matches && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function attach(media: MediaStream) {
      try {
        const node = audioContext!.createAnalyser();
        node.fftSize = 2048;
        node.smoothingTimeConstant = 0.55;
        data = new Uint8Array(node.frequencyBinCount);
        levels = new Array<number>(bands).fill(0);
        source = audioContext!.createMediaStreamSource(media);
        silent = audioContext!.createGain();
        silent.gain.value = 0;
        // The element keeps playing through its own output; this graph is silent and only reads levels.
        source.connect(node);
        node.connect(silent);
        silent.connect(audioContext!.destination);
        analyser = node;
      } catch {
        return;
      }
      sync();
    }

    function begin() {
      if (attached) return;
      const media = ensureStream(audio!);
      if (!media || !media.getAudioTracks().length) return;
      attached = true;
      audio!.removeEventListener("timeupdate", begin);
      attach(media);
    }

    function onVisibility() {
      if (!document.hidden && audioContext!.state === "suspended") void audioContext!.resume().catch(() => {});
      sync();
    }

    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", onVisibility);
    audio.addEventListener("timeupdate", begin);

    return () => {
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", onVisibility);
      audio.removeEventListener("timeupdate", begin);
      reset();
      source?.disconnect();
      silent?.disconnect();
    };
  }, [active, audioRef, ensureStream]);

  useEffect(() => {
    const audio = audioRef.current as CapturableAudio | null;
    if (!active || !audio) return;

    const abort = new AbortController();
    let recorder: MediaRecorder | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let listening = false;

    function stopRecorder() {
      clearTimeout(timeout);
      if (recorder?.state === "recording") recorder.stop();
    }

    function recognize(media: MediaStream) {
      if (abort.signal.aborted || recorder || !media.getAudioTracks().length) return;
      if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported("audio/webm")) return;
      try {
        const chunks: Blob[] = [];
        const recording = new MediaRecorder(media, { mimeType: "audio/webm" });
        recorder = recording;
        recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recording.onstop = async () => {
          recorder = undefined;
          if (abort.signal.aborted) return;
          try {
            if (chunks.length) {
              const body = new FormData();
              body.append("file", new Blob(chunks, { type: "audio/webm" }), "audio.webm");
              const response = await fetch("/api/recognize", { method: "POST", body, signal: abort.signal });
              const result = await response.json();
              if (result.success && result.song && !abort.signal.aborted) setSong(`${result.song.title} · ${result.song.artist}`);
            }
          } catch {
            // Recognition is optional; it should not interrupt listening.
          }
          if (!abort.signal.aborted) timeout = setTimeout(() => recognize(media), 30_000);
        };
        recording.start();
        timeout = setTimeout(() => { if (recording.state === "recording") recording.stop(); }, 10_000);
      } catch {
        recorder = undefined;
      }
    }

    function begin() {
      if (listening) return;
      const media = ensureStream(audio!);
      if (!media || !media.getAudioTracks().length) return;
      listening = true;
      audio!.removeEventListener("timeupdate", begin);
      recognize(media);
    }

    audio.addEventListener("timeupdate", begin);

    return () => {
      abort.abort();
      audio.removeEventListener("timeupdate", begin);
      stopRecorder();
    };
  }, [active, audioRef, ensureStream]);

  return (
    <div className="dn-meter-row">
      <span className="dn-inscription">Player digital</span>
      {song && <span className="dn-song" title={song}>{song}</span>}
      <span className="dn-meter" ref={meter} aria-hidden="true">
        {Array.from({ length: bands }, (_, index) => <i key={index} />)}
      </span>
    </div>
  );
});

export default AudioMeter;
