import { useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import type { ViewportName } from "@flawdot/core-model";
import { ApiError, type ApiClient } from "../../api-client.js";
import { axes, seedProgress, spentUsd, summarize, type Cell } from "./progress.js";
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

const pagesCount = (count: number): string => `${String(count)} ${count === 1 ? "page" : "pages"}`;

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
  /** What the estimate said, and when the run was started: only the screen that started the run knows them. */
  readonly minutes?: number;
  readonly costUsd?: number | null;
  readonly startedAt?: number;
}

const hostOf = (url: string | undefined): string => {
  if (url === undefined) return "your site";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

const CLOCK = new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", hour12: false });

function Alert() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4 3 20h18L12 4ZM12 10v4M12 17v.5" />
    </svg>
  );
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
  // The cost is told only for a run that has a price: with the key of the person. Before the first capture is done it is nothing yet.
  const spent = spentUsd(progress);
  const priced = spent !== null || (handoff.costUsd !== null && handoff.costUsd !== undefined);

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

  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <section aria-labelledby="running-title">
      <h1 id="running-title">
        {finished === null ? `Analyzing ${hostOf(pages[0])}` : "Analysis ended"}
      </h1>
      <p className="meta">
        {pagesCount(pages.length)} · {viewports.map((name) => VIEWPORT_LABEL[name]).join(" + ")}
        {handoff.startedAt === undefined
          ? ""
          : ` · started ${CLOCK.format(new Date(handoff.startedAt))}`}
      </p>

      <div className="panel run-progress">
        <p className="nums">
          <span aria-hidden="true">
            <b>{done}</b> of <b>{total}</b> captures done
          </span>
          {handoff.minutes === undefined && !priced ? null : (
            <span>
              {handoff.minutes === undefined
                ? ""
                : `about ${String(handoff.minutes)} min estimated`}
              {handoff.minutes !== undefined && priced ? " · " : ""}
              {priced ? `$${(spent ?? 0).toFixed(2)} API cost so far` : ""}
            </span>
          )}
        </p>
        <div
          className="bar"
          role="progressbar"
          aria-labelledby="running-title"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <i style={{ width: `${String(percent)}%` }} />
        </div>
      </div>

      <p
        className={finished === null ? "visually-hidden" : undefined}
        role="status"
        aria-live="polite"
      >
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
          <caption>Captures by page and viewport</caption>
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
                          <span className="cell">
                            {current.phase === "failed" ? (
                              <Alert />
                            ) : (
                              <span
                                className={`state${current.phase === "done" ? " done" : current.phase === "waiting" ? "" : " working"}`}
                                aria-hidden="true"
                              />
                            )}
                            <span className={current.phase === "failed" ? "failed" : undefined}>
                              {PHASE_LABEL[current.phase]}
                              {current.phase === "done" && current.findings !== null
                                ? ` · ${String(current.findings)} ${current.findings === 1 ? "problem" : "problems"}`
                                : ""}
                            </span>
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
                          {current.phase === "done" ? (
                            <Link
                              className="view"
                              to={`/runs/${id}?page=${String(pages.indexOf(url) * viewports.length + viewports.indexOf(viewport))}`}
                            >
                              View
                              <span className="visually-hidden">
                                {" "}
                                {url}, {VIEWPORT_LABEL[viewport]}
                              </span>
                            </Link>
                          ) : null}
                          {current.phase === "failed" && finished !== null ? (
                            <button
                              type="button"
                              className="link"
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

      <p className="phases">
        Each capture goes through Capture → Rules (axe-core) → AI review → Done. A failed capture
        does not stop the others.
      </p>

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
          <div className="run-foot">
            <button
              type="button"
              className="quiet"
              onClick={() => {
                setAsking(true);
              }}
            >
              Cancel
            </button>
          </div>
        )
      ) : (
        <div className="run-foot">
          <Link className="button" to={`/runs/${id}`}>
            Open the report
          </Link>
        </div>
      )}
    </section>
  );
}
