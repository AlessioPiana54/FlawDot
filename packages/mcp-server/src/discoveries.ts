import {
  FlawDotError,
  canonicalAddress,
  originOf,
  pageTargetSchema,
  type DiscoveryResult,
  type PageTarget,
} from "@flawdot/core-model";
import type { DiscoveryStore } from "./ports.js";
import type { Log } from "./result.js";

/** How many sites are remembered. A person looks at a few at a time, and the memory stays small. */
const SITES_KEPT = 5;

/**
 * What the last discovery of each site said about its pages. A page is analyzed with the template that discovery gave it,
 * because the template is part of the identity of a problem: with another one the same problem would get another
 * fingerprint, and the "ignore" of a person would be lost. So `flawdot_analyze` takes the pages from here, and a page
 * that discovery did not find is refused. It lasts as long as the server runs, and, with a store, longer: a server that
 * starts later reads the site back the first time a page of it is asked for.
 */
export interface DiscoveryMemory {
  /** Keeps what the result says of the site, in place of what an earlier discovery of the same site said. */
  readonly remember: (result: DiscoveryResult) => void;
  /** Writes what the result says to the store, if there is one. A store that cannot write does not make this fail. */
  readonly persist: (result: DiscoveryResult) => Promise<void>;
  /** The page as discovery found it. A page that it did not find is INVALID_INPUT. */
  readonly target: (url: string) => PageTarget;
  /**
   * The pages of `site` as discovery found them: from the memory, and for what it does not know, from the store (the
   * site is read once). A page that is in neither is INVALID_INPUT, and so is the whole list.
   */
  readonly resolve: (site: string, urls: readonly string[]) => Promise<PageTarget[]>;
}

export interface DiscoveryMemoryOptions {
  readonly store?: DiscoveryStore;
  /** Where the detail of a store that failed goes. */
  readonly log?: Log;
}

const keyOf = (url: string): string => canonicalAddress(url.trim());

/** The pages that a result names, each with the template and the size of its group; an option says it again, last. */
function pagesOf(result: DiscoveryResult): Map<string, PageTarget> {
  const pages = new Map<string, PageTarget>();
  for (const group of result.groups) {
    for (const url of [group.representative, ...group.samples]) {
      pages.set(keyOf(url), { url, templateKey: group.templateKey, templateSize: group.size });
    }
  }
  for (const option of result.options) {
    for (const page of option.pages) pages.set(keyOf(page.url), { ...page });
  }
  return pages;
}

// The message does not say the address: it may hold a token. It does not say why a record could not be used either.
const notFound = (): FlawDotError =>
  new FlawDotError(
    "INVALID_INPUT",
    "A page in `pages` was not found by a recent flawdot_discover of the site. Call flawdot_discover with the site first, then choose the pages from its list.",
  );

export function createDiscoveryMemory(options: DiscoveryMemoryOptions = {}): DiscoveryMemory {
  const { store, log } = options;
  // A Map keeps the order of insertion: the first key is the site that was remembered the longest ago.
  const sites = new Map<string, Map<string, PageTarget>>();
  // The sites that the store was asked for, with the reading that is going or is done: a second call for the same site
  // waits for it and does not find the memory empty, and a site that the store does not have is not asked again.
  const asked = new Map<string, Promise<void>>();

  const keep = (origin: string, pages: Map<string, PageTarget>): void => {
    sites.delete(origin);
    sites.set(origin, pages);
    const oldest = sites.keys().next();
    if (sites.size > SITES_KEPT && !oldest.done) sites.delete(oldest.value);
  };

  const find = (url: string): PageTarget | undefined => {
    const key = keyOf(url);
    for (const pages of sites.values()) {
      const found = pages.get(key);
      if (found !== undefined) return { ...found };
    }
    return undefined;
  };

  const target = (url: string): PageTarget => {
    const found = find(url);
    if (found === undefined) throw notFound();
    return found;
  };

  /** What the store has of the site, in the memory. Only pages of the site, each as the schema of a page says. */
  const read = async (site: string, from: DiscoveryStore): Promise<void> => {
    let loaded: readonly PageTarget[] | undefined;
    try {
      loaded = await from.load(site);
    } catch {
      log?.("flawdot_discover: the pages that were kept for this site could not be read");
      return;
    }
    if (loaded === undefined) return;
    const pages = new Map<string, PageTarget>();
    for (const candidate of loaded) {
      const page = pageTargetSchema.safeParse(candidate);
      if (page.success && originOf(page.data.url) === site) {
        pages.set(keyOf(page.data.url), page.data);
      }
    }
    if (pages.size > 0 && !sites.has(site)) keep(site, pages);
  };

  const adopt = (site: string): Promise<void> => {
    if (store === undefined) return Promise.resolve();
    const reading = asked.get(site) ?? read(site, store);
    asked.set(site, reading);
    return reading;
  };

  return {
    remember(result) {
      keep(result.origin, pagesOf(result));
      asked.set(result.origin, Promise.resolve());
    },

    async persist(result) {
      if (store === undefined) return;
      try {
        await store.save(result.origin, [...pagesOf(result).values()]);
      } catch {
        log?.("flawdot_discover: the pages of this discovery could not be kept for the next start");
      }
    },

    target,

    async resolve(site, urls) {
      await adopt(site);
      return urls.map(target);
    },
  };
}
