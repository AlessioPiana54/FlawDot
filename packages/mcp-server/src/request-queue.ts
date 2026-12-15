import {
  FlawDotError,
  droppedInAnswer,
  type AbortSignalLike,
  type AiAnalysisRequest,
  type AiAnalysisResponse,
  type DroppedFinding,
  type McpRequestQueue,
} from "@flawdot/core-model";

/** How an answer from Claude Code was taken. Only an answer that is `ok` settles the request that waited for it. */
export type RecordOutcome =
  | {
      readonly ok: true;
      readonly recorded: number;
      /**
       * The findings of the answer that will not be in the report (not sure enough, a copy, beyond the 20), by their place
       * in the list. Left out when all of them count. The answer is taken all the same: only the marks refuse it.
       */
      readonly ignored?: readonly DroppedFinding[];
    }
  /** Nobody asked this request, or it is so old that it was forgotten. */
  | { readonly ok: false; readonly reason: "unknown_request" | "already_recorded" | "expired" }
  /** The answer names marks that are not in the tile. The request stays waiting: the same call can be made again. */
  | {
      readonly ok: false;
      readonly reason: "unknown_marks";
      readonly marks: readonly number[];
      readonly validMarks: readonly number[];
    };

/** The side of the queue that Claude Code uses, through `flawdot_next` and `flawdot_record_findings`. */
export interface RequestInbox {
  /**
   * The oldest request of the run that nobody has answered. It does not take it away: until it is answered, it is the
   * same one every time, so a call that was lost can be made again.
   */
  peek(runId: string): AiAnalysisRequest | undefined;
  /**
   * Settles when there is a request of the run to take, or when `signal` aborts. It never rejects and leaves no waiter
   * and no listener behind, whichever of the two happens.
   */
  whenPending(runId: string, signal: AbortSignal): Promise<void>;
  /** Gives the answer of Claude Code to the request that waits for it. It does not throw. */
  record(requestId: string, response: AiAnalysisResponse): RecordOutcome;
}

/** What the kernel (through the fulfiller) and Claude Code (through the tools) share: one object, two small sides. */
export type RequestQueue = McpRequestQueue & RequestInbox;

/** How many closed requests are remembered, to tell "already answered" from "never asked". It keeps the memory bounded. */
const CLOSED_KEPT = 200;

interface Waiting {
  readonly request: AiAnalysisRequest;
  readonly resolve: (response: AiAnalysisResponse) => void;
}

interface Waiter {
  readonly runId: string;
  readonly wake: () => void;
}

/**
 * The queue of the requests that wait for Claude Code, in memory. There is one for the server, and one run goes at a
 * time, but the requests carry their run id, so a request of another run is never given for this one. The 10 minutes
 * that a request may wait are the fulfiller's: when it gives up it aborts the signal, and the request leaves the queue.
 */
export function createRequestQueue(): RequestQueue {
  const waiting = new Map<string, Waiting>(); // in the order they came
  const closed = new Map<string, "recorded" | "expired">();
  const waiters = new Set<Waiter>();

  const close = (requestId: string, how: "recorded" | "expired"): void => {
    closed.set(requestId, how);
    if (closed.size > CLOSED_KEPT) {
      const oldest = closed.keys().next();
      if (!oldest.done) closed.delete(oldest.value);
    }
  };

  const oldestOf = (runId: string): AiAnalysisRequest | undefined => {
    for (const entry of waiting.values()) {
      if (entry.request.runId === runId) return entry.request;
    }
    return undefined;
  };

  return {
    submit(request, signal: AbortSignalLike) {
      return new Promise<AiAnalysisResponse>((resolve, reject) => {
        const cancelled = (): FlawDotError =>
          new FlawDotError("CANCELLED", "The analysis was cancelled.");
        if (signal.aborted) {
          reject(cancelled());
          return;
        }
        // Two requests under one id would answer the first from the second: the second is refused, the first stays.
        if (waiting.has(request.requestId)) {
          reject(new FlawDotError("INTERNAL", "A request with this id is already waiting."));
          return;
        }
        // An id that was answered or expired is free again: a capture that is made again asks the same questions.
        closed.delete(request.requestId);
        const onAbort = (): void => {
          if (waiting.delete(request.requestId)) close(request.requestId, "expired");
          reject(cancelled());
        };
        signal.addEventListener("abort", onAbort, { once: true });
        waiting.set(request.requestId, {
          request,
          resolve: (response) => {
            signal.removeEventListener("abort", onAbort);
            resolve(response);
          },
        });
        for (const waiter of [...waiters]) {
          if (waiter.runId === request.runId) waiter.wake();
        }
      });
    },

    peek: oldestOf,

    whenPending(runId, signal) {
      if (signal.aborted || oldestOf(runId) !== undefined) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const waiter: Waiter = {
          runId,
          wake: () => {
            waiters.delete(waiter);
            signal.removeEventListener("abort", waiter.wake);
            resolve();
          },
        };
        waiters.add(waiter);
        signal.addEventListener("abort", waiter.wake, { once: true });
      });
    },

    record(requestId, response) {
      const entry = waiting.get(requestId);
      if (entry === undefined) {
        const how = closed.get(requestId);
        if (how === "recorded") return { ok: false, reason: "already_recorded" };
        return { ok: false, reason: how === "expired" ? "expired" : "unknown_request" };
      }
      const validMarks = entry.request.elements.map((element) => element.mark as number);
      const unknown = response.findings.flatMap((finding) =>
        finding.mark !== null && !validMarks.includes(finding.mark) ? [finding.mark as number] : [],
      );
      if (unknown.length > 0) {
        return { ok: false, reason: "unknown_marks", marks: [...new Set(unknown)], validMarks };
      }
      waiting.delete(requestId);
      close(requestId, "recorded");
      entry.resolve(response);
      const ignored = droppedInAnswer(response, validMarks);
      return {
        ok: true,
        recorded: response.findings.length,
        ...(ignored.length > 0 ? { ignored } : {}),
      };
    },
  };
}
