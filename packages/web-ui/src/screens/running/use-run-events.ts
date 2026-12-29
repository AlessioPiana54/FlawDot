import { progressEventSchema } from "@flawdot/core-model";
import { useEffect, useReducer, useState } from "react";
import { withPageSecret } from "../../page-secret.js";
import { applyEvent, type Progress } from "./progress.js";

/** The part of `EventSource` that the hook uses, so that a test gives a fake one (jsdom has none). */
export interface EventSourceLike {
  addEventListener(type: string, listener: (event: { data: string }) => void): void;
  close(): void;
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  readonly readyState: number;
}

export type Connection = "connecting" | "live" | "reconnecting" | "closed";

/** The types of event that the server names (`event:` of each message): every one of the progress of a run. */
const TYPES = [
  "run_started",
  "phase",
  "capture_done",
  "capture_failed",
  "analysis_failed",
  "run_finished",
] as const;

const CLOSED = 2;

/**
 * The progress of a run, from its stream of events. The browser opens the stream again by itself when it is cut and says
 * where it was (`Last-Event-ID`), so the events that were missed come back in order. An event that does not follow the
 * schema is ignored. When the run says it is over, the stream is closed. `attempt` opens a new stream (after a capture was
 * asked again), which gives the events of that run from its first.
 */
export function useRunEvents(
  runId: string,
  options: { seed: Progress; attempt: number; createSource?: (url: string) => EventSourceLike },
): { progress: Progress; connection: Connection } {
  const [progress, dispatch] = useReducer(applyEvent, options.seed);
  const [connection, setConnection] = useState<Connection>("connecting");
  const { attempt, createSource } = options;

  useEffect(() => {
    const open =
      createSource ?? ((url: string) => new EventSource(url) as unknown as EventSourceLike);
    if (createSource === undefined && typeof EventSource === "undefined") {
      setConnection("closed");
      return;
    }
    const source = open(withPageSecret(`/api/runs/${runId}/events`));
    setConnection("connecting");
    source.onopen = () => {
      setConnection("live");
    };
    source.onerror = () => {
      // A source that is closed will not try again: the server answered with something that is not a stream.
      setConnection(source.readyState === CLOSED ? "closed" : "reconnecting");
    };
    for (const type of TYPES) {
      source.addEventListener(type, (message) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(message.data);
        } catch {
          return;
        }
        const event = progressEventSchema.safeParse(parsed);
        if (!event.success) return;
        setConnection("live");
        dispatch(event.data);
        if (event.data.type === "run_finished") {
          source.close();
          setConnection("closed");
        }
      });
    }
    return () => {
      source.close();
    };
  }, [runId, attempt, createSource]);

  return { progress, connection };
}
