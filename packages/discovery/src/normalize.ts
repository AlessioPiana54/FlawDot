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

/**
 * The one way an address is written, or null when it is not a page address: it is resolved against `base`, it is
 * http or https, it has no user or password, it is not absurdly long or deep, it has no fragment and none of the
 * tracking parameters (`utm_*`, `fbclid`, `gclid`), its other parameters are in order of name, and it has no slash at
 * the end (but the root). With `origin`, an address on another origin (another scheme, host or port, `www` or not)
 * is null too. Written again, the result is the same.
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

  if (url.href.length > MAX_URL_LENGTH) return null;
  if (url.pathname.split("/").filter(Boolean).length > MAX_SEGMENTS) return null;
  return url.href;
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
