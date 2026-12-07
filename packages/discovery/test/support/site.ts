import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** What a site answers for one address. */
export interface Page {
  status?: number;
  /** The `content-type`; the default is HTML. */
  type?: string;
  body?: string;
  /** For a redirect. */
  location?: string;
  /** The body is longer than the client reads: it was cut. */
  truncated?: boolean;
}

/** A site is its answers by path (and query, when the answer depends on it). */
export type Site = Map<string, Page>;

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
export const SITE_64 = join(fixtures, "site-64");
export const SITE_SPA = join(fixtures, "site-spa");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".xml": "application/xml",
  ".txt": "text/plain",
};

export const html = (body: string): Page => ({
  body: `<!doctype html><html><body>${body}</body></html>`,
});
export const xml = (body: string): Page => ({ type: "application/xml", body });
export const text = (body: string): Page => ({ type: "text/plain", body });
export const redirect = (location: string, status = 302): Page => ({ status, location, body: "" });

/** Links, as the markup of a page. */
export const links = (...hrefs: string[]): Page =>
  html(hrefs.map((href) => `<a href="${href}">x</a>`).join(""));

/**
 * The files of a directory as a site: `index.html` is the path of its folder, another `x.html` is `/x`, and any other file
 * is its own path (`/sitemap.xml`). "{{ORIGIN}}" is left in the bodies: {@link withOrigin} puts the address in.
 */
export function loadSiteDir(dir: string): Site {
  const site: Site = new Map();
  const walk = (folder: string, prefix: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        walk(join(folder, entry.name), `${prefix}${entry.name}/`);
        continue;
      }
      const extension = entry.name.slice(entry.name.lastIndexOf("."));
      const body = readFileSync(join(folder, entry.name), "utf8");
      const type = TYPES[extension] ?? "application/octet-stream";
      let path: string;
      if (entry.name === "index.html") path = prefix === "" ? "/" : `/${prefix.slice(0, -1)}`;
      else if (extension === ".html") path = `/${prefix}${entry.name.slice(0, -5)}`;
      else path = `/${prefix}${entry.name}`;
      site.set(path, { type, body });
    }
  };
  walk(dir, "");
  return site;
}

/** The same site with the address of its server in the places that say "{{ORIGIN}}". */
export function withOrigin(site: Site, origin: string): Site {
  return new Map(
    [...site].map(([path, page]) => [
      path,
      {
        ...page,
        ...(page.body === undefined ? {} : { body: page.body.replaceAll("{{ORIGIN}}", origin) }),
        ...(page.location === undefined
          ? {}
          : { location: page.location.replaceAll("{{ORIGIN}}", origin) }),
      },
    ]),
  );
}

/** The site with some answers changed: a page is replaced, and `null` removes it (a 404). */
export function changed(site: Site, changes: Record<string, Page | null>): Site {
  const next = new Map(site);
  for (const [path, page] of Object.entries(changes)) {
    if (page === null) next.delete(path);
    else next.set(path, page);
  }
  return next;
}
