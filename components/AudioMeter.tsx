"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";

type CapturableAudio = HTMLAudioElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
  webkitCaptureStream?: () => MediaStream;
};

const bands = 12;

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
  const connected = useRef(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  useImperativeHandle(ref, () => ({
    prepare() {
      const audio = audioRef.current;
      if (!audio || typeof AudioContext === "undefined") return;
      try {
        const audioContext = context.current ??= new AudioContext();
        // Resume within the playback gesture before routing the audible output through Web Audio.
        void audioContext.resume().then(() => {
          if (context.current !== audioContext || connected.current || audioContext.state !== "running") return;
          const next = audioContext.createAnalyser();
          next.fftSize = 2048;
          next.smoothingTimeConstant = 0.55;
          next.connect(audioContext.destination);
          audioContext.createMediaElementSource(audio).connect(next);
          connected.current = true;
          setAnalyser(next);
        }).catch(() => {});
      } catch {
        // Browsers without Web Audio can still play the recording normally.
      }
    },
  }), [audioRef]);

  useEffect(() => () => {
    const audioContext = context.current;
    context.current = null;
    connected.current = false;
    if (audioContext) void audioContext.close().catch(() => {});
  }, []);

  useEffect(() => {
    const display = meter.current;
    if (!active || !analyser || !display) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const data = new Uint8Array(analyser.frequencyBinCount);
    const levels = new Array<number>(bands).fill(0);
    const bars = Array.from(display.children) as HTMLElement[];
    const bin = (band: number) => Math.round(2 * Math.pow(300, band / bands));
    let frame = 0;

    function draw() {
      analyser!.getByteFrequencyData(data);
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
      levels.fill(0);
      for (const bar of bars) bar.style.removeProperty("--level");
    }

    function syncMotion() {
      reset();
      if (!motion.matches) frame = requestAnimationFrame(draw);
    }

    motion.addEventListener("change", syncMotion);
    syncMotion();
    return () => {
      motion.removeEventListener("change", syncMotion);
      reset();
    };
  }, [active, analyser]);

  useEffect(() => {
    const audio = audioRef.current as CapturableAudio | null;
    if (!active || !audio) return;

    const capture = audio.captureStream ?? audio.mozCaptureStream ?? audio.webkitCaptureStream;
    let stream: MediaStream;
    try {
      if (!capture) return;
      stream = capture.call(audio);
    } catch {
      return;
    }

    const abort = new AbortController();
    let recorder: MediaRecorder | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;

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

    stream.addEventListener("addtrack", recognize);
    recognize();
    return () => {
      abort.abort();
      clearTimeout(timeout);
      if (recorder?.state === "recording") recorder.stop();
      stream.removeEventListener("addtrack", recognize);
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
});

export default AudioMeter;
