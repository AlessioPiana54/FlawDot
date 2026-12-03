import type { Severity } from "@flawdot/core-model";
import type { AxeImpact } from "./axe-results.js";

/** The tag that axe puts on a rule that is advice and not the failure of a criterion. */
export const BEST_PRACTICE_TAG = "best-practice";

/** What severityOf needs of a violation: `ParsedViolation` has it. */
export interface SeverityInput {
  readonly id: string;
  readonly impact: AxeImpact | null;
  readonly tags: readonly string[];
}

/** The severity of a FlawDot finding for an axe impact (decided in the spec; ask before changing it). */
const SEVERITY_OF_IMPACT: Readonly<Record<AxeImpact, Severity>> = {
  critical: "critical",
  serious: "critical",
  moderate: "medium",
  minor: "low",
};

/**
 * Rules that FlawDot weighs on its own, whatever axe says (decided at the checkpoint M2, 2026-12-03; ask before adding
 * one). A Map and not an object: the id comes from the axe run of the page, and `"constructor"` must not find a function.
 */
const SEVERITY_OF_RULE: ReadonlyMap<string, Severity> = new Map([
  // WCAG 2.5.8: a small target is a real barrier, but it does not block like a missing name, which axe also calls serious.
  ["target-size", "medium"],
]);

/**
 * The severity of a violation: a rule of the table first, then a best practice (low: it is advice, and a page that
 * follows every criterion still has them), then the impact of axe. A violation always has an impact, but a result
 * without one must not stop the analysis: medium is the middle.
 */
export function severityOf({ id, impact, tags }: SeverityInput): Severity {
  const own = SEVERITY_OF_RULE.get(id);
  if (own !== undefined) return own;
  if (tags.includes(BEST_PRACTICE_TAG)) return "low";
  return impact === null ? "medium" : SEVERITY_OF_IMPACT[impact];
}
