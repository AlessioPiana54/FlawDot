import type { Finding, FindingId, FindingState, Run } from "@flawdot/core-model";
import { byNumberThenId, isIgnored } from "./number-visible.js";

export interface RunFindings {
  readonly run: Run;
  readonly findings: readonly Finding[];
}

export interface RunComparison {
  /** `new` or `still_open`, by finding id. A problem with no entry could not be compared. */
  readonly labels: ReadonlyMap<FindingId, "new" | "still_open">;
  /** The problems of the earlier run that are gone, in the order of their old circle numbers. */
  readonly fixed: readonly Finding[];
  /** In occurrences, not in distinct problems. */
  readonly counts: { readonly new: number; readonly stillOpen: number; readonly fixed: number };
}

/** The template, viewport and category of a problem: what a fingerprint stands for, apart from the rule and the element. */
const scopeOf = (finding: Pick<Finding, "templateKey" | "viewport" | "category">): string =>
  `${finding.templateKey}\0${finding.viewport}\0${finding.category}`;

/**
 * What a run looked at: each template, viewport and category that one of its captures finished. A page that failed or
 * was never reached, and a category that no analyzer finished, is not in it, so it can neither show a problem as fixed
 * nor as new. A run saved before its outcomes were kept has nothing in it.
 */
function lookedAt(run: Run): Set<string> {
  const templates = new Map(run.pages.map((page) => [page.url, page.templateKey]));
  const scopes = new Set<string>();
  for (const outcome of run.captures ?? []) {
    const templateKey = templates.get(outcome.url);
    if (outcome.status !== "done" || templateKey === undefined) continue;
    for (const category of outcome.analyzed) {
      scopes.add(scopeOf({ templateKey, viewport: outcome.viewport, category }));
    }
  }
  return scopes;
}

function groupByFingerprint(findings: readonly Finding[]): Map<string, Finding[]> {
  const groups = new Map<string, Finding[]>();
  for (const finding of [...findings].sort(byNumberThenId)) {
    const group = groups.get(finding.fingerprint);
    if (group === undefined) groups.set(finding.fingerprint, [finding]);
    else group.push(finding);
  }
  return groups;
}

/**
 * Compares a run with the last completed run of the project, by fingerprint and by occurrences: two elements can have
 * the same fingerprint, so "two before and one now" is one still open and one fixed. Only what both runs looked at is
 * compared, and an ignored problem is left out on both sides (the ignore holds for the fingerprint).
 */
export function compareRuns(input: {
  readonly current: RunFindings;
  readonly previous: RunFindings;
  readonly states: ReadonlyMap<string, FindingState>;
}): RunComparison {
  const { current, previous, states } = input;
  const seenNow = lookedAt(current.run);
  const seenBefore = lookedAt(previous.run);
  const comparable = (finding: Finding): boolean => {
    const scope = scopeOf(finding);
    return seenNow.has(scope) && seenBefore.has(scope) && !isIgnored(finding, states);
  };

  const now = groupByFingerprint(current.findings.filter(comparable));
  const before = groupByFingerprint(previous.findings.filter(comparable));

  const labels = new Map<FindingId, "new" | "still_open">();
  let stillOpen = 0;
  let added = 0;
  for (const [fingerprint, group] of now) {
    const kept = Math.min(group.length, before.get(fingerprint)?.length ?? 0);
    group.forEach((finding, index) => {
      labels.set(finding.id, index < kept ? "still_open" : "new");
    });
    stillOpen += kept;
    added += group.length - kept;
  }

  const fixed: Finding[] = [];
  for (const [fingerprint, group] of before) {
    fixed.push(...group.slice(now.get(fingerprint)?.length ?? 0));
  }
  fixed.sort(byNumberThenId);

  return { labels, fixed, counts: { new: added, stillOpen, fixed: fixed.length } };
}
