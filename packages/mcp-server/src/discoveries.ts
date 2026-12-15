import {
  FlawDotError,
  canonicalAddress,
  type DiscoveryResult,
  type PageTarget,
} from "@flawdot/core-model";

/** How many sites are remembered. A person looks at a few at a time, and the memory stays small. */
const SITES_KEPT = 5;

/**
 * What the last discovery of each site said about its pages. A page is analyzed with the template that discovery gave it,
 * because the template is part of the identity of a problem: with another one the same problem would get another
 * fingerprint, and the "ignore" of a person would be lost. So `flawdot_analyze` takes the pages from here, and a page
 * that discovery did not find is refused. It lasts as long as the server runs.
 */
export interface DiscoveryMemory {
  /** Keeps what the result says of the site, in place of what an earlier discovery of the same site said. */
  remember(result: DiscoveryResult): void;
  /** The page as discovery found it. A page that it did not find is INVALID_INPUT. */
  target(url: string): PageTarget;
}

const keyOf = (url: string): string => canonicalAddress(url.trim());

export function createDiscoveryMemory(): DiscoveryMemory {
  // A Map keeps the order of insertion: the first key is the site that was remembered the longest ago.
  const sites = new Map<string, Map<string, PageTarget>>();

  return {
    remember(result) {
      const pages = new Map<string, PageTarget>();
      for (const group of result.groups) {
        for (const url of [group.representative, ...group.samples]) {
          pages.set(keyOf(url), { url, templateKey: group.templateKey, templateSize: group.size });
        }
      }
      for (const option of result.options) {
        for (const page of option.pages) pages.set(keyOf(page.url), { ...page });
      }

      sites.delete(result.origin);
      sites.set(result.origin, pages);
      const oldest = sites.keys().next();
      if (sites.size > SITES_KEPT && !oldest.done) sites.delete(oldest.value);
    },

    target(url) {
      const key = keyOf(url);
      for (const pages of sites.values()) {
        const found = pages.get(key);
        if (found !== undefined) return { ...found };
      }
      // The message does not say the address: it may hold a token.
      throw new FlawDotError(
        "INVALID_INPUT",
        "A page in `pages` was not found by flawdot_discover in this session. Call flawdot_discover with the site first, then choose the pages from its list.",
      );
    },
  };
}
