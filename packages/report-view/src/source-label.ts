import type { Finding } from "@flawdot/core-model";
import { fmt, percent } from "./format.js";
import type { Labels } from "./labels/index.js";

/** Where a problem comes from, in words: "Verified", or "AI suggestion" with how sure it is. The card and the cover say it alike. */
export function sourceLabel(finding: Finding, labels: Labels): string {
  return finding.source.kind === "rule"
    ? labels.source.rule
    : `${labels.source.ai} · ${fmt(labels.confidence, { pct: percent(finding.source.confidence) })}`;
}
