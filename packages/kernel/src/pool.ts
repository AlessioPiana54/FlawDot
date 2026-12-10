import type { AbortSignalLike } from "@flawdot/core-model";
import { assertLimit } from "./limiter.js";

/**
 * Runs `work` on each item with at most `max` going at the same time, and gives the results in the order of the items
 * (a result is at the place of its item, whenever it ends). The items are taken in their order, one at a time, as a place
 * is free; an item that is not taken has `undefined` in its place. Once `stop` is aborted no item is taken any more: the
 * ones that were going finish, and the others are left, which is how a cancel stops a run without throwing the work
 * that is done away. Nothing waits for an item that is not taken.
 *
 * `work` is expected not to throw. If it does, no more items are taken, the ones that were going are waited for, and then
 * the first error is thrown: the caller never sees a rejection while work of the pool is still going on.
 */
export async function mapPool<I, R>(
  items: readonly I[],
  max: number,
  work: (item: I, index: number) => Promise<R>,
  stop: AbortSignalLike,
): Promise<(R | undefined)[]> {
  assertLimit(max);
  const results = new Array<R | undefined>(items.length).fill(undefined);
  let next = 0;
  let failure: { readonly error: unknown } | undefined;

  const worker = async (): Promise<void> => {
    while (failure === undefined && !stop.aborted) {
      const index = next;
      if (index >= items.length) return;
      next += 1;
      try {
        results[index] = await work(items[index] as I, index);
      } catch (error) {
        failure ??= { error };
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(max, items.length) }, worker));
  if (failure !== undefined) throw failure.error;
  return results;
}
