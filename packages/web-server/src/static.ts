import { readFile, realpath, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { MiddlewareHandler } from "hono";
import { fail } from "./errors.js";

/** The types of the files of the interface. What is not here is served as bytes, and `nosniff` keeps the browser from guessing. */
const CONTENT_TYPE: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/** The path of a request as the pieces of a relative path, or `undefined` when it is anything but a plain path. */
function segmentsOf(pathname: string): string[] | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return undefined;
  const segments = decoded.split("/").filter((part) => part !== "");
  // `.` and `..` are refused, not resolved: a path of the interface has none of them. A file that starts with a dot
  // (`.env`, `.git`) is not a file of the interface either.
  if (segments.some((part) => part === "." || part === ".." || part.startsWith(".")))
    return undefined;
  return segments;
}

async function fileAt(root: string, segments: readonly string[]): Promise<string | undefined> {
  const wanted = resolve(root, join(...segments));
  if (wanted !== root && !wanted.startsWith(`${root}${sep}`)) return undefined;
  try {
    // A link inside the folder that points outside it is a way out: the real path must be inside as well.
    const real = await realpath(wanted);
    if (!real.startsWith(`${root}${sep}`)) return undefined;
    return (await stat(real)).isFile() ? real : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The files of the interface, from a folder, by the path of the request and never from anything else. A path that is not a
 * file and has no extension is a route of the interface and gets `index.html`; one that looks like a file and is not there
 * is a 404. Everything under `/api` is left to the API.
 */
export function serveInterface(uiDir: string, pageSecret?: string): MiddlewareHandler {
  let root: string | undefined;
  return async (c, next) => {
    const url = new URL(c.req.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return next();
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      return fail(c, 404, "INVALID_INPUT", "Not found.");
    }
    try {
      root ??= await realpath(resolve(uiDir));
    } catch {
      return fail(
        c,
        404,
        "INTERNAL",
        "The interface of FlawDot is not built. Run the build of web-ui.",
      );
    }
    const segments = segmentsOf(url.pathname);
    if (segments === undefined) return fail(c, 404, "INVALID_INPUT", "Not found.");

    const looksLikeFile = extname(segments.at(-1) ?? "") !== "";
    const found =
      segments.length > 0 ? await fileAt(root, segments) : await fileAt(root, ["index.html"]);
    const file = found ?? (looksLikeFile ? undefined : await fileAt(root, ["index.html"]));
    if (file === undefined) return fail(c, 404, "INVALID_INPUT", "Not found.");

    const type = CONTENT_TYPE[extname(file).toLowerCase()] ?? "application/octet-stream";
    let body: Uint8Array = await readFile(file);
    if (pageSecret !== undefined && type.startsWith("text/html")) {
      // The secret of the page is in the page itself: the script reads it and sends it back on every request to the API.
      const tag = `<meta name="flawdot-page" content="${pageSecret}">`;
      const html = new TextDecoder().decode(body);
      body = new TextEncoder().encode(
        html.includes("</head>") ? html.replace("</head>", () => `${tag}</head>`) : `${tag}${html}`,
      );
    }
    return new Response(c.req.method === "HEAD" ? null : new Uint8Array(body), {
      status: 200,
      headers: { "Content-Type": type },
    });
  };
}
