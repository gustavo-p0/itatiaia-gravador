export const MAX_TIMER_MINUTES: number;

export type SleepTimerState = {
  status: "inactive" | "running" | "expired";
  remainingSeconds: number;
};

export interface SleepTimer {
  getSnapshot(): SleepTimerState;
  subscribe(listener: () => void): () => void;
  start(minutes: number): boolean;
  cancel(): void;
  check(): boolean;
  clearExpired(): void;
  dispose(): void;
}

export function createSleepTimer(options: {
  onExpire: () => void;
  now?: () => number;
}): SleepTimer;
