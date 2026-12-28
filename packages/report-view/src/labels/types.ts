import type { Band, Category, Severity } from "@flawdot/core-model";

/**
 * The texts of the report in one language. The texts of the problems themselves (title, why, fix) are already written in
 * the language of the report by the analyzers; these are the words around them. Templates use `{name}` placeholders.
 */
export interface Labels {
  severity: Record<Severity, string>;
  category: Record<Category, string>;
  band: Record<Band, string>;
  source: { rule: string; ai: string };
  /** `{pct}` is a whole percent. */
  confidence: string;
  finding: {
    why: string;
    fix: string;
    evidence: string;
    principle: string;
    element: string;
    /** `{n}` elements. */
    elements: string;
    /** `{n}` similar elements. */
    similar: string;
    /** The badge of a problem of the whole page, which has no circle. */
    page: string;
    newBadge: string;
    stillOpenBadge: string;
    fixedBadge: string;
    ignoredBadge: string;
  };
  scores: {
    total: string;
    notAnalyzed: string;
    notApplicable: string;
    /** `{new}`, `{stillOpen}` and `{fixed}` are counts. */
    compared: string;
  };
  plate: {
    group: string;
    /** The mark of a problem that is not drawn. `{n}`, `{severity}` and `{title}` are filled. */
    markNamed: string;
    legend: string;
  };
}
