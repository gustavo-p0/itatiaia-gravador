"use client";

import { forwardRef, useCallback, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, useSyncExternalStore } from "react";
import AudioMeter, { type AudioMeterHandle } from "@/components/AudioMeter";
import SkipButton from "@/components/SkipButton";
import RadioIcon from "@/components/RadioIcon";
import SleepTimerDialog, { timerNotice } from "@/components/SleepTimerDialog";
import type { SleepTimer } from "@/lib/sleep-timer.mjs";
import { browserStorage, checkpoint, discardCheckpoint, finishRecovery, readCheckpoint, readPosition, savePosition } from "@/lib/listening-progress.mjs";
import { recordingDate, recordingLabel, type Recording } from "@/lib/recordings.mjs";
import { seekForRecovery, waitForMetadata } from "@/lib/recovery-seek.mjs";
import { describeTime, formatClock, formatListeningPoint } from "@/lib/utils";

// Experimental API supported by some browsers (including recent WebKit versions).
type PlaybackAudioSession = EventTarget & { type: string; state?: string };
function getAudioSession() {
  return (navigator as Navigator & { audioSession?: PlaybackAudioSession }).audioSession;
}
function declarePlaybackSession() {
  try {
    const session = getAudioSession();
    if (session && session.type !== "playback") session.type = "playback";
  } catch { /* Media playback must not depend on optional platform APIs. */ }
}

interface AudioPlayerProps {
  file: Recording;
  missing: boolean;
  compact: boolean;
  onReturnToRadio: () => void;
  onStatus: (status: string) => void;
  onProgress: (id: string, position: number, finished?: boolean) => void;
  onEnded: () => void;
  sleepTimer: SleepTimer;
}

export interface AudioPlayerHandle {
  playSelected: (manual?: boolean) => void;
  pauseAndSave: () => void;
}

