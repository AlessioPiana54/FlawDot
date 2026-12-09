import { decodeEntities, scanTags } from "./markup.js";

export interface Sitemap {
  /** `index` lists other sitemaps, `urlset` lists pages, `unknown` is not a sitemap (nothing is read from it). */
  readonly kind: "index" | "urlset" | "unknown";
  readonly locs: string[];
  /** There were more locations than the cap. */
  readonly capped: boolean;
}

/** The namespace of the sitemap protocol: the only one whose prefix makes `<ns:loc>` a location. */
const SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";
/** A prefix that is a name (the scan gives it in lower case), and so can be written into an expression as it is. */
const PREFIX = /^[a-z_][\w.-]*$/;
/** How many prefixes of the sitemap namespace are read: a file has one, and a hostile one has hundreds. */
const MAX_PREFIXES = 8;

// A location is read by an expression and not by a parser: nothing in it can backtrack more than a step (the text is
// anything but `<`, the CDATA anything but `]` and `<`), so a file made to be slow is read in one pass. A bare `<loc>`
// always counts. A prefixed one counts when the file declares its prefix with the namespace of the protocol (in any
// case: the scan gives the names in lower case): `<image:loc>` and `<video:loc>` have another one, and are not pages.
function locExpression(prefixes: readonly string[]): RegExp {
  const names = prefixes.map((prefix) => prefix.replaceAll(".", "\\.")).join("|");
  const name = prefixes.length === 0 ? "loc" : `(?:(?:${names}):)?loc`;
  return new RegExp(`<${name}>(?:<!\\[CDATA\\[([^\\]<]*)\\]\\]>|([^<]*))<\\/${name}>`, "gi");
}

interface Root {
  readonly kind: Sitemap["kind"];
  /** The prefixes that the file declares with the namespace of the sitemap protocol. */
  readonly prefixes: string[];
}

/**
 * The kind of the document, from its first element (a sitemap says it there, a page of HTML does not), and the prefixes
 * that the file declares for the namespace of the sitemap protocol, on any element (the first ones, at most
 * {@link MAX_PREFIXES}). A prefix is taken for the whole file, and not only for the element that declares it.
 */
function rootOf(xml: string): Root {
  let kind: Sitemap["kind"] | undefined;
  const prefixes: string[] = [];
  for (const tag of scanTags(xml)) {
    if (tag.closing) continue;
    if (kind === undefined) {
      const local = tag.name.slice(tag.name.lastIndexOf(":") + 1);
      kind = local === "urlset" ? "urlset" : local === "sitemapindex" ? "index" : "unknown";
      if (kind === "unknown") return { kind, prefixes };
    }
    for (const attribute of tag.attributeNames()) {
      if (!attribute.startsWith("xmlns:") || prefixes.length >= MAX_PREFIXES) continue;
      const prefix = attribute.slice("xmlns:".length);
      if (PREFIX.test(prefix) && tag.attr(attribute)?.trim() === SITEMAP_NAMESPACE) {
        prefixes.push(prefix);
      }
    }
    if (prefixes.length >= MAX_PREFIXES) break;
  }
  return { kind: kind ?? "unknown", prefixes };
}

/**
 * The locations of a sitemap (`<urlset>`) or of a sitemap index (`<sitemapindex>`), trimmed and with their entities
 * decoded, at most `cap` of them. No entity is ever defined or expanded, so a DOCTYPE cannot do anything. Whether a
 * location is an address, and on the right origin, is for the caller to decide.
 */
export function parseSitemap(xml: string, cap: number): Sitemap {
  const { kind, prefixes } = rootOf(xml);
  if (kind === "unknown") return { kind, locs: [], capped: false };
  const locs: string[] = [];
  for (const match of xml.matchAll(locExpression(prefixes))) {
    const loc = decodeEntities(match[1] ?? match[2] ?? "").trim();
    if (loc === "") continue;
    if (locs.length >= cap) return { kind, locs, capped: true };
    locs.push(loc);
  }
  return { kind, locs, capped: false };
}
