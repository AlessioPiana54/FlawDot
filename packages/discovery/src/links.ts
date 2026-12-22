import { scanTags } from "./markup.js";

export const MAX_LINKS_PER_PAGE = 5000;

/** A type of `<script>` that a browser runs: none, a module, or a JavaScript type (not JSON, a template or an import map). */
const RUNS = /^(?:module|(?:text|application)\/(?:x-)?(?:java|ecma)script(?:;.*)?)$/;
/** An attribute that holds code the page runs on an event (`onload`, `onclick`). */
const HANDLER = /^on[a-z]+$/;

/**
 * Whether a page can run JavaScript, and so build links that its text does not have: it has a `<script>` that a browser
 * runs, or an attribute of an event handler. A page with neither shows the links of its text, and nothing more.
 */
export function runsScript(html: string): boolean {
  for (const tag of scanTags(html)) {
    if (tag.closing) continue;
    if (tag.name === "script") {
      const type = tag.attr("type")?.trim().toLowerCase() ?? "";
      if (type === "" || RUNS.test(type)) return true;
      continue;
    }
    if (tag.attributeNames().some((name) => HANDLER.test(name))) return true;
  }
  return false;
}

/** An address resolved against a base, or null when it is not one. */
function resolve(reference: string, base: string): string | null {
  try {
    return new URL(reference, base).href;
  } catch {
    return null;
  }
}

/** A fragment that is the path of a router with a hash (`#/page`, `#!/page`): another page, not a place in this one. */
const ROUTE = /^#!?\//;

/**
 * The address of every link of a page (`<a href>` and `<area href>`, and the `<a>` of an `<svg>`, which may write its
 * address as `xlink:href`), resolved against the page, or against the first `<base href>` for the links that come after
 * it. Links are not filtered here beyond what cannot be followed (empty, a lone fragment that is a place in the page and
 * not the path of a router with a hash, a download, an address that does not resolve): the scheme and the origin are
 * for the caller to judge, with the same rules as for every other address. A link that appears twice is given twice.
 * The page is cut at the cap, from the top.
 */
export function extractLinks(html: string, pageUrl: string): string[] {
  let base = pageUrl;
  let hasBase = false;
  const links: string[] = [];
  let inSvg = 0; // how many `<svg>` are open around the tag
  for (const tag of scanTags(html)) {
    if (tag.name === "svg") {
      if (tag.closing) inSvg = Math.max(0, inSvg - 1);
      else if (!tag.selfClosing) inSvg += 1;
    }
    if (tag.closing) continue;
    const href = tag.attr("href")?.trim();
    if (tag.name === "base" && !hasBase && href !== undefined) {
      const resolved = resolve(href, pageUrl);
      if (resolved !== null && /^https?:/i.test(resolved)) {
        base = resolved;
        hasBase = true;
      }
      continue;
    }
    if (tag.name !== "a" && tag.name !== "area") continue;
    // `href` wins over `xlink:href`, as in SVG 2; an `<a>` of HTML with only `xlink:href` is no link in a browser.
    const target =
      href ?? (tag.name === "a" && inSvg > 0 ? tag.attr("xlink:href")?.trim() : undefined);
    if (target === undefined || target === "" || tag.attr("download") !== undefined) continue;
    if (target.startsWith("#") && !ROUTE.test(target)) continue;
    const resolved = resolve(target, base);
    if (resolved === null) continue;
    links.push(resolved);
    if (links.length >= MAX_LINKS_PER_PAGE) break;
  }
  return links;
}
