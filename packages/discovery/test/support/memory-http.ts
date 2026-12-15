import { cancelled, type HttpClient, type HttpResponse } from "../../src/http.js";
import type { Site } from "./site.js";

export const ORIGIN = "https://site.test";

export interface MemoryHttp {
  readonly http: HttpClient;
  /** Every address that was asked, in order. */
  readonly requests: string[];
  /** The paths (with the query) of the requests that were for this site. */
  readonly paths: () => string[];
  /** The addresses asked that are not on the origin of the site: there must be none. */
  readonly outside: string[];
  /** The addresses in the order that they were answered, which is not the order they were asked when the latencies differ. */
  readonly answered: string[];
  /** The most requests that were waiting for an answer at the same time. */
  readonly peak: () => number;
}

export interface MemoryOptions {
  /** How long each answer takes, by address; a few milliseconds by default so that requests overlap. */
  latency?: (url: string) => number;
  /** Runs when a request arrives, before it is answered. */
  onRequest?: (url: string) => void;
}

/** A site in memory behind the port: it never follows a redirect and says 404 for what it does not have. */
export function createMemoryHttp(
  site: Site,
  origin: string = ORIGIN,
  options: MemoryOptions = {},
): MemoryHttp {
  const requests: string[] = [];
  const outside: string[] = [];
  const answered: string[] = [];
  let active = 0;
  let peak = 0;

  const http: HttpClient = {
    async get(url, signal): Promise<HttpResponse> {
      if (signal.aborted) throw cancelled();
      requests.push(url);
      options.onRequest?.(url);
      const address = new URL(url);
      if (address.origin !== origin) outside.push(url);
      active += 1;
      peak = Math.max(peak, active);
      try {
        await new Promise((resolve) => setTimeout(resolve, options.latency?.(url) ?? 2));
        if (signal.aborted) throw cancelled();
        answered.push(url);
        const page =
          address.origin === origin ? site.get(address.pathname + address.search) : undefined;
        if (page === undefined) {
          return {
            status: 404,
            url,
            contentType: "text/html",
            body: "",
            location: null,
            truncated: false,
          };
        }
        return {
          status: page.status ?? 200,
          url,
          contentType: page.type ?? "text/html; charset=utf-8",
          body: page.body ?? "",
          location: page.location ?? null,
          truncated: page.truncated ?? false,
        };
      } finally {
        active -= 1;
      }
    },
  };

  return {
    http,
    requests,
    paths: () =>
      requests
        .filter((url) => url.startsWith(origin))
        .map((url) => {
          const { pathname, search } = new URL(url);
          return pathname + search;
        }),
    outside,
    answered,
    peak: () => peak,
  };
}
