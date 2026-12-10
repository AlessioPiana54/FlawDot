import { FlawDotError } from "@flawdot/core-model";
import { isRecord } from "./raw.js";

// The page runs our script, but the page is not ours: what comes back is checked here as if a stranger had written it
// (see `raw.ts`). A link that is not text, or is too long, is dropped; nothing a page sends is allowed to be as big as
// the page wants. A result that is not even the right shape means the script did not run as written, and that is an error.

/** What the script that reads a drawn page is allowed to take; the same numbers go to the page and are checked on return. */
export const RENDERED_LIMITS = {
  maxLinks: 5000,
  maxLength: 4096,
  maxElements: 50_000,
  maxHtml: 1_000_000,
} as const;

export interface RenderedReport {
  links: string[];
  /** The drawn page as HTML, or null when it is larger than {@link RENDERED_LIMITS.maxHtml}. */
  html: string | null;
}

export function parseRenderedReport(value: unknown): RenderedReport {
  if (!isRecord(value) || !Array.isArray(value["links"])) {
    throw new FlawDotError("INTERNAL", "The page gave an answer that was not understood.");
  }
  const links = value["links"]
    .filter(
      (link): link is string =>
        typeof link === "string" && link.length <= RENDERED_LIMITS.maxLength,
    )
    .slice(0, RENDERED_LIMITS.maxLinks);
  const { html } = value;
  return {
    links,
    html: typeof html === "string" && html.length <= RENDERED_LIMITS.maxHtml ? html : null,
  };
}
