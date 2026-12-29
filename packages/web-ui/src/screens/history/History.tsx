import { Link, useLoaderData, useSearchParams } from "react-router";
import type { Project, RunSummary } from "@flawdot/core-model";

export interface HistoryData {
  projects: Project[];
  /** The site that is shown, or `null` when nothing was analyzed yet. */
  projectId: string | null;
  page: number;
  runs: RunSummary[];
  hasMore: boolean;
}

const STATUS: Readonly<Record<RunSummary["status"], string>> = {
  completed: "Completed",
  partial: "Partial: some pages failed",
  cancelled: "Cancelled",
};
const BAND: Readonly<Record<string, string>> = {
  excellent: "Excellent",
  good: "Good",
  needs_work: "Needs work",
  critical: "Critical",
};

const when = (iso: string): string => `${iso.slice(0, 16).replace("T", " ")} UTC`;

/**
 * The analyses of a site, newest first, one page at a time. The site and the page are in the address. An analysis made by
 * Claude Code is here too, with the same numbers: it opens in the same report.
 */
export function History() {
  const data = useLoaderData() as HistoryData;
  const [, setParams] = useSearchParams();

  if (data.projects.length === 0) {
    return (
      <section aria-labelledby="history-title">
        <h1 id="history-title">History</h1>
        <p>No site was analyzed yet. Start with a new analysis.</p>
        <p>
          <Link to="/">New analysis</Link>
        </p>
      </section>
    );
  }

  const go = (next: Record<string, string>): void => {
    setParams(next);
  };

  return (
    <section aria-labelledby="history-title">
      <h1 id="history-title">History</h1>
      <label>
        Site
        <select
          value={data.projectId ?? ""}
          onChange={(event) => {
            go({ project: event.target.value });
          }}
        >
          {data.projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.origin}
            </option>
          ))}
        </select>
      </label>

      {data.runs.length === 0 ? (
        <p>This site has no finished analysis yet.</p>
      ) : (
        <table className="history">
          <caption className="visually-hidden">Analyses of this site, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Score</th>
              <th scope="col">Problems</th>
              <th scope="col">Pages</th>
              <th scope="col">Made with</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {data.runs.map((run) => (
              <tr key={run.runId}>
                <th scope="row">
                  <Link to={`/runs/${run.runId}`}>{when(run.startedAt)}</Link>
                </th>
                <td>
                  {run.score === null ? "—" : String(run.score)}
                  {run.band === null ? "" : ` · ${BAND[run.band] ?? run.band}`}
                </td>
                <td>{String(run.findings)}</td>
                <td>
                  {String(run.captures.done)} of {String(run.captures.total)}
                </td>
                <td>{run.entry === "mcp" ? "Claude Code" : "FlawDot app"}</td>
                <td>{STATUS[run.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <nav aria-label="Pages of the history" className="actions">
        <button
          type="button"
          className="quiet"
          disabled={data.page <= 1}
          onClick={() => {
            go({ project: data.projectId ?? "", page: String(data.page - 1) });
          }}
        >
          Newer
        </button>
        <button
          type="button"
          className="quiet"
          disabled={!data.hasMore}
          onClick={() => {
            go({ project: data.projectId ?? "", page: String(data.page + 1) });
          }}
        >
          Older
        </button>
      </nav>
    </section>
  );
}
