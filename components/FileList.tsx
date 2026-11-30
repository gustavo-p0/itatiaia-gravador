"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { groupRecordings, recordingLabel, type Recording } from "@/lib/recordings.mjs";
import { formatListeningPoint } from "@/lib/utils";
import RadioIcon from "./RadioIcon";

interface FileListProps {
  files: Recording[];
  currentFileId?: string;
  progress: Record<string, { position: number; finished?: boolean } | undefined>;
  playerStatus: string;
  browsing: boolean;
  hasCompactPlayer: boolean;
  onBrowseChange: (browsing: boolean) => void;
  onSelect: (file: Recording) => void;
  onReturnToRadio: () => void;
  onRefresh: () => void;
}

export default function FileList({
  files, currentFileId, progress, playerStatus, browsing, hasCompactPlayer, onBrowseChange, onSelect, onReturnToRadio, onRefresh,
}: FileListProps) {
  const groups = useMemo(() => groupRecordings(files), [files]);
  const [month, setMonth] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const showMenu = browsing && menuOpen;
  const [catalogStart, setCatalogStart] = useState("");
  const origin = useRef({ key: "", label: "", scroll: 0 });
  const monthButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const mainMonth = groups.find(group => group.files.some(file => file.id === currentFileId)) ?? groups[0];
  const currentMonth = browsing ? groups.find(group => group.key === month) ?? mainMonth : mainMonth;
  const start = Math.max(0, groups.findIndex(group => group.key === catalogStart));
  const months = browsing ? groups.filter(group => group.key === currentMonth?.key)
    : start === 0 ? groups : [groups[start], ...groups.slice(0, start), ...groups.slice(start + 1)];

  useEffect(() => {
    if (!showMenu || !menu.current) return;
    const current = menu.current.querySelector<HTMLButtonElement>("[aria-current='true']");
    (current ?? menu.current.querySelector<HTMLButtonElement>("button"))?.focus();
  }, [showMenu]);

  function closeMenu() {
    setMenuOpen(false);
    monthButton.current?.focus();
  }

  function chooseMonth(key: string) {
    setMonth(key);
    setMenuOpen(false);
    requestAnimationFrame(() => heading.current?.focus());
  }

  function browseMonths() {
    if (!browsing && mainMonth) {
      origin.current = { key: mainMonth.key, label: mainMonth.label, scroll: window.scrollY };
      setMonth(mainMonth.key);
      onBrowseChange(true);
      window.scrollTo(0, 0);
    }
    if (showMenu) closeMenu();
    else setMenuOpen(true);
  }

  function returnToCatalog() {
    onBrowseChange(false);
    setMenuOpen(false);
    requestAnimationFrame(() => {
      monthButton.current?.focus({ preventScroll: true });
      window.scrollTo(0, origin.current.scroll);
    });
  }

  function selectRecording(file: Recording, key: string) {
    if (browsing) setCatalogStart(key);
    setMenuOpen(false);
    onSelect(file);
  }

  return (
    <section className="dn-catalog" aria-labelledby="dn-catalog-title">
      {browsing && !hasCompactPlayer && <button type="button" className="dn-key dn-back-to-radio" onClick={onReturnToRadio}><RadioIcon name="arrow-left" size={16} /> Voltar ao rádio</button>}
      <div className="dn-catalog-head" onKeyDown={event => {
        if (event.key === "Escape" && showMenu) { event.preventDefault(); closeMenu(); }
      }}>
        <div className="dn-catalog-title">
          <h2 id="dn-catalog-title">Gravações</h2>
          {currentMonth && currentMonth.key !== "unknown" && <span>{currentMonth.key.slice(0, 4)}</span>}
        </div>
        {groups.length > 0 && (
          <button ref={monthButton} type="button" className="dn-key dn-month-button" onClick={browseMonths}
            aria-expanded={showMenu} aria-controls={showMenu ? "dn-months" : undefined}
            aria-label={browsing ? `Escolher mês, ${currentMonth?.label}` : undefined}>
             <RadioIcon name="calendar-days" size={16} /> {browsing ? currentMonth?.label.split(" de ")[0] : "Escolher mês"} <RadioIcon name={showMenu ? "chevron-up" : "chevron-down"} size={16} />
          </button>
        )}
        {showMenu && (
          <div className="dn-month-menu" id="dn-months" ref={menu} aria-label="Mês das gravações">
            <strong>Mês das gravações</strong>
            {groups.map(group => (
              <button type="button" className="dn-key" aria-current={group.key === currentMonth?.key || undefined}
                key={group.key} onClick={() => chooseMonth(group.key)}><RadioIcon name="calendar" size={18} /> {group.label}</button>
            ))}
          </div>
        )}
      </div>
      {!browsing && files.length > 0 && <p className="dn-catalog-hint">Escolha uma data para começar a ouvir.</p>}
      {files.length === 0 ? (
        <div className="dn-empty">
          <p>Nenhuma gravação disponível no momento. Volte mais tarde.</p>
          <button type="button" className="dn-key" onClick={onRefresh}>Atualizar gravações</button>
        </div>
      ) : (
        <div className="dn-catalog-scroll">
          {months.map((group, index) => (
            <section className="dn-month" key={group.key} aria-labelledby={`dn-month-${group.key}`}>
              <h3 id={`dn-month-${group.key}`} tabIndex={-1} className={!browsing && index === 0 ? "sr-only" : undefined}
                ref={group.key === currentMonth?.key ? heading : undefined}>{group.label}</h3>
              {browsing && group.key !== origin.current.key && (
                <button type="button" className="dn-key dn-month-return" onClick={returnToCatalog}>← Voltar para {origin.current.label.split(" de ")[0].toLocaleLowerCase("pt-BR")}</button>
              )}
              <ul>
                {group.files.map(file => {
                  const selected = file.id === currentFileId;
                  const entry = progress[file.id];
                  const unavailable = file.size != null && Number(file.size) === 0;
                  const detail = unavailable ? "Indisponível" : entry?.position
                    ? `Continuar de ${formatListeningPoint(entry.position)}`
                    : entry?.finished ? "Ouvida até o fim" : "Ainda não ouvida";
                  return (
                    <li key={file.id}>
                      <button type="button" id={`dn-recording-${file.id}`} className="dn-recording dn-key"
                        aria-current={selected || undefined} onClick={() => selectRecording(file, group.key)}>
                        <span>
                          <strong>{recordingLabel(file)}</strong>
                          <small>
                            {!selected ? detail : playerStatus.startsWith("Pausada · ") ? (
                              <>Selecionada · <span className="dn-recording-paused">Pausada · </span>{playerStatus.slice("Pausada · ".length)}</>
                            ) : `Selecionada · ${playerStatus || detail}`}
                          </small>
                        </span>
                        <RadioIcon name={selected ? "selected" : "chevron-right"} size={20} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <footer className="dn-catalog-end">
            {!browsing && <p>Você chegou ao fim das gravações.</p>}
            {!browsing && <button type="button" className="dn-key dn-catalog-return" onClick={onReturnToRadio}>Voltar ao rádio ↑</button>}
            {!browsing && <button type="button" className="dn-key" onClick={onRefresh}>Atualizar gravações</button>}
          </footer>
        </div>
      )}
    </section>
  );
}
