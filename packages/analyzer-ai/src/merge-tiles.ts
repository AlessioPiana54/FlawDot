import type { FindingDraft } from "@flawdot/core-model";

// Two tiles of a page overlap by a tenth, so the AI can see one element, and report one problem on it, twice. The
// fingerprint of a finding is the element and the rule (not the title), so two such drafts would be one problem
// counted twice, and "ignore" would hide both. This keeps one.

/** The element (or the whole page) and the rule: what the fingerprint tells a problem apart by. */
function identityOf(draft: FindingDraft): string {
  const where = draft.location.kind === "element" ? draft.location.mark : "page";
  return JSON.stringify([where, draft.ruleKey]);
}

/**
 * Joins the drafts of the tiles of one page, given in tile order, into one list. Drafts of the AI with the same
 * element (or both of the whole page) and the same rule are one problem: the one with the highest confidence stays,
 * and on a tie the first one met. It stays in the place of the first one met. Drafts of a rule are never merged.
 * Two different problems of the whole page that share a rule become one: the list has room for one each.
 */
export function mergeTileDrafts(perTile: readonly (readonly FindingDraft[])[]): FindingDraft[] {
  const merged: FindingDraft[] = [];
  const seen = new Map<string, { place: number; confidence: number }>();
  for (const draft of perTile.flat()) {
    if (draft.source.kind !== "ai") {
      merged.push(draft);
      continue;
    }
    const identity = identityOf(draft);
    const first = seen.get(identity);
    if (first === undefined) {
      seen.set(identity, { place: merged.length, confidence: draft.source.confidence });
      merged.push(draft);
    } else if (draft.source.confidence > first.confidence) {
      merged[first.place] = draft;
      first.confidence = draft.source.confidence;
    }
  }
  return merged;
}
