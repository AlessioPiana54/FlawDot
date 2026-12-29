import { useEffect, useRef, useState } from "react";
import { Link, useLoaderData, useRevalidator, useSearchParams } from "react-router";
import {
  CATEGORIES,
  SEVERITIES,
  type Category,
  type FindingId,
  type ReportData,
  type Severity,
} from "@flawdot/core-model";
import { FindingList, Legend, Plate, Scores, labelsFor } from "@flawdot/report-view";
import { fixPrompt, hostOf, pageLabel } from "@flawdot/report-view/model";
import { ApiError, type ApiClient } from "../../api-client.js";
import { withPageSecret } from "../../page-secret.js";

const FORMATS = [
  { id: "pdf", label: "PDF" },
  { id: "markdown", label: "Markdown with prompts" },
  { id: "png", label: "Annotated pictures" },
] as const;

/** The captures of the report grouped by page, in the order of the report; `at` is the place of each one in it. */
function pagesOf(
  pages: ReportData["pages"],
): { url: string; items: { entry: ReportData["pages"][number]; at: number }[] }[] {
  const groups: { url: string; items: { entry: ReportData["pages"][number]; at: number }[] }[] = [];
  pages.forEach((entry, at) => {
    const group = groups.find((one) => one.url === entry.url);
    if (group === undefined) groups.push({ url: entry.url, items: [{ entry, at }] });
    else group.items.push({ entry, at });
  });
  return groups;
}

const SOURCES = ["rule", "ai"] as const;

const PILLS = [
  { id: "all", label: "All" },
  { id: "still_open", label: "Still open" },
  { id: "new", label: "New" },
  { id: "fixed", label: "Fixed" },
] as const;
const COMPARISONS = ["new", "still_open", "fixed"] as const;
const REASONS = [
  { id: "false_positive", label: "It is a false positive" },
  { id: "not_a_problem", label: "It is not a problem for me" },
] as const;

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

const isOf = <T extends string>(values: readonly T[], value: string | null): value is T =>
  value !== null && (values as readonly string[]).includes(value);

/**
 * The report of an analysis. What a person chose (the page, the problem, the filters) is in the address, so the page can be
 * reloaded or sent and opens on the same problem. The picture and the list are the components of the printed report, so they
 * say the same numbers and draw the same circles; the circle and the card of a problem select each other.
 */
