import { isFlawDotError, type AbortSignalLike } from "@flawdot/core-model";
import { cancelled, getSameOrigin, type HttpClient, type HttpResponse } from "./http.js";
import { extractLinks } from "./links.js";
import { declaredLanguages } from "./languages.js";
import { isPageLike, normalizeUrl } from "./normalize.js";
import { parseRobots, type Robots } from "./robots.js";
import { parseSitemap } from "./sitemap.js";

/** What a search does at most, in one place. */
export const CAPS = {
  /** Addresses read from the sitemaps. */
  sitemapUrls: 500,
  /** Sitemap files fetched, an index and what it lists together. */
  sitemapFiles: 20,
  /** A sitemap index lists children; this many are read. */
  sitemapChildren: 10,
  /** How many sitemaps a robots.txt may point to. */
  robotsSitemaps: 5,
  /** Pages that the crawl knows of, the entry included. */
  crawlPages: 200,
} as const;

export interface Fetched {
  readonly response: HttpResponse;
  /** The address where the redirects that stayed on the origin ended. */
  readonly finalUrl: string;
}

export const isHtml = (contentType: string): boolean =>
  contentType === "" || /^(?:text\/html|application\/xhtml\+xml)/i.test(contentType);

/**
 * One page, for the steps that can do without it: null for anything that goes wrong (no answer, a redirect that leaves
 * the origin, too many hops). Only a cancel goes on, because that is not a fact about the page.
 */
export async function fetchPage(
  http: HttpClient,
  url: string,
  origin: string,
  signal: AbortSignalLike,
): Promise<Fetched | null> {
  try {
    const followed = await getSameOrigin(http, url, origin, signal);
    return followed.kind === "ok"
      ? { response: followed.response, finalUrl: followed.finalUrl }
      : null;
  } catch (error) {
    if (isFlawDotError(error) && error.code === "CANCELLED") throw error;
    return null;
  }
}

/** A page of HTML that answers well, for the steps that read links: null for anything else (an error status, a file). */
export async function fetchHtmlPage(
  http: HttpClient,
  url: string,
  origin: string,
  signal: AbortSignalLike,
): Promise<Fetched | null> {
  const page = await fetchPage(http, url, origin, signal);
  return page !== null && page.response.status < 400 && isHtml(page.response.contentType)
    ? page
    : null;
}

/**
 * The addresses of pages on the origin among `hrefs` (as a page wrote them, or as a browser resolved them), resolved
 * against `pageUrl`, normalized, with no file links and no duplicates, in the order they come: the one rule for what a
 * link is worth, whether it was read from the text of a page or from the page as a browser drew it.
 */
export function normalizeLinks(hrefs: Iterable<string>, pageUrl: string, origin: string): string[] {
  const links = new Set<string>();
  for (const href of hrefs) {
    const url = normalizeUrl(href, pageUrl, origin);
    if (url !== null && isPageLike(url)) links.add(url);
  }
  return [...links];
}

/** The addresses on the origin that a page links to, normalized, with no file links, and no duplicates. */
export function pageLinks(html: string, pageUrl: string, origin: string): string[] {
  return normalizeLinks(extractLinks(html, pageUrl), pageUrl, origin);
}

/** The path and the query of an address: what a robots.txt rule is matched against. */
export const pathAndQuery = (url: string): string => {
  const { pathname, search } = new URL(url);
  return pathname + search;
};

export interface RobotsFile {
  /** Null when there is no robots.txt (or it did not answer). */
  readonly robots: Robots | null;
  /** The sitemaps it names on this origin, at most {@link CAPS.robotsSitemaps}. */
  readonly sitemaps: string[];
  /** The sitemaps it names on another origin: not asked, only counted. */
  readonly otherOrigin: number;
}

/** Reads the robots.txt of the origin for the sitemaps it names and the rules it has. */
export async function readRobots(
  http: HttpClient,
  origin: string,
  signal: AbortSignalLike,
): Promise<RobotsFile> {
  const fetched = await fetchPage(http, `${origin}/robots.txt`, origin, signal);
  const robots =
    fetched !== null && fetched.response.status === 200 ? parseRobots(fetched.response.body) : null;
  const sitemaps: string[] = [];
  let otherOrigin = 0;
  for (const value of robots?.sitemaps ?? []) {
    const url = normalizeUrl(value, `${origin}/`, origin);
    if (url === null) otherOrigin += 1;
    else if (sitemaps.length < CAPS.robotsSitemaps && !sitemaps.includes(url)) sitemaps.push(url);
  }
  return { robots, sitemaps, otherOrigin };
}

export interface Sitemaps {
  /** In the order they were read. */
  readonly pages: string[];
  /** Addresses (of a page or of a child sitemap) that were not on the origin. */
  readonly otherOrigin: number;
  readonly capped: boolean;
}

/**
 * Reads the sitemaps, and the ones that an index lists (one level), staying on the origin and inside the caps. The
 * languages that they declare (`hreflang` of an `xhtml:link`) are added to `languages`.
 */
export async function readSitemaps(
  http: HttpClient,
  start: readonly string[],
  origin: string,
  signal: AbortSignalLike,
  languages: Set<string>,
): Promise<Sitemaps> {
  const pages = new Set<string>();
  const visited = new Set<string>();
  const queue = start.map((url) => ({ url, depth: 0 }));
  let otherOrigin = 0;
  let capped = false;

  while (queue.length > 0 && visited.size < CAPS.sitemapFiles && !capped) {
    if (signal.aborted) throw cancelled();
    const next = queue.shift();
    if (next === undefined || visited.has(next.url)) continue;
    visited.add(next.url);
    const fetched = await fetchPage(http, next.url, origin, signal);
    if (fetched === null || fetched.response.status !== 200) continue;
    declaredLanguages(fetched.response.body, languages);
    // One more than the cap, so that the parser can say that there are more.
    const sitemap = parseSitemap(fetched.response.body, CAPS.sitemapUrls + 1);

    if (sitemap.kind === "index") {
      if (next.depth >= 1) continue; // an index lists sitemaps of pages, not other indexes
      for (const loc of sitemap.locs.slice(0, CAPS.sitemapChildren)) {
        const child = normalizeUrl(loc, next.url, origin);
        if (child === null) otherOrigin += 1;
        else queue.push({ url: child, depth: next.depth + 1 });
      }
    } else if (sitemap.kind === "urlset") {
      for (const loc of sitemap.locs) {
        const url = normalizeUrl(loc, next.url, origin);
        if (url === null) {
          otherOrigin += 1;
          continue;
        }
        if (!isPageLike(url) || pages.has(url)) continue;
        if (pages.size >= CAPS.sitemapUrls) {
          capped = true;
          break;
        }
        pages.add(url);
      }
      capped = capped || sitemap.capped;
    }
  }
  return { pages: [...pages], otherOrigin, capped };
}
