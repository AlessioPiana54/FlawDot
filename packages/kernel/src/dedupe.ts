import { AI_AXE_EQUIVALENTS, type Finding } from "@flawdot/core-model";

/**
 * Drops the finding of the AI that a rule of axe already made on the same element: the rule is "Verified", so it wins.
 * "The same element" is the same mark, which both sides take from the capture. A problem of the whole page is never
 * dropped: it has no element to compare, and a rule of axe that lands on the page (no `<h1>`, an element that no mark
 * holds) is not the same problem as a suggestion about the page as a whole. A key that is not in the table
 * (`other:<slug>` included) is never dropped. An axe finding that the user ignored still drops the duplicate, or
 * ignoring the one would bring the other back. The order stays. The findings are of one page and one viewport.
 *
 * `offenders` are the rules of axe by mark that have no finding of their own: axe makes a finding for the first 10 marks
 * of a rule, and the others are only counted. They are as much a duplicate as the first ten, so they are read too.
 */
export function dedupeAiAgainstRules(
  findings: readonly Finding[],
  offenders: ReadonlyMap<number, ReadonlySet<string>> = new Map(),
): {
  kept: Finding[];
  dropped: Finding[];
} {
  const rulesByMark = new Map<number, Set<string>>();
  const add = (mark: number, ruleIds: Iterable<string>): void => {
    const ids = rulesByMark.get(mark) ?? new Set<string>();
    for (const id of ruleIds) ids.add(id);
    rulesByMark.set(mark, ids);
  };
  for (const [mark, ruleIds] of offenders) add(mark, ruleIds);
  for (const finding of findings) {
    if (finding.source.kind === "rule" && finding.location.kind === "element") {
      add(finding.location.mark, [finding.source.ruleId]);
    }
  }
  const kept: Finding[] = [];
  const dropped: Finding[] = [];
  for (const finding of findings) {
    const equivalents = AI_AXE_EQUIVALENTS.get(finding.ruleKey);
    const ids =
      finding.location.kind === "element" ? rulesByMark.get(finding.location.mark) : undefined;
    const duplicate =
      finding.source.kind === "ai" &&
      equivalents !== undefined &&
      ids !== undefined &&
      [...ids].some((id) => equivalents.has(id));
    (duplicate ? dropped : kept).push(finding);
  }
  return { kept, dropped };
}