export function Report({ api }: { api: ApiClient }) {
  const report = useLoaderData() as ReportData;
  const revalidator = useRevalidator();
  const [params, setParams] = useSearchParams();
  const [note, setNote] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [reason, setReason] = useState<(typeof REASONS)[number]["id"]>("false_positive");
  const [exported, setExported] = useState<
    { name: string; url: string; mediaType: string }[] | null
  >(null);
  const labels = labelsFor(report.run.language);

  const firstDone = Math.max(
    0,
    report.pages.findIndex((entry) => entry.status === "done"),
  );
  const asked = Number(params.get("page") ?? firstDone);
  const index =
    Number.isInteger(asked) && asked >= 0 && asked < report.pages.length ? asked : firstDone;
  const page = report.pages[index];

  // A long list shows the page that is open: it is brought to the middle of the box, and the page itself does not move.
  useEffect(() => {
    const list = listRef.current;
    const open = list?.querySelector<HTMLElement>('[aria-current="true"]')?.closest("li");
    if (list === null || open === null || open === undefined) return;
    list.scrollTop = Math.max(0, open.offsetTop - list.clientHeight / 2 + open.offsetHeight / 2);
  }, [index]);
  const category = isOf<Category>(CATEGORIES, params.get("cat")) ? params.get("cat") : null;
  const severity = isOf<Severity>(SEVERITIES, params.get("sev")) ? params.get("sev") : null;
  const source = isOf<(typeof SOURCES)[number]>(SOURCES, params.get("src"))
    ? params.get("src")
    : null;
  const comparison = isOf<(typeof COMPARISONS)[number]>(COMPARISONS, params.get("cmp"))
    ? params.get("cmp")
    : null;
  const selected = params.get("finding") as FindingId | null;

  function change(next: Record<string, string | null>): void {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        for (const [key, value] of Object.entries(next)) {
          if (value === null) copy.delete(key);
          else copy.set(key, value);
        }
        return copy;
      },
      { replace: true },
    );
  }

  if (page === undefined) {
    return (
      <section aria-labelledby="report-title">
        <h1 id="report-title">Report</h1>
        <p>This analysis has no pages.</p>
      </section>
    );
  }

  // A filter shows part of the problems: the groups of a rule would count the ones that are hidden, so they are left out.
  const filtering =
    category !== null || severity !== null || source !== null || comparison !== null;
  const { groups: _groups, fixed: _fixed, ...withoutGroups } = page;
  const shown = filtering
    ? {
        ...withoutGroups,
        // The ones fixed since the last analysis are not in the list of the open ones: they have a pill of their own.
        ...(comparison === null || comparison === "fixed" ? { fixed: page.fixed } : {}),
        findings:
          comparison === "fixed"
            ? []
            : page.findings.filter(
                (entry) =>
                  (category === null || entry.finding.category === category) &&
                  (severity === null || entry.finding.severity === severity) &&
                  (source === null || entry.finding.source.kind === source) &&
                  (comparison === null || entry.comparison === comparison),
              ),
      }
    : page;

  async function ignore(id: FindingId): Promise<void> {
    const entry = page?.findings.find((candidate) => candidate.finding.id === id);
    if (entry === undefined) return;
    setProblem(null);
    try {
      // The same button brings an ignored problem back.
      await api.setFindingState(
        report.run.id,
        entry.finding.fingerprint,
        entry.ignored ? { kind: "open" } : { kind: "ignored", reason },
      );
      setNote(
        entry.ignored
          ? "Problem brought back."
          : "Problem ignored. It will not come back in this site.",
      );
      await revalidator.revalidate();
    } catch (error) {
      setProblem(messageOf(error, "That problem could not be ignored."));
    }
  }

  async function copy(id: FindingId): Promise<void> {
    const entry = page?.findings.find((candidate) => candidate.finding.id === id);
    if (entry === undefined || page === undefined) return;
    try {
      await navigator.clipboard.writeText(
        fixPrompt([entry], { url: page.url, viewport: page.viewport }, labels),
      );
      setNote("Prompt copied.");
    } catch {
      setProblem("The prompt could not be copied. Your browser did not allow it.");
    }
  }

  async function exportAs(format: (typeof FORMATS)[number]["id"]): Promise<void> {
    setProblem(null);
    try {
      const made = await api.exportRun(report.run.id, format);
      setExported(made.files);
      setNote(
        made.files.length === 0
          ? "Nothing could be written for this format."
          : `${String(made.files.length)} ${made.files.length === 1 ? "file" : "files"} ready.`,
      );
    } catch (error) {
      setProblem(messageOf(error, "The file could not be made."));
    }
  }

  return (
    <section aria-labelledby="report-title">
      <div className="report-head">
        <h1 id="report-title">Report for {hostOf(report)}</h1>
        <div className="actions">
          <Link className="button quiet" to="/">
            Re-run
          </Link>
          <a className="button" href="#export-title">
            Export
          </a>
        </div>
      </div>
      <div className="score-card">
        <Scores
          labels={labels}
          score={report.site.score}
          band={report.site.band}
          comparedWith={report.comparedWith}
        />
        <p>
          {String(report.site.pagesAnalyzed)} of {String(report.site.pagesTotal)} captures analyzed.
        </p>
      </div>

      {note === null ? null : <p role="status">{note}</p>}
      {problem === null ? null : <p role="alert">{problem}</p>}

      <nav aria-label="Pages of the report">
        {(() => {
          const groups = pagesOf(report.pages);
          const shown = groups.filter((group) =>
            pageLabel(group.url).toLowerCase().includes(find.trim().toLowerCase()),
          );
          return (
            <>
              <div className="page-tools">
                <p className="meta">
                  {String(groups.length)} {groups.length === 1 ? "page" : "pages"} ·{" "}
                  {String(report.pages.length)} {report.pages.length === 1 ? "capture" : "captures"}
                </p>
                {groups.length > 5 ? (
                  <label className="page-find">
                    <span className="visually-hidden">Find a page</span>
                    <input
                      type="search"
                      placeholder="Find a page…"
                      value={find}
                      onChange={(event) => {
                        setFind(event.target.value);
                      }}
                    />
                  </label>
                ) : null}
              </div>
              {/* One row for each page and, in it, one button for each viewport: a site of many pages stays readable, and
                  the list scrolls (and takes the focus, to be scrolled with the keyboard) when it is long. */}
              <ul className="page-list" tabIndex={0} ref={listRef}>
                {shown.map((group) => (
                  <li key={group.url}>
                    <span className="page-name" title={group.url}>
                      {pageLabel(group.url)}
                    </span>
                    <span className="page-views">
                      {group.items.map(({ entry, at }) => {
                        const problems = entry.findings.filter((one) => !one.ignored).length;
                        return (
                          <button
                            key={entry.viewport}
                            type="button"
                            className={at === index ? "" : "quiet"}
                            aria-current={at === index ? "true" : undefined}
                            onClick={() => {
                              change({ page: String(at), finding: null });
                            }}
                          >
                            <span className="visually-hidden">{pageLabel(group.url)} · </span>
                            {labels.viewport[entry.viewport]}{" "}
                            {entry.status === "done" ? (
                              <span className="count">
                                {String(problems)}
                                <span className="visually-hidden">
                                  {problems === 1 ? " problem" : " problems"}
                                </span>
                              </span>
                            ) : (
                              <span className="count off">
                                {entry.status === "failed" ? "!" : "—"}
                                <span className="visually-hidden">
                                  {entry.status === "failed" ? " failed" : " not analyzed"}
                                </span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </span>
                  </li>
                ))}
              </ul>
              {shown.length === 0 ? <p role="status">No page matches that.</p> : null}
            </>
          );
        })()}
      </nav>

      {page.status !== "done" ? (
        <p role="alert">
          {page.status === "failed"
            ? (page.error?.message ?? "This page could not be captured.")
            : "This page was not analyzed."}
        </p>
      ) : (
        <>
          <p>
            <strong>
              {labels.scores.total}: {page.score ?? "—"}
            </strong>
            {page.band === null ? "" : ` · ${labels.band[page.band]}`}
          </p>
          <ul className="category-scores">
            {CATEGORIES.map((name) => (
              <li key={name}>
                {labels.category[name]}{" "}
                <strong>
                  {page.categories[name] ??
                    (page.notApplicable?.includes(name) === true
                      ? labels.scores.notApplicable
                      : "—")}
                </strong>
              </li>
            ))}
          </ul>

          <div className="filters" role="group" aria-label="Filter the problems">
            <label>
              Category
              <select
                value={category ?? ""}
                onChange={(event) => {
                  change({ cat: event.target.value === "" ? null : event.target.value });
                }}
              >
                <option value="">All</option>
                {CATEGORIES.map((name) => (
                  <option key={name} value={name}>
                    {labels.category[name]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Severity
              <select
                value={severity ?? ""}
                onChange={(event) => {
                  change({ sev: event.target.value === "" ? null : event.target.value });
                }}
              >
                <option value="">All</option>
                {SEVERITIES.map((name) => (
                  <option key={name} value={name}>
                    {labels.severity[name]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Source
              <select
                value={source ?? ""}
                onChange={(event) => {
                  change({ src: event.target.value === "" ? null : event.target.value });
                }}
              >
                <option value="">All</option>
                <option value="rule">Verified</option>
                <option value="ai">AI suggestion</option>
              </select>
            </label>
            {report.comparedWith === undefined ? null : (
              <div className="pills" role="group" aria-label="Since the last analysis">
                {PILLS.map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    className="pill"
                    aria-pressed={(comparison ?? "all") === pill.id}
                    onClick={() => {
                      change({ cmp: pill.id === "all" ? null : pill.id });
                    }}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            )}
            <label>
              When I ignore a problem
              <select
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value as typeof reason);
                }}
              >
                {REASONS.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <h2>Problems</h2>
          <div className="report-columns">
            {page.screenshot === null ? null : (
              <div className="plate-column">
                <Plate
                  src={withPageSecret(`/api/files/${report.run.id}/screenshot-${String(index)}`)}
                  page={page}
                  findings={shown.findings
                    .filter((entry) => !entry.ignored)
                    .map((entry) => entry.finding)}
                  language={report.run.language}
                  labels={labels}
                  selectedId={selected}
                  onSelect={(id) => {
                    change({ finding: id });
                  }}
                />
                <Legend labels={labels} />
              </div>
            )}
            <FindingList
              page={shown}
              labels={labels}
              selectedId={selected}
              onSelect={(id) => {
                change({ finding: id });
              }}
              onIgnore={(id) => void ignore(id)}
              onCopyPrompt={(id) => void copy(id)}
            />
          </div>
        </>
      )}

      <section aria-labelledby="export-title" className="panel">
        <h2 id="export-title">Save the report</h2>
        <div className="actions">
          {FORMATS.map((format) => (
            <button
              key={format.id}
              type="button"
              className="quiet"
              onClick={() => void exportAs(format.id)}
            >
              {format.label}
            </button>
          ))}
        </div>
        {exported === null || exported.length === 0 ? null : (
          <ul>
            {exported.map((file) => (
              <li key={file.url}>
                <a href={withPageSecret(file.url)} download={file.name}>
                  {file.name}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
