/** An address longer than this, or deeper than {@link MAX_SEGMENTS}, is a trap or a mistake, not a page. */
export const MAX_URL_LENGTH = 2048;
export const MAX_SEGMENTS = 20;

const TRACKING_PREFIX = "utm_";
const TRACKING_NAMES = new Set(["fbclid", "gclid"]);

/** What a link can lead to that is not a page of the site: nothing here is worth a screenshot. */
const ASSET_EXTENSIONS = new Set(
  (
    "pdf jpg jpeg png gif webp svg ico avif bmp tif tiff zip gz tgz rar 7z tar mp3 mp4 m4a webm mov avi wav ogg " +
    "css js mjs map json xml rss atom txt csv xls xlsx doc docx ppt pptx woff woff2 ttf otf eot exe dmg apk"
  ).split(" "),
);

/** The start of the fragment of an address that a router with a hash reads as its path: `#/page` and `#!/page`. */
const ROUTE = /^#!?\//;

/**
 * The fragment of an address when it is the path of a router with a hash (`#/blog/a`, `#!/blog/a`), with no slash at the
 * end of its path; "" for any other fragment (a place in the page) and for the root of the router (`#/`, `#!/`), which
 * is the page itself.
 */
function routeOf(hash: string): string {
  if (!ROUTE.test(hash)) return "";
  const marker = hash.startsWith("#!") ? "#!" : "#";
  const rest = hash.slice(marker.length);
  const query = rest.indexOf("?");
  const path = query === -1 ? rest : rest.slice(0, query);
  let end = path.length;
  while (end > 1 && path.charCodeAt(end - 1) === 47) end -= 1;
  const trimmed = path.slice(0, end);
  const search = query === -1 ? "" : rest.slice(query);
  return trimmed === "/" && (search === "" || search === "?") ? "" : marker + trimmed + search;
}

/** Whether an address is a page of a router with a hash (`https://site/#/about`): only a browser can draw it. */
export function isRoutedAddress(url: string): boolean {
  const hash = url.indexOf("#");
  return hash !== -1 && ROUTE.test(url.slice(hash));
}

/**
 * The one way an address is written, or null when it is not a page address: it is resolved against `base`, it is
 * http or https, it has no user or password, it is not absurdly long or deep, it has no fragment and none of the
 * tracking parameters (`utm_*`, `fbclid`, `gclid`), its other parameters are in order of name, and it has no slash at
 * the end (but the root). A fragment that is the path of a router with a hash (`#/page`, `#!/page`) is kept, with no
 * slash at its end: it is another page of the site, which a browser draws. With `origin`, an address on another
 * origin (another scheme, host or port, `www` or not) is null too. Written again, the result is the same.
 */
export function normalizeUrl(raw: string, base: string, origin?: string): string | null {
  if (raw.length > MAX_URL_LENGTH * 4) return null; // do not even parse it
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  if (origin !== undefined && url.origin !== origin) return null;

  const route = routeOf(url.hash);
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    const lower = name.toLowerCase();
    if (lower.startsWith(TRACKING_PREFIX) || TRACKING_NAMES.has(lower))
      url.searchParams.delete(name);
  }
  url.searchParams.sort();

  let end = url.pathname.length;
  while (end > 1 && url.pathname.charCodeAt(end - 1) === 47) end -= 1;
  url.pathname = url.pathname.slice(0, end);

  const href = url.href + route;
  if (href.length > MAX_URL_LENGTH) return null;
  const routeDepth = route.split("?")[0]?.split("/").slice(1).filter(Boolean).length ?? 0;
  if (url.pathname.split("/").filter(Boolean).length + routeDepth > MAX_SEGMENTS) return null;
  return href;
}

/** Whether an address can be a page: it does not end with the extension of a file (an image, a script, a document). */
export function isPageLike(url: string): boolean {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return false;
  }
  const last = pathname.slice(pathname.lastIndexOf("/") + 1);
  const dot = last.lastIndexOf(".");
  return dot === -1 || !ASSET_EXTENSIONS.has(last.slice(dot + 1).toLowerCase());
}
