"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Advertising from "@/components/Advertising";
import AudioPlayer, { type AudioPlayerHandle } from "@/components/AudioPlayer";
import FileList from "@/components/FileList";
import InfoModal from "@/components/InfoModal";
import LoadingOverlay from "@/components/LoadingOverlay";
import RadioIcon from "@/components/RadioIcon";
import { browserStorage, readPosition } from "@/lib/listening-progress.mjs";
import { groupRecordings, type Recording } from "@/lib/recordings.mjs";
import { createSleepTimer } from "@/lib/sleep-timer.mjs";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

const selectionKey = "dn_selected_recording";
const openingDuration = 4800;

export default function HomePage() {
  const [files, setFiles] = useState<Recording[]>([]);
  const [file, setFile] = useState<Recording | null>(null);
  const [progress, setProgress] = useState<Record<string, { position: number; finished?: boolean }>>({});
  const [playerStatus, setPlayerStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [opened, setOpened] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [animationKey, setAnimationKey] = useState(0);
  const [cycleFinished, setCycleFinished] = useState(false);
  const [artworkReady, setArtworkReady] = useState(false);
  const request = useRef<AbortController | null>(null);
  const player = useRef<AudioPlayerHandle>(null);
  const [sleepTimer] = useState(() => createSleepTimer({
    onExpire: () => player.current?.pauseAndSave(),
  }));
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    // Restore before the opening screen can mount and autoplay the player.
    let storage: Storage | undefined;
    try { storage = window.sessionStorage; } catch { /* Optional storage. */ }
    sleepTimer.restore(storage);
    const check = () => { sleepTimer.check(); };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      sleepTimer.dispose();
    };
  }, [sleepTimer]);

  const fetchFiles = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort("timeout"), 20_000);
    setLoading(true);
    setError(false);

    try {
      const response = await fetch("/api/files", { cache: "no-store", signal: controller.signal });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.files)) throw new Error("Catálogo indisponível");
      if (controller.signal.aborted) return;
      const recordings: Recording[] = data.files;
      const storage = browserStorage();
      let selected = "";
      try { selected = storage?.getItem(selectionKey) ?? ""; } catch { /* Default to the latest recording. */ }
      const savedPoints = Object.fromEntries(recordings.map(({ id }) => {
        const position = readPosition(storage, id);
        let finished = false;
        try { finished = position === 0 && storage?.getItem(`audio_done_${id}`) === "1"; } catch { /* Optional history. */ }
        return [id, { position, finished }];
      }));

      setFiles(recordings);
      setProgress(savedPoints);
      setFile(current => current
        ? recordings.find(recording => recording.id === current.id) ?? current
        : recordings.find(recording => recording.id === selected) ?? groupRecordings(recordings)[0]?.files[0] ?? null);
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") setError(true);
    } finally {
      clearTimeout(timeout);
      if (request.current === controller && (!controller.signal.aborted || controller.signal.reason === "timeout")) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFiles();
    return () => request.current?.abort();
  }, [fetchFiles]);

  useEffect(() => {
    if (!artworkReady || opened) return;
    const timer = setTimeout(() => setCycleFinished(true), openingDuration);
    return () => clearTimeout(timer);
  }, [artworkReady, opened]);

  useEffect(() => {
    if (!opened && cycleFinished && !loading && !error) setOpened(true);
  }, [opened, cycleFinished, loading, error]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function beforeInstall(event: Event) {
      event.preventDefault();
      clearTimeout(timer);
      timer = setTimeout(() => setInstallPrompt(event as InstallPrompt), 3000);
    }
    window.addEventListener("beforeinstallprompt", beforeInstall);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", beforeInstall);
    };
  }, []);

  const startOpeningTimer = useCallback(() => {
    setArtworkReady(true);
  }, []);

  function retryOpening() {
    setArtworkReady(false);
    setCycleFinished(false);
    setAnimationKey(key => key + 1);
    void fetchFiles();
  }

  function showRadio(behavior: ScrollBehavior) {
    setBrowsing(false);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior });
      document.getElementById("dn-edition-heading")?.focus({ preventScroll: true });
    });
  }

  function returnToRadio() {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    showRadio(reducedMotion ? "instant" : "smooth");
  }

  function selectFile(recording: Recording) {
    // Keep play() inside the gesture so mobile browsers allow the selected audio to start.
    if (recording.id !== file?.id) player.current?.pauseAndSave();
    flushSync(() => {
      if (recording.id !== file?.id) setPlayerStatus("");
      setFile(recording);
      setBrowsing(false);
    });
    player.current?.playSelected();
    showRadio("instant");
  }

  function advanceRecording() {
    if (sleepTimer.check()) return;
    const ordered = groupRecordings(files).flatMap(group => group.files);
    const current = ordered.findIndex(recording => recording.id === file?.id);
    const next = current >= 0 ? ordered.slice(current + 1).find(recording => recording.size == null || Number(recording.size) !== 0) : undefined;
    if (!next) { sleepTimer.cancel(); return; }
    flushSync(() => {
      setPlayerStatus("");
      setFile(next);
    });
    player.current?.playSelected(false);
  }

  const recordProgress = useCallback((id: string, position: number, finished = false) => {
    setProgress(current => {
      const entry = current[id];
      const minute = (seconds: number) => seconds > 0 ? 1 + Math.floor(seconds / 60) : 0;
      if (entry && minute(entry.position) === minute(position) && Boolean(entry.finished) === finished) return current;
      return { ...current, [id]: { position, finished } };
    });
  }, []);

  const missing = Boolean(file && (!files.some(recording => recording.id === file.id) || (file.size != null && Number(file.size) === 0)));

  useEffect(() => {
    if (!file || missing) return;
    try { browserStorage()?.setItem(selectionKey, file.id); } catch { /* Selection still applies today. */ }
  }, [file, missing]);

  return (
    <div className={`dn-page${opened ? "" : " dn-page--opening"}${browsing ? " dn-page--browsing" : ""}`}>
      <header className="dn-header">
        <div className="dn-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/dona-da-noite/itatiaia.svg" alt="Itatiaia" width={76} height={18} />
        </div>
        <div className="dn-title">
          <p className="dn-inscription"><span className="dn-title-mobile">Ouça quando quiser</span><span className="dn-title-desktop">Acervo de gravações</span></p>
          <h1>Dona da Noite</h1>
        </div>
        {opened && <InfoModal />}
      </header>

      {!opened ? (
        <LoadingOverlay animationKey={animationKey} onArtworkReady={startOpeningTimer}
          error={error && cycleFinished} onRetry={retryOpening} />
      ) : (
        <>
          <main className="dn-cabinet">
            <div className="dn-left">
              {file && (
                <section className="dn-radio" aria-label="Rádio">
                  <AudioPlayer key={`${file.id}-${missing}`} ref={player} file={file} missing={missing} compact={browsing}
                    onReturnToRadio={returnToRadio} onStatus={setPlayerStatus} onProgress={recordProgress} onEnded={advanceRecording}
                    sleepTimer={sleepTimer} />
                  <div className="dn-radio-ad"><Advertising /></div>
                </section>
              )}
              <a className="dn-contact" href="https://wa.me/5531999967074?text=Ola%20Gut,%20ola%20Tinelao!"
                target="_blank" rel="noopener noreferrer">
                <span><small><RadioIcon name="whatsapp" size={15} /> Recado via WhatsApp</small><strong>Gut e Tinelão</strong></span>
                <span aria-hidden="true"><RadioIcon name="arrow-up-right" size={23} /></span>
              </a>
            </div>

            <div className="dn-right">
              {loading && <p role="status" className="dn-notice">Atualizando gravações…</p>}
              {error && (
                <div role="alert" className="dn-notice">
                  <p>Não foi possível atualizar as gravações.</p>
                  <button type="button" className="dn-key" onClick={fetchFiles}>Tentar novamente</button>
                </div>
              )}
              <FileList files={files} currentFileId={file?.id} progress={progress} playerStatus={playerStatus}
                browsing={browsing} hasCompactPlayer={Boolean(file && !missing)}
                onBrowseChange={setBrowsing} onSelect={selectFile} onReturnToRadio={returnToRadio}
                onRefresh={fetchFiles} />
            </div>
          </main>

          <footer className="dn-footer">Aplicativo independente. As gravações são de autoria do programa.</footer>
          {installPrompt && (
            <aside className="dn-install" aria-label="Instalar aplicativo">
              <p>Instale o app para ter acesso fácil.</p>
              <button type="button" className="dn-key" onClick={async () => {
                try { await installPrompt.prompt(); await installPrompt.userChoice; } finally { setInstallPrompt(null); }
              }}>Instalar</button>
              <button type="button" className="dn-key" onClick={() => setInstallPrompt(null)} aria-label="Dispensar instalação">×</button>
            </aside>
          )}
        </>
      )}
    </div>
  );
}
