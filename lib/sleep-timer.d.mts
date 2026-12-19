export const MAX_TIMER_MINUTES: number;
export const SLEEP_TIMER_STORAGE_KEY: string;

export type SleepTimerState = {
  status: "inactive" | "running" | "expired";
  remainingSeconds: number;
};

export interface SleepTimer {
  getSnapshot(): SleepTimerState;
  getDeadline(): number | null;
  mediaEndMs(position: number, duration: number, rate?: number): number | null;
  endOfClip(): void;
  subscribe(listener: () => void): () => void;
  restore(sessionStorage?: Pick<Storage, "getItem" | "setItem" | "removeItem">): void;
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
