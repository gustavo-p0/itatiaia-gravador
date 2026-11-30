export function createRepeatSkip(skip: () => boolean | void): {
  start(): void;
  stop(): void;
};
