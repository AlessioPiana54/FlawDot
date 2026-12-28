import type { Labels } from "./types.js";

export const en = {
  severity: { critical: "Critical", medium: "Medium", low: "Low" },
  category: { ui: "UI", ux: "UX", accessibility: "Accessibility", conversion: "Conversion" },
  band: { excellent: "Excellent", good: "Good", needs_work: "Needs work", critical: "Critical" },
  source: { rule: "Verified", ai: "AI suggestion" },
  confidence: "{pct}% confidence",
  finding: {
    why: "Why it matters",
    fix: "How to fix",
    evidence: "Evidence",
    principle: "Principle",
    element: "Element",
    elements: "{n} elements",
    similar: "{n} similar elements",
    page: "Whole page",
    newBadge: "New",
    stillOpenBadge: "Still open",
    fixedBadge: "Fixed",
    ignoredBadge: "Ignored",
  },
  scores: {
    total: "Score",
    notAnalyzed: "Not analyzed",
    notApplicable: "n/a",
    compared: "{new} new · {stillOpen} still open · {fixed} fixed",
  },
  plate: {
    group: "Problems marked on the screenshot",
    markNamed: "Problem {n}, {severity}: {title}",
    legend: "The size of the circle shows how serious the problem is",
  },
} satisfies Labels;
