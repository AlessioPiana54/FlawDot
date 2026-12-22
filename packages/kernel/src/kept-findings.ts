import type { Finding, Run } from "@flawdot/core-model";

/**
 * The findings that belong to the captures a run really made. A run that is over and has its outcomes keeps only the
 * findings of the pairs that are done: a process that was slow when its run was closed as an orphan may save the findings
 * of a page after the closing, and they must not count in a run that says that page was never made. A run that is going,
 * or one that has no list of outcomes (an older run), keeps them all.
 */
export function keptFindings(run: Run, findings: readonly Finding[]): Finding[] {
  if (run.status === "running" || run.captures === undefined) return [...findings];
  const done = new Set(
    run.captures
      .filter((outcome) => outcome.status === "done")
      .map((outcome) => `${outcome.viewport} ${outcome.url}`),
  );
  return findings.filter((finding) => done.has(`${finding.viewport} ${finding.pageUrl}`));
}
