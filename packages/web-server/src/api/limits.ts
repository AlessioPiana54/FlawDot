import type { RunHandle } from "@flawdot/kernel";

/** At most `max` attempts in `windowMs`: the sixth try to guess a key in a quarter of an hour waits. */
export function createAttemptLimit(max: number, windowMs: number, now: () => number = Date.now) {
  let attempts: number[] = [];
  return {
    /** Writes the attempt down, and says whether it may go on. */
    take(): boolean {
      const at = now();
      attempts = attempts.filter((time) => at - time < windowMs);
      if (attempts.length >= max) return false;
      attempts.push(at);
      return true;
    },
  };
}

const MAX_KEPT = 50;

/**
 * The runs of this process that a client can still follow: the handle gives the events from the first, so a client that
 * comes back reads them again. Only one run goes at a time, because every capture asks the AI with the key of the user.
 */
export function createRunRegistry() {
  const handles = new Map<string, RunHandle>();
  let going: RunHandle | undefined;

  return {
    /** The run that is going, if any. */
    current(): RunHandle | undefined {
      return going;
    },
    add(handle: RunHandle): void {
      going = handle;
      handles.delete(handle.runId);
      handles.set(handle.runId, handle);
      // The oldest ones are forgotten; the one that is going never is.
      for (const [id, kept] of handles) {
        if (handles.size <= MAX_KEPT) break;
        if (kept !== going) handles.delete(id);
      }
      const finished = (): void => {
        if (going === handle) going = undefined;
      };
      handle.done.then(finished, finished);
    },
    get(runId: string): RunHandle | undefined {
      return handles.get(runId);
    },
  };
}
export type RunRegistry = ReturnType<typeof createRunRegistry>;
