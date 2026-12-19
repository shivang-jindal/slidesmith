// Watch-mode plumbing. Timers and file watching are injected so the
// debounce and the loop can be tested without waiting on real time.

export interface Scheduler {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const defaultScheduler: Scheduler = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface Debounced {
  call(): void;
  cancel(): void;
}

export function debounce(fn: () => void, ms: number, scheduler: Scheduler = defaultScheduler): Debounced {
  let handle: unknown = null;
  let pending = false;
  const call = (): void => {
    if (pending) scheduler.clearTimeout(handle);
    pending = true;
    handle = scheduler.setTimeout(() => {
      pending = false;
      handle = null;
      fn();
    }, ms);
  };
  const cancel = (): void => {
    if (pending) {
      scheduler.clearTimeout(handle);
      pending = false;
      handle = null;
    }
  };
  return { call, cancel };
}

export interface WatchDeps {
  watchFile(path: string, onChange: () => void): () => void;
  onInterrupt(handler: () => void): void;
  scheduler?: Scheduler;
  debounceMs?: number;
}

export interface WatchLogger {
  info(message: string): void;
  error(message: string): void;
}

// Resolves when the injected interrupt handler fires. Rebuild errors are
// reported and watch continues, so a half-saved file does not kill it.
export function watchLoop(
  path: string,
  rebuild: () => void,
  deps: WatchDeps,
  log: WatchLogger,
): Promise<void> {
  const debounced = debounce(
    () => {
      try {
        rebuild();
      } catch (error) {
        log.error(error instanceof Error ? error.message : String(error));
      }
    },
    deps.debounceMs ?? 120,
    deps.scheduler ?? defaultScheduler,
  );
  const close = deps.watchFile(path, () => debounced.call());
  log.info(`watching ${path} for changes (Ctrl+C to stop)`);
  return new Promise<void>((resolve) => {
    deps.onInterrupt(() => {
      debounced.cancel();
      close();
      resolve();
    });
  });
}
