import { FlawDotError } from "@flawdot/core-model";

/** Runs a piece of work when there is a place for it, and gives back what the work gives back. */
export type Limit = <T>(job: () => Promise<T>) => Promise<T>;

/**
 * At most `max` jobs run at the same time; the others wait in the order in which they came. A job that fails, or that
 * throws before its first `await`, gives its place back. It is made of promises only (the kernel may not import
 * `node:*`), and the page captures of a later task can share it.
 */
export function createLimiter(max: number): Limit {
  if (!Number.isInteger(max) || max < 1) {
    throw new FlawDotError(
      "INTERNAL",
      `A limit is a whole number of 1 or more, not ${String(max)}.`,
    );
  }
  let active = 0;
  const waiting: (() => void)[] = [];

  const release = (): void => {
    const next = waiting.shift();
    if (next === undefined) active -= 1;
    else next(); // the place goes straight to the one that waited longest
  };

  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (active < max) active += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await job();
    } finally {
      release();
    }
  };
}
