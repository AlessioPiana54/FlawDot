import { scanTags } from "./markup.js";

export const MAX_LINKS_PER_PAGE = 5000;

/** An address resolved against a base, or null when it is not one. */
function resolve(reference: string, base: string): string | null {
  try {
    return new URL(reference, base).href;
  } catch {
    return null;
  }
}

/**
 * The address of every link of a page (`<a href>` and `<area href>`), resolved against the page, or against the first
 * `<base href>` for the links that come after it. Links are not filtered here beyond what cannot be followed (empty, a
 * lone fragment, a download, an address that does not resolve): the scheme and the origin are for the caller to
 * judge, with the same rules as for every other address. A link that appears twice is given twice. The page is cut at
 * the cap, from the top.
 */
export function extractLinks(html: string, pageUrl: string): string[] {
  let base = pageUrl;
  let hasBase = false;
  const links: string[] = [];
  for (const tag of scanTags(html)) {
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
    if ((tag.name !== "a" && tag.name !== "area") || href === undefined) continue;
    if (href === "" || href.startsWith("#") || tag.attr("download") !== undefined) continue;
    const resolved = resolve(href, base);
    if (resolved === null) continue;
    links.push(resolved);
    if (links.length >= MAX_LINKS_PER_PAGE) break;
  }
  return links;
}
