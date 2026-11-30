"use client";

import { useEffect, useState } from "react";
import { advertisers } from "@/lib/advertising.mjs";
import { browserStorage } from "@/lib/listening-progress.mjs";
import RadioIcon from "./RadioIcon";

const pauseKey = "dn_pause_ads";

export default function Advertising() {
  const [index, setIndex] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [paused, setPaused] = useState(() => {
    try { return browserStorage()?.getItem(pauseKey) === "1"; } catch { return false; }
  });

  useEffect(() => {
    const syncVisibility = () => setHidden(document.hidden);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => document.removeEventListener("visibilitychange", syncVisibility);
  }, []);

  function toggleRotation() {
    setPaused(!paused);
    try { browserStorage()?.setItem(pauseKey, paused ? "0" : "1"); } catch { /* Works for the current session. */ }
  }

  const ad = advertisers[index];
  const action = paused ? "Retomar troca de anúncios" : "Pausar troca de anúncios";
  return (
    <div className={`dn-ad-slot dn-ad--${ad.theme}`}
      onPointerEnter={event => { if (event.pointerType === "mouse") setHovered(true); }} onPointerLeave={() => setHovered(false)}>
      <a className="dn-ad" href={ad.href} target="_blank" rel="noopener noreferrer"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/dona-da-noite/${ad.logo}`} alt={ad.name} width={114} height={34} />
        <span><small>Publicidade</small><strong>{ad.copy}</strong></span>
        <RadioIcon name="arrow-up-right" size={14} />
      </a>
      <button type="button" className="dn-ad-pause" onClick={toggleRotation} aria-label={action} title={action}>
        <RadioIcon name={paused ? "play" : "pause"} size={14} />
      </button>
      <div className="dn-ad-timer" aria-hidden="true">
        <div key={index} className="dn-ad-timer-fill"
          style={{ animationPlayState: paused || focused || hovered || hidden ? "paused" : "running" }}
          onAnimationEnd={() => setIndex(current => (current + 1) % advertisers.length)} />
      </div>
    </div>
  );
}
