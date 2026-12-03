import { findingDraftSchema, type FindingDraft } from "@flawdot/core-model";

export interface DraftOptions {
  mark?: number | null;
  ruleKey?: string;
  confidence?: number;
  title?: string;
  kind?: "ai" | "rule";
}

/** A draft of the AI on the element `mark` (or on the whole page when `mark` is null). */
export function draft({
  mark = 1,
  ruleKey = "weak-hierarchy",
  confidence = 0.7,
  title = "A",
  kind = "ai",
}: DraftOptions = {}): FindingDraft {
  return findingDraftSchema.parse({
    category: "ui",
    severity: "medium",
    ruleKey,
    title,
    explanation: "Why it matters.",
    fix: "How to fix it.",
    evidence: null,
    principle: { code: null, label: "Hierarchy" },
    source:
      kind === "ai"
        ? { kind: "ai", confidence, model: "claude-code" }
        : { kind: "rule", engine: "axe-core", ruleId: "image-alt" },
    location:
      mark === null
        ? { kind: "page" }
        : {
            kind: "element",
            mark,
            selector: `#e${String(mark)}`,
            box: { x: 0, y: 0, width: 1, height: 1 },
            count: 1,
          },
  });
}
