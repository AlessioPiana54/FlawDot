import { useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import type { ViewportName } from "@flawdot/core-model";
import { ApiError, type ApiClient } from "../../api-client.js";
import { axes, seedProgress, summarize, type Cell } from "./progress.js";
import { useRunEvents, type EventSourceLike } from "./use-run-events.js";

const VIEWPORT_LABEL: Record<ViewportName, string> = {
  desktop: "Desktop",
  tablet: "Tablet",
  mobile: "Mobile",
};

const PHASE_LABEL = {
  waiting: "Waiting",
  capture: "Capturing",
  rules: "Checking the rules",
  ai: "Asking the AI",
  done: "Done",
  failed: "Failed",
} as const;

const ENDED = {
  completed: "The analysis is finished.",
  cancelled: "The analysis was stopped. What was captured is kept.",
  partial: "The analysis is finished, but some captures failed.",
} as const;

/** What the person should know first when the key or the service is the reason: it is the same for every page. */
function keyProblem(cells: readonly Cell[]): string | null {
  const failure = cells.find(
    (cell) => cell.error?.code === "AI_AUTH" || cell.error?.code === "AI_RATE_LIMIT",
  );
  if (failure?.error === null || failure === undefined) return null;
  return failure.error.code === "AI_AUTH"
    ? `${failure.error.message} Check the key in Settings.`
    : `${failure.error.message} The pages that failed can be tried again in a moment.`;
}

/** The state that the first screen leaves for this one, so that the table has its rows before the first event. */
interface Handoff {
  readonly pages?: readonly string[];
  readonly viewports?: readonly ViewportName[];
}

/**
 * The progress of an analysis: one row for each page and one column for each viewport, and only the cells change. A cell says
 * its state in words, never by color alone; the summary is a polite live region, so a screen reader hears the count and not
 * every step. A capture that failed can be tried again without stopping the others, and the whole analysis can be stopped
 * after a second click that says what happens to what was captured.
 */
export function Running({
  api,
  createSource,
}: {
  api: ApiClient;
  createSource?: (url: string) => EventSourceLike;
}) {
  const { id = "" } = useParams();
  const handoff = (useLocation().state ?? {}) as Handoff;
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { progress, connection } = useRunEvents(id, {
    seed: seedProgress(handoff.pages, handoff.viewports),
    attempt,
    ...(createSource === undefined ? {} : { createSource }),
  });
  const { pages, viewports } = axes(progress);
  const { done, failed, total } = summarize(progress);
  const finished = progress.finished;
  const cell = (url: string, viewport: ViewportName): Cell | undefined =>
    progress.cells.find((candidate) => candidate.url === url && candidate.viewport === viewport);
  const aboutKey = keyProblem(progress.cells);

  async function retry(url: string, viewport: ViewportName): Promise<void> {
    setProblem(null);
    try {
      await api.retry(id, url, viewport);
      setAttempt((current) => current + 1);
    } catch (error) {
      setProblem(
        error instanceof ApiError ? error.message : "That capture could not be tried again.",
      );
    }
  }

  async function stop(): Promise<void> {
    setAsking(false);
    setProblem(null);
    try {
      await api.cancel(id);
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "The analysis could not be stopped.");
    }
  }

  return (
    <section aria-labelledby="running-title">
      <h1 id="running-title">{finished === null ? "The analysis is running" : "Analysis ended"}</h1>

      <p role="status" aria-live="polite">
        {finished === null
          ? `${String(done)} of ${String(total)} captures done${failed > 0 ? `, ${String(failed)} failed` : ""}.`
          : ENDED[finished]}
      </p>
      {connection === "reconnecting" && finished === null ? (
        <p role="status">The connection was lost. FlawDot is trying again…</p>
      ) : null}
      {connection === "closed" && finished === null ? (
        <p role="alert">FlawDot stopped. Run `npx flawdot` again.</p>
      ) : null}
      {aboutKey === null ? null : <p role="alert">{aboutKey}</p>}
      {problem === null ? null : <p role="alert">{problem}</p>}

      {pages.length === 0 ? (
        <p>Waiting for the first page…</p>
      ) : (
        <table className="progress">
          <caption>Progress by page and viewport</caption>
          <thead>
            <tr>
              <th scope="col">Page</th>
              {viewports.map((viewport) => (
                <th key={viewport} scope="col">
                  {VIEWPORT_LABEL[viewport]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pages.map((url) => (
              <tr key={url}>
                <th scope="row">{url}</th>
                {viewports.map((viewport) => {
                  const current = cell(url, viewport);
                  return (
                    <td key={viewport}>
                      {current === undefined ? (
                        "—"
                      ) : (
                        <>
                          <span>
                            {PHASE_LABEL[current.phase]}
                            {current.phase === "done" && current.findings !== null
                              ? ` · ${String(current.findings)} ${current.findings === 1 ? "problem" : "problems"}`
                              : ""}
                          </span>
                          {current.error === null ? null : (
                            <span className="why"> {current.error.message}</span>
                          )}
                          {current.analysisFailures.length === 0 ? null : (
                            <span className="why">
                              {" "}
                              Not checked by: {current.analysisFailures.join(", ")}.
                            </span>
                          )}
                          {current.phase === "failed" && finished !== null ? (
                            <button
                              type="button"
                              className="quiet"
                              onClick={() => void retry(url, viewport)}
                            >
                              Retry
                              <span className="visually-hidden">
                                {" "}
                                {url}, {VIEWPORT_LABEL[viewport]}
                              </span>
                            </button>
                          ) : null}
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {finished === null ? (
        asking ? (
          <div className="actions" role="group" aria-label="Stop the analysis">
            <p>Stop now? What was already captured is kept, and you can open the report.</p>
            <button type="button" onClick={() => void stop()}>
              Yes, stop
            </button>
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setAsking(false);
              }}
            >
              Keep going
            </button>
          </div>
        ) : (
          <div className="actions">
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setAsking(true);
              }}
            >
              Cancel analysis
            </button>
          </div>
        )
      ) : (
        <div className="actions">
          <Link className="button" to={`/runs/${id}`}>
            Open the report
          </Link>
        </div>
      )}
    </section>
  );
}
