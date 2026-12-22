import type { AbortSignalLike } from "@flawdot/core-model";

export interface Deadline {
  /** Aborts when the parent aborts, and when the time is up. */
  readonly signal: AbortSignal;
  /** Whether it was the time that aborted it (and not the parent). */
  expired(): boolean;
  /** Stops the timer only: from now on the time no longer aborts it, and the parent still does. */
  stopTimer(): void;
  /** Stops the timer and lets go of the parent: it must be called when the work is over. */
  dispose(): void;
}

/**
 * A signal for the whole of one piece of work: it aborts when `parent` does, and also when `ms` have passed. A wait with
 * its own limit (a navigation, one call to the page) does not bound the work that is made of several of them, and
 * closing the browser context when this signal aborts ends whatever the work was waiting on.
 */
export function deadlineSignal(parent: AbortSignalLike, ms: number): Deadline {
  const controller = new AbortController();
  let expired = false;
  const onParentAbort = (): void => controller.abort();
  const timer = setTimeout(() => {
    expired = true;
    controller.abort();
  }, ms);
  parent.addEventListener("abort", onParentAbort, { once: true });
  // A parent that was aborted before has no listener to call: look at it now that one is set.
  if (parent.aborted) controller.abort();
  return {
    signal: controller.signal,
    expired: () => expired,
    stopTimer() {
      clearTimeout(timer);
    },
    dispose() {
      clearTimeout(timer);
      parent.removeEventListener("abort", onParentAbort);
    },
  };
}
