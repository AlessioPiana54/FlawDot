import { decodeEntities, scanTags } from "./markup.js";

export interface Sitemap {
  /** `index` lists other sitemaps, `urlset` lists pages, `unknown` is not a sitemap (nothing is read from it). */
  readonly kind: "index" | "urlset" | "unknown";
  readonly locs: string[];
  /** There were more locations than the cap. */
  readonly capped: boolean;
}

// A location is read by this expression and not by a parser: nothing in it can backtrack more than a step (the text is
// anything but `<`, the CDATA anything but `]` and `<`), so a file made to be slow is read in one pass. Only `<loc>`
// without a prefix counts: `<image:loc>` and the like are not pages.
const LOC = /<loc>(?:<!\[CDATA\[([^\]<]*)\]\]>|([^<]*))<\/loc>/g;

/** The kind of the document, from its first element: a sitemap says so there, a page of HTML does not. */
function kindOf(xml: string): Sitemap["kind"] {
  for (const tag of scanTags(xml)) {
    if (tag.closing) continue;
    const local = tag.name.slice(tag.name.lastIndexOf(":") + 1);
    return local === "urlset" ? "urlset" : local === "sitemapindex" ? "index" : "unknown";
  }
  return "unknown";
}

/**
 * The locations of a sitemap (`<urlset>`) or of a sitemap index (`<sitemapindex>`), trimmed and with their entities
 * decoded, at most `cap` of them. No entity is ever defined or expanded, so a DOCTYPE cannot do anything. Whether a
 * location is an address, and on the right origin, is for the caller to decide.
 */
export function parseSitemap(xml: string, cap: number): Sitemap {
  const kind = kindOf(xml);
  if (kind === "unknown") return { kind, locs: [], capped: false };
  const locs: string[] = [];
  for (const match of xml.matchAll(LOC)) {
    const loc = decodeEntities(match[1] ?? match[2] ?? "").trim();
    if (loc === "") continue;
    if (locs.length >= cap) return { kind, locs, capped: true };
    locs.push(loc);
  }
  return { kind, locs, capped: false };
}
