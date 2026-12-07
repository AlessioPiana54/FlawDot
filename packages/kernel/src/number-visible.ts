import { numberFindings, type Finding, type FindingState } from "@flawdot/core-model";

/** Whether the user has ignored the problem: all the findings with its fingerprint go together. */
export const isIgnored = (
  finding: Pick<Finding, "fingerprint">,
  states: ReadonlyMap<string, FindingState>,
): boolean => states.get(finding.fingerprint)?.kind === "ignored";

/** The order of the circle numbers; a problem with no number goes last; ids break a tie. */
export const byNumberThenId = (a: Finding, b: Finding): number => {
  if (a.number !== b.number) {
    if (a.number === null) return 1;
    if (b.number === null) return -1;
    return a.number - b.number;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

/**
 * Numbers the findings that count. An ignored problem has no circle and no number, and the others are numbered as if it
 * were not there: the circle 1 is always the first problem that the user sees. This is what the pipeline does for a new
 * page and what an ignore (or a reopen) does for a saved one, so the two cannot disagree.
 *
 * `all` has every finding in the order it was given (the ignored ones with `number: null`, so they keep nothing that is
 * stale); `visible` has the numbered ones, the ones that are drawn. The findings given are not changed.
 */
export function numberVisible(
  findings: readonly Finding[],
  states: ReadonlyMap<string, FindingState>,
): { all: Finding[]; visible: Finding[] } {
  const visible = numberFindings(findings.filter((finding) => !isIgnored(finding, states)));
  const byId = new Map(visible.map((finding) => [finding.id, finding]));
  const all = findings.map((finding) => byId.get(finding.id) ?? { ...finding, number: null });
  return { all, visible };
}
