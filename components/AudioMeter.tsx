"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

type CapturableAudio = HTMLAudioElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
  webkitCaptureStream?: () => MediaStream;
};

const bands = 12;

export default function AudioMeter({ audioRef, active }: {
  audioRef: RefObject<HTMLAudioElement | null>;
  active: boolean;
}) {
  const meter = useRef<HTMLSpanElement>(null);
  const [song, setSong] = useState("");

  useEffect(() => {
    const audio = audioRef.current as CapturableAudio | null;
    const display = meter.current;
    if (!active || !audio || !display) return;

    const capture = audio.captureStream ?? audio.mozCaptureStream ?? audio.webkitCaptureStream;
    let stream: MediaStream;
    try {
      if (!capture) return;
      stream = capture.call(audio);
    } catch {
      return;
    }

    const abort = new AbortController();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let context: AudioContext | undefined;
    let frame = 0;
    let recorder: MediaRecorder | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    function measure() {
      if (motion.matches || context || !stream.getAudioTracks().length) return;
      try {
        const audioContext = new AudioContext();
        context = audioContext;
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.55;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const levels = new Array<number>(bands).fill(0);
        const bars = Array.from(display!.children) as HTMLElement[];
        const bin = (band: number) => Math.round(2 * Math.pow(300, band / bands));
        const draw = () => {
          analyser.getByteFrequencyData(data);
          for (let band = 0; band < bands; band++) {
            let peak = 0;
            for (let i = bin(band); i < bin(band + 1); i++) peak = Math.max(peak, data[i]);
            levels[band] = Math.max(peak / 255, levels[band] * 0.9);
            bars[band].style.setProperty("--level", String(1 + Math.min(4, Math.floor(levels[band] * 5))));
          }
          frame = requestAnimationFrame(draw);
        };
        audioContext.resume().then(() => {
          if (context === audioContext) draw();
        }).catch(() => {});
      } catch {
        // A capture failure leaves the display at rest and never changes the audio path.
      }
    }

    function resetMeter() {
      cancelAnimationFrame(frame);
      if (context) void context.close().catch(() => {});
      context = undefined;
      for (const bar of Array.from(display!.children) as HTMLElement[]) bar.style.removeProperty("--level");
    }

    function recognize() {
      if (abort.signal.aborted || recorder || !stream.getAudioTracks().length) return;
      if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported("audio/webm")) return;
      try {
        const chunks: Blob[] = [];
        const recording = new MediaRecorder(stream, { mimeType: "audio/webm" });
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
          if (!abort.signal.aborted) timeout = setTimeout(recognize, 30_000);
        };
        recording.start();
        timeout = setTimeout(() => { if (recording.state === "recording") recording.stop(); }, 10_000);
      } catch {
        recorder = undefined;
      }
    }

    function connect() { measure(); recognize(); }
    function onMotionChange() { resetMeter(); measure(); }
    stream.addEventListener("addtrack", connect);
    motion.addEventListener("change", onMotionChange);
    connect();
    return () => {
      abort.abort();
      clearTimeout(timeout);
      if (recorder?.state === "recording") recorder.stop();
      stream.removeEventListener("addtrack", connect);
      motion.removeEventListener("change", onMotionChange);
      resetMeter();
      stream.getTracks().forEach(track => track.stop());
    };
  }, [active, audioRef]);

  return (
    <div className="dn-meter-row">
      <span className="dn-inscription">Player digital</span>
      {song && <span className="dn-song" title={song}>{song}</span>}
      <span className="dn-meter" ref={meter} aria-hidden="true">
        {Array.from({ length: bands }, (_, index) => <i key={index} />)}
      </span>
    </div>
  );
}
