import { AI_AXE_EQUIVALENTS, type Finding } from "@flawdot/core-model";

/**
 * Drops the finding of the AI that a rule of axe already made on the same element: the rule is "Verified", so it wins.
 * "The same element" is the same mark, which both sides take from the capture. A problem of the whole page has no
 * mark and is never dropped, and neither is a key that is not in the table (`other:<slug>` included). An axe finding
 * that the user ignored still drops the duplicate, or ignoring the one would bring the other back. The order stays.
 */
export function dedupeAiAgainstRules(findings: readonly Finding[]): {
  kept: Finding[];
  dropped: Finding[];
} {
  const rulesByMark = new Map<number, Set<string>>();
  for (const finding of findings) {
    if (finding.source.kind === "rule" && finding.location.kind === "element") {
      const ids = rulesByMark.get(finding.location.mark) ?? new Set<string>();
      ids.add(finding.source.ruleId);
      rulesByMark.set(finding.location.mark, ids);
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
