import { decodeEntities, scanTags, type TagToken } from "./markup.js";

export interface Sitemap {
  /** `index` lists other sitemaps, `urlset` lists pages, `unknown` is not a sitemap (nothing is read from it). */
  readonly kind: "index" | "urlset" | "unknown";
  readonly locs: string[];
  /** There were more locations than the cap. */
  readonly capped: boolean;
}

/** The namespace of the sitemap protocol: the only one whose prefix makes `<ns:loc>` a location. */
const SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";
/** A prefix that is a name (the scan gives it in lower case). */
const PREFIX = /^[a-z_][\w.-]*$/;
/** How many declarations of a prefix for the sitemap namespace are taken: a file has one, and a hostile one has hundreds. */
const MAX_PREFIXES = 8;
/** How many declarations of a prefix are in force at the same time: a sitemap nests three elements, a hostile file never closes one. */
const MAX_SCOPES = 64;
const CDATA = "<![CDATA[";

/** A prefix declared on an element, in force inside it: for the sitemap namespace or for another one. */
interface Scope {
  readonly prefix: string;
  readonly sitemap: boolean;
  /** The depth of the element that declares it: the declaration ends when that element is closed. */
  readonly depth: number;
}

/**
 * The text of a `<loc>` that starts at `from` (just after its tag) and its closing tag, `</name>`, or null when the
 * element holds something else (an element, an unclosed CDATA), with its entities decoded (in a CDATA too, as a sitemap
 * that writes `&amp;` there means `&`). Nothing is looked at past the next `<` but a CDATA, which ends at its first `]`
 * or `<`, so the reads of a file made of locations that are never closed stay linear.
 */
function locationText(xml: string, from: number, name: string): string | null {
  let text: string;
  let close: number;
  if (xml.startsWith(CDATA, from)) {
    const start = from + CDATA.length;
    let end = start;
    while (end < xml.length) {
      const code = xml.charCodeAt(end);
      if (code === 93 || code === 60) break; // ] <
      end += 1;
    }
    if (!xml.startsWith("]]>", end)) return null;
    text = xml.slice(start, end);
    close = end + 3;
  } else {
    close = xml.indexOf("<", from);
    if (close === -1) return null;
    text = xml.slice(from, close);
  }
  const closing = `</${name}`;
  if (xml.slice(close, close + closing.length).toLowerCase() !== closing) return null;
  const after = xml.charCodeAt(close + closing.length);
  return after === 62 || after === 32 || after === 9 || after === 10 || after === 13
    ? decodeEntities(text)
    : null;
}

/**
 * The locations of a sitemap (`<urlset>`) or of a sitemap index (`<sitemapindex>`), trimmed and with their entities
 * decoded, at most `cap` of them. The kind comes from the first element (a sitemap says it there, a page of HTML does
 * not). A bare `<loc>` always counts. A prefixed one counts when its prefix stands for the namespace of the sitemap
 * protocol where it is: a prefix is in force inside the element that declares it, and an element inside may declare it
 * again for another namespace (so `<image:loc>` and `<video:loc>` are not pages, and a prefix may change in the middle
 * of a file). No entity is ever defined or expanded, so a DOCTYPE cannot do anything. Whether a location is an address,
 * and on the right origin, is for the caller to decide.
 */
export function parseSitemap(xml: string, cap: number): Sitemap {
  let kind: Sitemap["kind"] | undefined;
  const locs: string[] = [];
  /** The declarations in force, in the order they were made (the last first to end). */
  const scopes: Scope[] = [];
  /** The same, by prefix: the last one of a prefix is the one in force. */
  const byPrefix = new Map<string, Scope[]>();
  let depth = 0;
  let declared = 0;

  /** The prefixes that this tag declares, which are in force for itself and what it holds. */
  const declare = (tag: TagToken): Scope[] => {
    const added: Scope[] = [];
    for (const attribute of tag.attributeNames()) {
      if (!attribute.startsWith("xmlns:")) continue;
      const prefix = attribute.slice("xmlns:".length);
      if (!PREFIX.test(prefix)) continue;
      let sitemap = tag.attr(attribute)?.trim() === SITEMAP_NAMESPACE;
      if (sitemap) {
        if (declared >= MAX_PREFIXES) sitemap = false;
        else declared += 1;
      }
      added.push({ prefix, sitemap, depth });
    }
    return added;
  };
  /** Whether `prefix` stands for the sitemap namespace with the declarations of the tag and those in force around it. */
  const isSitemap = (prefix: string, own: readonly Scope[]): boolean => {
    const here = own.findLast((scope) => scope.prefix === prefix);
    return (here ?? byPrefix.get(prefix)?.at(-1))?.sitemap === true;
  };

  for (const tag of scanTags(xml, { xml: true })) {
    if (tag.closing) {
      depth = Math.max(0, depth - 1);
      while ((scopes.at(-1)?.depth ?? -1) > depth) {
        const ended = scopes.pop();
        if (ended !== undefined) byPrefix.get(ended.prefix)?.pop();
      }
      continue;
    }
    const colon = tag.name.lastIndexOf(":");
    const local = tag.name.slice(colon + 1);
    if (kind === undefined) {
      kind = local === "urlset" ? "urlset" : local === "sitemapindex" ? "index" : "unknown";
      if (kind === "unknown") return { kind, locs: [], capped: false };
    }
    depth += 1;
    const own = declare(tag);

    if (local === "loc" && !tag.selfClosing) {
      const counts = colon === -1 || isSitemap(tag.name.slice(0, colon), own);
      const text = counts ? locationText(xml, tag.end, tag.name) : null;
      const loc = text?.trim() ?? "";
      if (loc !== "") {
        if (locs.length >= cap) return { kind, locs, capped: true };
        locs.push(loc);
      }
    }

    if (tag.selfClosing) {
      depth -= 1;
      continue;
    }
    for (const scope of own) {
      if (scopes.length >= MAX_SCOPES) break;
      scopes.push(scope);
      const list = byPrefix.get(scope.prefix);
      if (list === undefined) byPrefix.set(scope.prefix, [scope]);
      else list.push(scope);
    }
  }
  return { kind: kind ?? "unknown", locs, capped: false };
}
