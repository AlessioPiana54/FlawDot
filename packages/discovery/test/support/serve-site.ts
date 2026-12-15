import { changed, withOrigin, type Page, type Site } from "./site.js";
import { startServer, type TestServer } from "./server.js";

/**
 * A site on the loopback, answered from the same files as the site in memory. A path that the site does not have is
 * a 404. `/__hang` never answers.
 */
export async function serveSite(
  site: Site,
  changes: Record<string, Page | null> = {},
  latencyMs = 0,
): Promise<TestServer> {
  let ready: Site | undefined;
  return startServer((request, response, origin) => {
    ready ??= withOrigin(changed(site, changes), origin);
    const { pathname } = new URL(request.url ?? "/", origin);
    if (pathname === "/__hang") return;
    const page = ready.get(pathname);
    const answer = (): void => {
      if (page === undefined) {
        response.writeHead(404, { "content-type": "text/html" }).end("not found");
        return;
      }
      const headers: Record<string, string> = {
        "content-type": page.type ?? "text/html; charset=utf-8",
      };
      if (page.location !== undefined) headers.location = page.location;
      response.writeHead(page.status ?? 200, headers).end(page.body ?? "");
    };
    if (latencyMs > 0) setTimeout(answer, latencyMs);
    else answer();
  });
}
