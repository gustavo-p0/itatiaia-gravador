"use client";

import { useState, type RefObject } from "react";
import RadioIcon from "@/components/RadioIcon";
import { MAX_TIMER_MINUTES, type SleepTimer, type SleepTimerState } from "@/lib/sleep-timer.mjs";
import { formatClock } from "@/lib/utils";

export const timerNotice = "Nesta gravação, a pausa pode atrasar com a tela bloqueada.";

const presets = [5, 10, 15, 20, 30, 45, 60, 90, 120];

interface SleepTimerDialogProps {
  dialogRef: RefObject<HTMLDialogElement | null>;
  timer: SleepTimer;
  state: SleepTimerState;
  limitedUnavailable: boolean;
}

export default function SleepTimerDialog({ dialogRef, timer, state, limitedUnavailable }: SleepTimerDialogProps) {
  const [minutes, setMinutes] = useState("30");

  function start(value: number) {
    if (timer.start(value)) dialogRef.current?.close();
  }

  return (
    <dialog ref={dialogRef} className="dn-about dn-timer-dialog" aria-labelledby="dn-timer-title">
      <header>
        <form method="dialog">
          <button className="dn-key" aria-label="Voltar ao player"><RadioIcon name="arrow-left" size={22} /></button>
        </form>
        <h2 id="dn-timer-title">Timer de reprodução</h2>
      </header>
      <section>
        {state.status === "running" && (
          <div className="dn-timer-current">
            <span>Pausa em</span>
            <strong role="timer">{formatClock(state.remainingSeconds)}</strong>
            <button type="button" className="dn-key" onClick={() => {
              timer.cancel();
              dialogRef.current?.close();
            }}>Cancelar timer</button>
          </div>
        )}
        {state.status === "running" && limitedUnavailable && (
          <p>{timerNotice}</p>
        )}
        <p>{state.status === "running" ? "Alterar tempo a partir de agora" : "Pausar a reprodução em"}</p>
        <div className="dn-timer-presets">
          {presets.map(value => (
            <button type="button" className="dn-key" key={value} onClick={() => start(value)}>{value} min</button>
          ))}
        </div>
        <form className="dn-timer-custom" onSubmit={event => {
          event.preventDefault();
          start(Number(minutes));
        }}>
          <label htmlFor="dn-timer-minutes">Tempo personalizado (minutos)</label>
          <div>
            <input id="dn-timer-minutes" type="number" min={1} max={MAX_TIMER_MINUTES} step={1}
              inputMode="numeric" required value={minutes} onChange={event => setMinutes(event.target.value)} />
            <button type="submit" className="dn-key dn-primary">{state.status === "running" ? "Alterar" : "Iniciar"}</button>
          </div>
        </form>
      </section>
    </dialog>
  );
}
