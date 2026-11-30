// In-process scheduler: runs a task now, then at every interval boundary (e.g. each whole
// minute, so Monday 00:00 is acted on within a second). Runs never overlap; a failed run is
// reported and the schedule carries on.

export interface Scheduled {
  /** Stops future runs and waits for the current one to finish. */
  stop(): Promise<void>;
}

export function every(
  intervalMs: number,
  task: () => Promise<unknown>,
  onError: (err: unknown) => void,
  now: () => number = Date.now,
): Scheduled {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> = Promise.resolve();

  const tick = (): void => {
    timer = undefined;
    running = task()
      .then(
        () => undefined,
        (err: unknown) => onError(err),
      )
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, intervalMs - (now() % intervalMs));
      });
  };
  tick();

  return {
    async stop() {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      await running;
    },
  };
}
