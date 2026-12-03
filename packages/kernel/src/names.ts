import type { Capture, Finding } from "@flawdot/core-model";

/**
 * The visible name of the element of each finding, by mark as text, taken from the capture. The report is built from
 * what is saved and never sees the capture, so the names are kept with the outcome of the page. An element with no name
 * (or only blanks), a finding of the whole page and a mark that the capture does not have get no entry. The name is
 * page text: it is only kept here, and whoever shows it quotes it as data. The capture already cut it to its limit.
 */
export function namesOfFindings(
  capture: Capture,
  findings: readonly Finding[],
): Record<string, string> {
  const nameOf = new Map<number, string>();
  for (const element of capture.elements) {
    const name = element.name?.trim() ?? "";
    if (name !== "") nameOf.set(element.mark, name);
  }
  const names: Record<string, string> = {};
  for (const finding of findings) {
    if (finding.location.kind !== "element") continue;
    const name = nameOf.get(finding.location.mark);
    if (name !== undefined) names[String(finding.location.mark)] = name;
  }
  return names;
}
