import { FlawDotError, type AbortSignalLike } from "@flawdot/core-model";

/** A limit on how many things go at the same time is a whole number of 1 or more. */
export function assertLimit(max: number): void {
  if (!Number.isInteger(max) || max < 1) {
    throw new FlawDotError(
      "INTERNAL",
      `A limit is a whole number of 1 or more, not ${String(max)}.`,
    );
  }
}

/** Runs a piece of work when there is a place for it, and gives back what the work gives back. */
export type Limit = <T>(job: () => Promise<T>, signal?: AbortSignalLike) => Promise<T>;

/**
 * At most `max` jobs run at the same time; the others wait in the order in which they came. A job that fails, or that
 * throws before its first `await`, gives its place back. A job that waits for a place leaves the queue, and rejects with
 * CANCELLED, when its signal is aborted: a cancel does not wait for the place of another run. It is made of promises only (the kernel may not import
 * `node:*`), and the page captures of a later task can share it.
 */
export function createLimiter(max: number): Limit {
  assertLimit(max);
  let active = 0;
  const waiting: (() => void)[] = [];

  const release = (): void => {
    const next = waiting.shift();
    if (next === undefined) active -= 1;
    else next(); // the place goes straight to the one that waited longest
  };

  return async <T>(job: () => Promise<T>, signal?: AbortSignalLike): Promise<T> => {
    if (active < max) active += 1;
    else {
      await new Promise<void>((resolve, reject) => {
        const turn = (): void => {
          signal?.removeEventListener("abort", leave);
          resolve();
        };
        const leave = (): void => {
          const at = waiting.indexOf(turn);
          if (at >= 0) waiting.splice(at, 1);
          reject(new FlawDotError("CANCELLED", "The analysis was cancelled."));
        };
        if (signal?.aborted === true) return leave();
        waiting.push(turn);
        signal?.addEventListener("abort", leave, { once: true });
      });
    }
    try {
      return await job();
    } finally {
      release();
    }
  };
}
