import type { RunHandle } from "@flawdot/kernel";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";

const KEEP_ALIVE_MS = 15_000;

/** The id of the last event that a browser got, as it sends it back (`Last-Event-ID`); anything else is "none". */
function lastSeen(header: string | undefined): number {
  return header !== undefined && /^\d{1,9}$/.test(header) ? Number(header) : -1;
}

/**
 * The events of a run as a stream of server-sent events. The handle gives every event from the first to whoever reads, so
 * a browser that was cut off and comes back with `Last-Event-ID: n` gets the events after the n-th, the same ones in the
 * same order. The id of an event is its place in the run. The stream ends after the last event, and a line of comment
 * every 15 seconds keeps a quiet run from being closed by the browser.
 */
export function streamRunEvents(
  c: Context,
  handle: RunHandle,
  lastEventId: string | undefined,
): Response {
  const after = lastSeen(lastEventId);
  return streamSSE(c, async (stream) => {
    const events = handle.events[Symbol.asyncIterator]();
    let closed = false;
    let hangUp: () => void = () => undefined;
    const hungUp = new Promise<{ done: true; value: undefined }>((resolve) => {
      hangUp = () => resolve({ done: true, value: undefined });
    });
    const beat = setInterval(() => {
      void stream.write(": keep-alive\n\n").catch(() => undefined);
    }, KEEP_ALIVE_MS);
    stream.onAbort(() => {
      closed = true;
      clearInterval(beat);
      // The reader may be waiting for an event that comes in minutes: the wait is ended here, not by the next event.
      hangUp();
      void events.return?.();
    });
    try {
      let index = -1;
      for (;;) {
        const next = await Promise.race([events.next(), hungUp]);
        if (next.done === true || closed) break;
        index += 1;
        if (index <= after) continue;
        await stream.writeSSE({
          id: String(index),
          event: next.value.type,
          data: JSON.stringify(next.value),
        });
      }
    } finally {
      clearInterval(beat);
    }
  });
}
