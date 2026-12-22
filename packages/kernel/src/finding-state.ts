import {
  FlawDotError,
  originOf,
  parseOrThrow,
  setFindingStateInputSchema,
  type Annotator,
  type CaptureOutcome,
  type Clock,
  type Finding,
  type FindingState,
  type FlawDotErrorShape,
  type ReportData,
  type Run,
  type RunId,
  type SetFindingStateInput,
  type ViewportName,
} from "@flawdot/core-model";
import { toErrorShape } from "./errors.js";
import { keptFindings } from "./kept-findings.js";
import { loadReport } from "./load-report.js";
import { isIgnored, numberVisible } from "./number-visible.js";
import type { RunRepositories } from "./run.js";

export interface FindingStateDeps {
  readonly repos: RunRepositories;
  readonly annotator: Annotator;
  readonly clock: Clock;
  /** Whether a run, or a capture made again, is going on in this kernel: its numbers and pictures are not touched. */
  readonly isActive?: (runId: RunId) => boolean;
}

/** A picture that could not be drawn again. The state and the numbers are saved all the same. */
export interface RedrawFailure {
  readonly runId: RunId;
  readonly url: string;
  readonly viewport: ViewportName;
  readonly error: FlawDotErrorShape;
}

export interface SetFindingStateResult {
  /** The report of the run that was named, with the new numbers. */
  readonly report: ReportData;
  /** Empty when every picture was drawn. Calling again with the same input draws them again. */
  readonly redrawFailed: readonly RedrawFailure[];
}

/**
 * Gives the saved findings of a run their new numbers and draws again the pictures of the pages that have the problem
 * that changed. The pages are found by the fingerprint and not by what changed, so a call that follows one that failed
 * halfway (the numbers saved and the picture not) still draws the picture. A page that fails to draw does not stop the
 * others.
 */
async function renumberAndRedraw(
  deps: FindingStateDeps,
  run: Run,
  saved: readonly Finding[],
  states: ReadonlyMap<string, FindingState>,
  fingerprint: string,
): Promise<RedrawFailure[]> {
  const { all } = numberVisible(saved, states);
  const changed = all.filter((finding, index) => finding.number !== saved[index]?.number);
  if (changed.length > 0) await deps.repos.findings.saveAll(changed);

  const affected = saved.filter((finding) => finding.fingerprint === fingerprint);
  const failures: RedrawFailure[] = [];
  let pathsChanged = false;
  const captures: CaptureOutcome[] = [];
  for (const outcome of run.captures ?? []) {
    captures.push(outcome);
    if (outcome.status !== "done") continue;
    const { url, viewport: viewportName } = outcome;
    if (!affected.some((f) => f.pageUrl === url && f.viewport === viewportName)) continue;
    const page = run.pages.find((candidate) => candidate.url === url);
    const viewport = run.viewports.find((candidate) => candidate.name === viewportName);
    if (page === undefined || viewport === undefined) continue; // a run that does not say what it captured
    const visible = all.filter(
      (finding) =>
        finding.pageUrl === url && finding.viewport === viewportName && !isIgnored(finding, states),
    );
    try {
      const { path } = await deps.annotator.annotate(
        { runId: run.id, page, viewport, screenshot: outcome.screenshot },
        visible,
        { language: run.language },
      );
      if (path !== outcome.annotatedPath) {
        // A picture that failed when the page was captured has no path in the run: now it has one.
        captures[captures.length - 1] = { ...outcome, annotatedPath: path };
        pathsChanged = true;
      }
    } catch (error) {
      failures.push({
        runId: run.id,
        url,
        viewport: viewportName,
        error: toErrorShape(
          error,
          `The picture with the circles of ${originOf(url)} could not be drawn.`,
        ),
      });
    }
  }
  if (pathsChanged) await deps.repos.runs.save({ ...run, captures });
  return failures;
}

/**
 * Ignores a problem, or brings it back. The state is tied to the project and the fingerprint, so it holds for the runs
 * to come and for every report that is built (the report reads it, and the scores follow). What is saved in a run, the
 * circle numbers and the picture, is made again for the run that is named, and with `scope: "all"` for every finished
 * run of the project that has the problem; the other runs show it ignored in their report all the same, and keep their
 * old numbers and picture until then.
 *
 * The order is the state, then the numbers, then the pictures. The state is what counts: a crash after it leaves the
 * numbers and pictures old, and calling again does them. A picture that cannot be drawn is told in `redrawFailed`; it
 * does not fail the call, because the ignore itself worked.
 */
export async function setFindingState(
  deps: FindingStateDeps,
  candidate: SetFindingStateInput,
): Promise<SetFindingStateResult> {
  const input = parseOrThrow(setFindingStateInputSchema, candidate, {
    what: "change of a problem",
  });
  const run = await deps.repos.runs.get(input.runId);
  if (run.status === "running" || deps.isActive?.(run.id) === true) {
    throw new FlawDotError(
      "INVALID_INPUT",
      "The analysis is still running: try again when it is over.",
    );
  }
  const own = keptFindings(run, await deps.repos.findings.byRun(run.id));
  if (!own.some((finding) => finding.fingerprint === input.fingerprint)) {
    throw new FlawDotError("INVALID_INPUT", "No such problem in this run.");
  }

  const state: FindingState =
    input.change.kind === "open"
      ? { kind: "open" }
      : {
          kind: "ignored",
          reason: input.change.reason,
          at: deps.clock.now().toISOString(),
        };
  await deps.repos.findings.setState(run.projectId, input.fingerprint, state);
  const states = await deps.repos.findings.states(run.projectId);

  const targets: { run: Run; findings: readonly Finding[] }[] = [{ run, findings: own }];
  if (input.scope === "all") {
    for (const other of await deps.repos.runs.list(run.projectId)) {
      if (other.id === run.id || other.status === "running" || deps.isActive?.(other.id) === true) {
        continue;
      }
      const findings = keptFindings(other, await deps.repos.findings.byRun(other.id));
      if (findings.some((finding) => finding.fingerprint === input.fingerprint)) {
        targets.push({ run: other, findings });
      }
    }
  }

  const redrawFailed: RedrawFailure[] = [];
  for (const target of targets) {
    redrawFailed.push(
      ...(await renumberAndRedraw(deps, target.run, target.findings, states, input.fingerprint)),
    );
  }
  return { report: await loadReport(deps.repos, run.id), redrawFailed };
}
