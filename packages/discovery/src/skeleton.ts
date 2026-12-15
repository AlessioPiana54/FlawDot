import { languageCode } from "./languages.js";
import { scanTags } from "./markup.js";

/** Pages whose skeletons are at least this alike are the same template (a share of the edges that they have in common). */
export const SIMILAR_AT = 0.8;

/** Most edges one page gives, and the deepest nesting that is followed: a page made to be slow has no more than this. */
const MAX_EDGES = 512;
const MAX_DEPTH = 64;

/** Tags that hold others: they are an edge and they are the parent of what is inside. */
const CONTAINERS = new Set([
  "header",
  "nav",
  "main",
  "aside",
  "footer",
  "section",
  "article",
  "form",
  "fieldset",
  "label",
  "ul",
  "ol",
  "dl",
  "li",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "figure",
  "details",
  "dialog",
  "picture",
]);
/** Tags that are an edge and hold nothing that matters (or are void). The headings below `h1` are one kind. */
const LEAVES = new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "img",
  "input",
  "select",
  "textarea",
  "button",
  "video",
  "iframe",
  "canvas",
  "svg",
]);
/** What an opening tag closes when it is open, because HTML lets the closing tag out: `<li>a<li>b` and `<td>a<td>b`. */
const CLOSES: Readonly<Record<string, readonly string[]>> = {
  li: ["li"],
  td: ["td", "th"],
  th: ["td", "th"],
  tr: ["td", "th", "tr"],
};

export interface PageDigest {
  /** The edges `parent>child` between the structural tags of the page; a repeated element is one edge. */
  readonly skeleton: ReadonlySet<string>;
  /** The `lang` of the page itself (not its alternates), or null. */
  readonly lang: string | null;
}

/**
 * What a template check needs from a page, in one pass over its tags. The skeleton is the set of edges between the
 * structural tags (`main>aside`, `ul>li`, `form>input`): the parent is the nearest structural ancestor, `body` when there
 * is none. A set, so a list of 3 items and a list of 18 are the same, and a tag that depends on the content (`div`, `p`,
 * `a`) is not in it. Read with {@link scanTags}, so it is as lean on hostile input as the links are; the depth and the
 * number of edges have a cap of their own.
 */
export function digestOf(html: string): PageDigest {
  const skeleton = new Set<string>();
  const stack: string[] = [];
  let lang: string | null = null;
  let headDone = false;

  for (const tag of scanTags(html)) {
    const { name } = tag;
    if (!headDone && !tag.closing) {
      if (name === "html") {
        lang = languageCode(tag.attr("lang"));
        headDone = true;
      } else if (name === "body") {
        headDone = true;
      }
    }
    if (tag.closing) {
      const index = stack.lastIndexOf(name);
      if (index !== -1) stack.length = index;
      continue;
    }
    const isContainer = CONTAINERS.has(name);
    if (!isContainer && !LEAVES.has(name)) continue;
    const closes = CLOSES[name];
    while (closes !== undefined && closes.includes(stack.at(-1) ?? "")) stack.pop();
    if (skeleton.size < MAX_EDGES) {
      const kind = name.length === 2 && name !== "h1" && name.startsWith("h") ? "hn" : name;
      skeleton.add(`${stack.at(-1) ?? "body"}>${kind}`);
    }
    if (isContainer && stack.length < MAX_DEPTH) stack.push(name);
  }
  return { skeleton, lang };
}

/**
 * The share of the edges that two skeletons have in common, of all the edges that either has: 1 for the same page
 * structure, 0 for nothing alike. Two pages with no structure at all (the shell of a single-page app) are the same,
 * because there is nothing to tell them apart by; one with none and one with some are not.
 */
export function similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const edge of small) if (large.has(edge)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/**
 * A short name for a skeleton, 8 hex digits, the same for the same edges in any order: what tells apart the templates
 * that one URL pattern holds (`/company/:slug#3f2a9c01`). FNV-1a, which is enough for a handful of names in one group
 * and needs no module of Node.
 */
export function skeletonKey(skeleton: ReadonlySet<string>): string {
  let hash = 0x811c9dc5;
  for (const char of [...skeleton].sort().join("\n")) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
