import type { AbortSignalLike } from "@flawdot/core-model";
import { cancelled } from "./http.js";

/** How many requests are in flight at the same time: a site is asked politely, and the steps that come after share this. */
export const CONCURRENCY = 4;

/**
 * Runs `work` on each item with at most `limit` at the same time, and gives the results in the order of the items.
 * Nothing new is started once the signal is aborted (CANCELLED), or once one of them fails: that failure is the
 * answer, and the ones already running finish without being waited for.
 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
  signal: AbortSignalLike,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let stopped = false;

  const worker = async (): Promise<void> => {
    while (!stopped && next < items.length) {
      if (signal.aborted) {
        throw cancelled();
      }
      const index = next;
      next += 1;
      try {
        results[index] = await work(items[index] as T, index);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