const AudioPlayer = forwardRef<AudioPlayerHandle, AudioPlayerProps>(function AudioPlayer({
  file, missing, compact, onReturnToRadio, onStatus, onProgress, onEnded, sleepTimer,
}, ref) {
  const { id } = file;
  const timerState = useSyncExternalStore(sleepTimer.subscribe, sleepTimer.getSnapshot, sleepTimer.getSnapshot);
  const src = missing ? undefined : `/api/files/${encodeURIComponent(id)}/`;
  const audioRef = useRef<HTMLAudioElement>(null);
  const meterRef = useRef<AudioMeterHandle>(null);
  const transportRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const compactRef = useRef<HTMLDivElement>(null);
  const timerDialog = useRef<HTMLDialogElement>(null);
  const restoring = useRef<AbortController | null>(null);
  const prepared = useRef(false);
  const autoPlayPending = useRef(true);
  const fullDuration = useRef(0);
  const streamEnd = useRef<number | null>(null);
  const pendingPosition = useRef<number | null>(null);
  const wantsPlayback = useRef(false);
  const [timerOnly, setTimerOnly] = useState(false);
  const playRequest = useRef(0);
  const lastSaved = useRef<number | null>(null);
  const [position, setPosition] = useState(() => readPosition(browserStorage(), id));
  const dragging = useRef(false);
  const [preview, setPreview] = useState<number | null>(null);
  const displayPosition = preview ?? position;
  const [previous, setPrevious] = useState(() => readCheckpoint(browserStorage(), id));
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [transportAbove, setTransportAbove] = useState(false);
  const [message, setMessage] = useState("");
  const [recoveryError, setRecoveryError] = useState("");
  const compactVisible = !missing && (compact || transportAbove);

  const description = missing ? "Esta gravação não está disponível." : error ? "Falha ao carregar. Tente de novo."
    : loading ? "Carregando gravação…" : playing ? "Reprodução em andamento"
    : timerState.status === "expired" ? "Tempo encerrado. Reprodução pausada."
    : position > 0 ? "Progresso salvo neste dispositivo" : "Toque em Ouvir para começar.";
  const action = playing ? "Pausar" : position > 0 ? "Continuar" : "Ouvir";
  const status = missing ? "Indisponível" : error ? "Erro ao carregar" : loading ? "Carregando"
    : playing ? "Reproduzindo" : position > 0 ? `Pausada · Continuar de ${formatListeningPoint(position)}` : "Pronta para ouvir";
  const disabled = missing || error || loading || recovering || !duration;
  const canPause = playing && !missing && !error && !recovering;
  const errorAction = error && !missing;
  const stateIcon = missing || error ? "circle-alert" : loading ? "loader-circle" : playing ? "audio-lines" : position ? "pause" : "play";
  const stateLabel = missing ? "Indisponível" : error ? "Erro" : loading ? "Carregando" : playing ? "Reproduzindo" : position ? "Pausada" : "Pronta";
  const invalidCheckpoint = duration > 0 && previous >= duration;
  const canUndo = previous > 0 && !invalidCheckpoint && !disabled;
  const dateLabel = recordingLabel(file);

  useEffect(() => { onStatus(status); }, [onStatus, status]);

  const persist = useCallback((audio: HTMLAudioElement, force = false) => {
    if (!prepared.current || restoring.current || audio.error || audio.ended || !Number.isFinite(audio.currentTime)) return;
    const seconds = Math.floor(audio.currentTime);
    if (!force && seconds === lastSaved.current) return;
    try {
      const storage = browserStorage();
      savePosition(storage, id, audio.currentTime);
      if (lastSaved.current === 0 && audio.currentTime > 0) storage?.removeItem(`audio_done_${id}`);
      lastSaved.current = seconds;
      onProgress(id, audio.currentTime);
    } catch {
      // Listening remains available with storage disabled.
    }
  }, [id, onProgress]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const save = () => persist(audio, true);
    window.addEventListener("pagehide", save);
    return () => {
      playRequest.current++;
      window.removeEventListener("pagehide", save);
      persist(audio);
      restoring.current?.abort();
      audio.pause();
    };
  }, [persist]);

  useEffect(() => {
    const controls = transportRef.current;
    if (!controls || compact) return;
    const observer = new IntersectionObserver(([entry]) => {
      setTransportAbove(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(controls);
    return () => observer.disconnect();
  }, [compact]);

  useEffect(() => {
    if (!compactVisible || !compactRef.current) return;
    const bar = compactRef.current;
    const page = document.documentElement;
    const reserve = () => page.style.setProperty("--dn-compact-height", `calc(${bar.offsetHeight}px + var(--dn-compact-gap))`);
    const observer = new ResizeObserver(reserve);
    reserve();
    observer.observe(bar);
    return () => {
      observer.disconnect();
      page.style.removeProperty("--dn-compact-height");
    };
  }, [compactVisible]);

  function loadMetadata(audio: HTMLAudioElement) {
    if (audio.readyState < 1 || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    if (streamEnd.current === null) {
      fullDuration.current = audio.duration;
      setDuration(audio.duration);
    }
    if (prepared.current) return;
    const switching = pendingPosition.current !== null;
    const saved = pendingPosition.current ?? readPosition(browserStorage(), id);
    if (switching && saved >= audio.duration && streamEnd.current !== null) {
      fallback(audio);
      return;
    }
    pendingPosition.current = null;
    const start = switching ? Math.min(saved, audio.duration) : (saved < audio.duration ? saved : 0);
    lastSaved.current = Math.floor(start);
    if (start > 0) {
      try { audio.currentTime = start; } catch {
        audio.pause();
        setError(true);
        setLoading(false);
        return;
      }
    } else if (saved > 0) {
      try { savePosition(browserStorage(), id, 0); } catch { /* An old position outside the recording is ignored. */ }
      onProgress(id, 0);
    }
    prepared.current = true;
    setPosition(start);
    if (autoPlayPending.current || (!switching && !audio.paused && sleepTimer.getDeadline() !== null)) play(audio);
  }

  function retry() {
    const audio = audioRef.current;
    if (!audio || !src) return;
    setError(false);
    setLoading(true);
    if (streamEnd.current === null) setDuration(0);
    prepared.current = false;
    audio.load();
    syncPlaying(audio);
    play(audio, true);
  }

  const syncPlaying = useCallback((audio: HTMLAudioElement) => {
    const isPlaying = !audio.paused && !audio.ended && !audio.error;
    setPlaying(isPlaying);
    try {
      if ("mediaSession" in navigator) navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch { /* The audio element stays authoritative. */ }
    return isPlaying;
  }, []);

  // Keep the same element for iOS media controls and preserve the original
  // timeline. Never save the temporary zero position during a source change.
  const changeStream = useCallback((audio: HTMLAudioElement, end: number | null, point: number) => {
    if (!src || streamEnd.current === end) return false;
    playRequest.current++;
    prepared.current = false;
    autoPlayPending.current = false;
    pendingPosition.current = point;
    streamEnd.current = end;
    setLoading(true);
    setError(false);
    setPosition(point);
    audio.src = end === null ? src : `${src}?endMs=${end}`;
    return true;
  }, [src]);

  const play = useCallback((audio: HTMLAudioElement, manual = false, refresh = true) => {
    // An expired timer must not be bypassed by delayed metadata/autoplay.
    if (sleepTimer.check()) {
      if (!manual) return;
      sleepTimer.clearExpired();
    }
    if (refresh && fullDuration.current && !timerOnly) {
      const point = pendingPosition.current ?? audio.currentTime;
      const end = sleepTimer.mediaEndMs(point, fullDuration.current, audio.playbackRate);
      changeStream(audio, end, point);
    }
    wantsPlayback.current = true;
    autoPlayPending.current = false;
    const request = ++playRequest.current;
    declarePlaybackSession();
    const playback = audio.play();
    syncPlaying(audio);
    void playback.then(() => {
      if (request === playRequest.current && syncPlaying(audio)) meterRef.current?.prepare();
    }).catch(playError => {
      if (request !== playRequest.current || syncPlaying(audio) || playError.name === "AbortError") return;
      setLoading(false);
      if (playError.name !== "NotAllowedError") setError(true);
    });
    // Start the audio context during a user gesture when the platform requires one.
    if (navigator.userActivation?.isActive ?? true) meterRef.current?.prepare();
  }, [sleepTimer, syncPlaying, changeStream, timerOnly]);

  // Refresh only on arm, replacement or cancellation, never on countdown ticks.
  useEffect(() => {
    let deadline = sleepTimer.getDeadline();
    return sleepTimer.subscribe(() => {
      if (deadline === sleepTimer.getDeadline()) return;
      deadline = sleepTimer.getDeadline();
      const audio = audioRef.current;
      if (!audio || !fullDuration.current || restoring.current || sleepTimer.getSnapshot().status === "expired") return;
      setTimerOnly(false);
      const point = pendingPosition.current ?? audio.currentTime;
      const resume = !audio.paused && !audio.ended;
      const end = resume ? sleepTimer.mediaEndMs(point, fullDuration.current, audio.playbackRate) : null;
      if (changeStream(audio, end, point) && resume) play(audio, false, false);
    });
  }, [changeStream, play, sleepTimer]);

  function fallback(audio: HTMLAudioElement) {
    // Other codecs and old recordings retain the ordinary wall-clock timer.
    const point = pendingPosition.current ?? (audio.currentTime || readPosition(browserStorage(), id));
    setTimerOnly(true);
    const resume = wantsPlayback.current && !sleepTimer.check();
    changeStream(audio, null, point);
    if (resume) play(audio, false, false);
  }

  const pauseAndSave = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    autoPlayPending.current = false;
    wantsPlayback.current = false;
    playRequest.current++;
    audio.pause();
    syncPlaying(audio);
    if (prepared.current) setPosition(audio.currentTime);
    persist(audio, true);
  }, [persist, syncPlaying]);

  useImperativeHandle(ref, () => ({
    playSelected(manual = true) {
      const audio = audioRef.current;
      if (src && audio && audio.paused && !audio.error) play(audio, manual);
    },
    pauseAndSave,
  }), [pauseAndSave, play, src]);

  useEffect(() => {
    if (!src) return;
    const audio = audioRef.current;
    if (!audio) return;

    // Explicit OS media actions are distinct from automatic resumption.
    // A deadline that expired during a system interruption cannot resume autoplay.
    const session = "mediaSession" in navigator ? navigator.mediaSession : undefined;
    const registered: MediaSessionAction[] = [];
    if (session) {
      if (typeof MediaMetadata !== "undefined") {
        try {
          session.metadata = new MediaMetadata({
            title: "Dona da Noite",
            artist: "Rádio Itatiaia",
            album: dateLabel,
          });
        } catch { /* Metadata is optional. */ }
      }
      const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
        ["play", () => { if (!audio.error && !restoring.current) play(audio, true); }],
        ["pause", pauseAndSave],
        ["stop", pauseAndSave],
      ];
      for (const [action, handler] of actions) {
        try { session.setActionHandler(action, handler); registered.push(action); } catch { /* Unsupported action. */ }
      }
    }

    const reconcile = () => {
      if (sleepTimer.check() && !audio.paused) pauseAndSave();
      else syncPlaying(audio);
    };
    let audioSession: PlaybackAudioSession | undefined;
    try {
      audioSession = getAudioSession();
      audioSession?.addEventListener("statechange", reconcile);
    } catch { /* Optional API. */ }
    // When the web process resumes, re-check immediately and persist the real position.
    const onVisibility = () => {
      reconcile();
      persist(audio, true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onVisibility);
      try { audioSession?.removeEventListener("statechange", reconcile); } catch { /* Optional API. */ }
      if (session) {
        for (const action of registered) {
          try { session.setActionHandler(action, null); } catch { /* Unsupported action. */ }
        }
        try { session.metadata = null; session.playbackState = "none"; } catch { /* Optional API. */ }
      }
    };
  }, [src, dateLabel, sleepTimer, pauseAndSave, play, syncPlaying, persist]);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused && !audio.ended) {
      pauseAndSave();
    } else if (!disabled) play(audio, true);
  }

  const seek = useCallback((audio: HTMLAudioElement, target: number) => {
    const resume = !audio.paused && !audio.ended && !sleepTimer.check();
    const end = resume && !timerOnly ? sleepTimer.mediaEndMs(target, fullDuration.current, audio.playbackRate) : null;
    if (changeStream(audio, end, target)) {
      if (resume) play(audio, false, false);
    } else {
      audio.currentTime = target;
      setPosition(target);
      persist(audio);
    }
  }, [changeStream, persist, play, sleepTimer, timerOnly]);

  // Leave pointer capture to the native range control. WebKit otherwise
  // stops emitting input events. Commit one request even if released outside.
  const endDrag = useEffectEvent((event: Event) => {
    if (!dragging.current) return;
    dragging.current = false;
    setPreview(null);
    if (event.type === "pointerup" && preview !== null && audioRef.current) seek(audioRef.current, preview);
  });
  useEffect(() => {
    const finish = (event: Event) => endDrag(event);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("blur", finish);
    return () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", finish);
    };
  }, []);

  const skip = useCallback((delta: number) => {
    const audio = audioRef.current;
    if (!audio || !prepared.current || audio.error || restoring.current || !Number.isFinite(audio.duration)) return false;
    try {
      const target = Math.min(fullDuration.current, Math.max(0, audio.currentTime + delta));
      if (target === audio.currentTime) return false;
      seek(audio, target);
      return target > 0 && target < fullDuration.current;
    } catch {
      return false;
    }
  }, [seek]);

  const skipBack = useCallback(() => skip(-10), [skip]);
  const skipForward = useCallback(() => skip(10), [skip]);

  function restart() {
    const audio = audioRef.current;
    if (!audio || disabled || previous || !audio.paused) return;
    const before = audio.currentTime;
    const storage = browserStorage();
    try {
      const point = checkpoint(storage, id, before);
      try {
        savePosition(storage, id, 0);
        audio.currentTime = 0;
      } catch (failure) {
        try { finishRecovery(storage, id, before); } catch { setPrevious(point); }
        throw failure;
      }
      lastSaved.current = 0;
      setPrevious(point);
      setPosition(0);
      onProgress(id, 0);
      setRecoveryError("");
      setMessage(`Recomeçando do início. Ponto anterior guardado em ${describeTime(point)}.`);
      play(audio, true);
      primaryRef.current?.focus();
    } catch {
      setRecoveryError("Não foi possível guardar seu ponto. Nada foi alterado.");
    }
  }

  async function undoRestart() {
    const audio = audioRef.current;
    if (!audio || !canUndo || restoring.current) return;
    const recovery = new AbortController();
    restoring.current = recovery;
    const before = audio.currentTime;
    audio.pause();
    syncPlaying(audio);
    setRecovering(true);
    setRecoveryError("");
    let restored = false;
    try {
      if (streamEnd.current !== null) {
        changeStream(audio, null, before);
        await waitForMetadata(audio, recovery.signal);
      }
      await seekForRecovery(audio, previous, recovery.signal);
      if (recovery.signal.aborted) return;
      finishRecovery(browserStorage(), id, previous);
      lastSaved.current = Math.floor(previous);
      setPosition(previous);
      onProgress(id, previous);
      setPrevious(0);
      restored = true;
      setMessage(`Reinício desfeito. Você voltou a ${describeTime(previous)}. Gravação pausada.`);
    } catch {
      if (recovery.signal.aborted) return;
      try { audio.currentTime = before; } catch { /* Keep the recovery available for another attempt. */ }
      setRecoveryError("Não foi possível concluir a recuperação. Tente novamente.");
    } finally {
      restoring.current = null;
      if (!recovery.signal.aborted) {
        setRecovering(false);
        requestAnimationFrame(() => (restored ? primaryRef.current : undoRef.current)?.focus());
      }
    }
  }

  function discardInvalidCheckpoint() {
    if (!invalidCheckpoint) return;
    try {
      discardCheckpoint(browserStorage(), id);
      setPrevious(0);
      setRecoveryError("");
      setMessage("Ponto anterior descartado.");
      requestAnimationFrame(() => primaryRef.current?.focus());
    } catch {
      setRecoveryError("Não foi possível descartar o ponto anterior. Tente novamente.");
    }
  }

  function finish() {
    const audio = audioRef.current;
    if (!audio?.ended || !prepared.current || restoring.current) return;
    wantsPlayback.current = false;
    setPlaying(false);
    setLoading(false);
    if (streamEnd.current !== null) {
      // A bounded EOF is a pause. The edition isn't finished and must not advance.
      const point = Math.min(streamEnd.current / 1000, audio.currentTime || audio.duration);
      sleepTimer.endOfClip();
      setPosition(point);
      try { savePosition(browserStorage(), id, point); } catch { /* Storage is optional. */ }
      onProgress(id, point);
      return;
    }
    lastSaved.current = 0;
    setPosition(0);
    if (audioRef.current) audioRef.current.currentTime = 0;
    const storage = browserStorage();
    try {
      savePosition(storage, id, 0);
      storage?.setItem(`audio_done_${id}`, "1");
    } catch { /* Completion still applies in the current session. */ }
    onProgress(id, 0, true);
    onEnded();
  }

  function controls(isCompact = false) {
    return (
      <div className="dn-transport" ref={isCompact ? undefined : transportRef}>
        <SkipButton direction="back" disabled={disabled} onSkip={skipBack} />
        <button type="button" className="dn-key dn-primary" ref={isCompact ? undefined : primaryRef}
          disabled={!missing && !errorAction && !canPause && disabled} aria-busy={loading && !missing && !error}
          onClick={missing ? () => document.querySelector<HTMLButtonElement>(".dn-month-button")?.focus() : errorAction ? retry : togglePlay}>
          <RadioIcon name={missing ? "calendar" : errorAction ? "rotate-cw" : canPause ? "pause" : loading ? "loader-circle" : "play"} size={isCompact ? 21 : 25} />
          {missing ? "Escolher outra data" : error ? "Tentar novamente" : canPause ? "Pausar" : loading ? "Aguarde" : action}
        </button>
        <SkipButton direction="forward" disabled={disabled} onSkip={skipForward} />
      </div>
    );
  }

  function timerControl() {
    const active = timerState.status === "running";
    return (
      <button type="button" className="dn-key dn-timer-button" data-active={active}
        aria-label={active ? `Pausa em ${describeTime(timerState.remainingSeconds)}. Alterar ou cancelar timer` : undefined}
        aria-haspopup="dialog" disabled={missing} onClick={() => timerDialog.current?.showModal()}>
        <span aria-hidden="true">◷</span>
        {active ? <>Pausa em <strong>{formatClock(timerState.remainingSeconds)}</strong></>
          : timerState.status === "expired" ? "Timer encerrado" : "Timer"}
      </button>
    );
  }

  return (
    <>
      <audio ref={audioRef} src={src} preload="metadata"
        onLoadedMetadata={event => loadMetadata(event.currentTarget)}
        onDurationChange={event => loadMetadata(event.currentTarget)}
        onTimeUpdate={event => {
          const audio = event.currentTarget;
          if (sleepTimer.check() && !audio.paused && !audio.ended) audio.pause();
          if (!prepared.current) loadMetadata(audio);
          if (!prepared.current || restoring.current || audio.ended) return;
          // WebKit can send waiting after a seek without a second playing event.
          if (!audio.paused && !audio.seeking && audio.readyState >= 2) setLoading(false);
          setPosition(audio.currentTime);
          persist(audio);
        }}
        onPlay={event => {
          const audio = event.currentTarget;
          if (sleepTimer.check()) audio.pause();
          syncPlaying(audio);
        }}
        onPlaying={event => {
          const audio = event.currentTarget;
          if (sleepTimer.check()) audio.pause();
          if (syncPlaying(audio)) { setLoading(false); setError(false); }
        }}
        onPause={event => {
          sleepTimer.check();
          if (!syncPlaying(event.currentTarget)) setLoading(!prepared.current && !event.currentTarget.error);
          persist(event.currentTarget, true);
        }}
        onWaiting={event => {
          if (sleepTimer.check()) pauseAndSave();
          else if (!event.currentTarget.paused && !event.currentTarget.seeking) setLoading(true);
        }}
        onCanPlay={() => {
          if (sleepTimer.check()) pauseAndSave();
          if (prepared.current) setLoading(false);
        }}
        onEnded={finish}
        onError={event => {
          if (!src || !event.currentTarget.error) return;
          if (streamEnd.current !== null) fallback(event.currentTarget);
          else { setPlaying(false); setLoading(false); setError(true); }
        }} />
      <div className={compact ? "dn-hidden" : "dn-audio-face"}>
        <AudioMeter ref={meterRef} audioRef={audioRef} active={playing && !loading && !error && !missing} />
        <div className="dn-lcd">
          <div className="dn-lcd-status" role="status"><span>{description}</span><span className="dn-state"><RadioIcon name={stateIcon} size={13} />{stateLabel}</span></div>
          <h2 tabIndex={-1} id="dn-edition-heading">{recordingDate(file) ? dateLabel.replace(", ", ",\n") : dateLabel}</h2>
          <div className="dn-clock">
            <span>{formatClock(displayPosition)}</span>
            {duration > 0 && <small>/ {formatClock(duration)}</small>}
          </div>
          <div className="dn-seek-wrap">
            <div aria-hidden="true" className="dn-seek-graphic">
              <span className="dn-seek-heard" style={{ flexGrow: duration > 0 ? Math.min(1, displayPosition / duration) : 0 }} />
              <span className="dn-seek-cursor" />
              <span className="dn-seek-remaining" style={{ flexGrow: duration > 0 ? Math.max(0, 1 - displayPosition / duration) : 1 }} />
            </div>
          <input className="dn-seek" aria-label="Posição da gravação"
            aria-valuetext={`${describeTime(displayPosition)}${duration > 0 ? ` de ${describeTime(duration)}` : ""}`}
            type="range" min={0} max={duration} step={1} disabled={disabled}
            value={duration > 0 ? Math.min(duration, displayPosition) : 0}
            onPointerDown={event => {
              if (event.isPrimary && event.button === 0) dragging.current = timerState.status === "running";
            }}
            onChange={event => {
              const target = Number(event.target.value);
              if (dragging.current) setPreview(target);
              else if (audioRef.current) seek(audioRef.current, target);
            }} />
          </div>
        </div>
        {controls()}
        {timerControl()}
        {!compactVisible && timerOnly && timerState.status === "running" && <p role="status" className="dn-notice">{timerNotice}</p>}
        {invalidCheckpoint ? (
          <div className="dn-recovery">
            <p>O ponto anterior está fora da gravação.</p>
            <button type="button" className="dn-key" onClick={discardInvalidCheckpoint}>Descartar ponto anterior</button>
          </div>
        ) : previous > 0 ? (
          <div className="dn-recovery">
            <p>Ponto anterior <strong>{formatClock(previous)}</strong></p>
            <button type="button" ref={undoRef} className="dn-key" disabled={!canUndo} onClick={undoRestart}
              aria-busy={recovering} aria-label={recovering ? undefined : `Desfazer reinício e voltar a ${describeTime(previous)}`}>
              <RadioIcon name={recovering ? "loader-circle" : "rotate-ccw"} size={16} />
              {recovering ? "Restaurando…" : " Desfazer reinício"}
            </button>
          </div>
        ) : position > 0 && !playing && !missing && !error ? (
          <div className="dn-recovery">
            <p>Prefere ouvir do início?</p>
            <button type="button" className="dn-key" disabled={disabled} onClick={restart}><RadioIcon name="rotate-ccw" size={16} /> Recomeçar</button>
          </div>
        ) : null}
        {recoveryError && <p role="alert" className="dn-notice">{recoveryError}</p>}
        {missing && <p role="status" className="dn-notice">Escolha outra data no catálogo para ouvir.</p>}
      </div>
      <p className="sr-only" role="status">{message}</p>
      <p className="sr-only" role="status">{compact && timerState.status === "expired" ? "Tempo encerrado. Reprodução pausada." : ""}</p>
      <SleepTimerDialog dialogRef={timerDialog} timer={sleepTimer} state={timerState} limitedUnavailable={timerOnly} />
      {compactVisible && (
        <div className="dn-compact" ref={compactRef} aria-label="Player compacto">
          <div className="dn-compact-meta">
            <span><RadioIcon name={stateIcon} size={18} /> {recordingLabel(file, true)} · {stateLabel}</span>
            <span>{formatClock(position)}</span>
          </div>
          {controls(true)}
          {timerControl()}
          {timerOnly && timerState.status === "running" && <p role="status" className="dn-notice">{timerNotice}</p>}
          <button type="button" className="dn-key dn-compact-return" onClick={onReturnToRadio}>
            <RadioIcon name="arrow-left" size={16} /> Voltar ao rádio
          </button>
        </div>
      )}
    </>
  );
});

export default AudioPlayer;
