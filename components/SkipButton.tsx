"use client";

import { useEffect, useMemo, useRef } from "react";
import { createRepeatSkip } from "@/lib/repeat-skip.mjs";
import RadioIcon from "./RadioIcon";

export default function SkipButton({ direction, disabled, onSkip }: {
  direction: "back" | "forward";
  disabled: boolean;
  onSkip: () => boolean;
}) {
  const repeat = useMemo(() => createRepeatSkip(onSkip), [onSkip]);
  const pointer = useRef<number | null>(null);
  const step = direction === "back" ? "−10 s" : "+10 s";
  const action = direction === "back" ? "Retroceder 10 segundos" : "Avançar 10 segundos";

  useEffect(() => {
    if (disabled) repeat.stop();
  }, [disabled, repeat]);

  useEffect(() => {
    function stop() {
      pointer.current = null;
      repeat.stop();
    }
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("blur", stop);
      stop();
    };
  }, [repeat]);

  return (
    <button
      type="button"
      aria-label={`${step}: ${action}`}
      disabled={disabled}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        repeat.start();
      }}
      onPointerUp={event => {
        if (pointer.current === event.pointerId) { pointer.current = null; repeat.stop(); }
      }}
      onPointerCancel={event => {
        if (pointer.current === event.pointerId) { pointer.current = null; repeat.stop(); }
      }}
      onLostPointerCapture={event => {
        if (pointer.current === event.pointerId) { pointer.current = null; repeat.stop(); }
      }}
      onBlur={repeat.stop}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          if (!event.repeat) repeat.start();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          repeat.stop();
        }
      }}
      onClick={(event) => {
        if (event.detail === 0) onSkip();
      }}
      onContextMenu={event => event.preventDefault()}
      className="dn-key dn-skip"
    >
      <RadioIcon name={direction === "back" ? "rotate-ccw" : "rotate-cw"} size={22} />
      <span>{step}</span>
    </button>
  );
}
