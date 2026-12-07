import { FlawDotError, originOf, type AbortSignalLike } from "@flawdot/core-model";
import { cancelled, isRedirect, type HttpClient, type HttpResponse } from "./http.js";

export const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_BODY_BYTES = 5 * 1024 * 1024;

export interface FetchHttpOptions {
  /** For the whole request, the body included. */
  timeoutMs?: number;
  /** Of the body, after it is decompressed. */
  maxBytes?: number;
  fetchImpl?: typeof fetch;
}

/** What is read as text: HTML, XML (sitemaps), plain text (robots.txt). The rest is not worth reading. */
const TEXT_TYPE = /^(?:text\/|application\/(?:[\w.-]+\+)?xml)/i;

function concatenate(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * The real client, on the `fetch` of Node. A GET with a fixed user agent, no cookies and no credentials, and
 * `redirect: "manual"`: a redirect comes back as it is. The body is read in pieces and cut at `maxBytes` of decoded text
 * (so a small file that unpacks into a huge one is cut too), and the connection is closed when it is. Failures carry a
 * message that names the origin and nothing else: a path or a query can hold a token.
 */
export function createFetchHttpClient(options: FetchHttpOptions = {}): HttpClient {
  const { timeoutMs = REQUEST_TIMEOUT_MS, maxBytes = MAX_BODY_BYTES, fetchImpl = fetch } = options;

  return {
    async get(url, signal: AbortSignalLike): Promise<HttpResponse> {
      let target: URL;
      try {
        target = new URL(url);
      } catch {
        throw new FlawDotError("INVALID_INPUT", "Only http and https addresses can be read.");
      }
      if (target.protocol !== "http:" && target.protocol !== "https:") {
        throw new FlawDotError("INVALID_INPUT", "Only http and https addresses can be read.");
      }
      if (signal.aborted) throw cancelled();

      const controller = new AbortController();
      let timedOut = false;
      const abort = (): void => {
        controller.abort();
      };
      signal.addEventListener("abort", abort, { once: true });
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      try {
        const response = await fetchImpl(target, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "user-agent": "FlawDot-discovery",
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8",
          },
        });
        const contentType = response.headers.get("content-type") ?? "";
        const redirects = isRedirect(response.status);
        const readable = !redirects && (contentType === "" || TEXT_TYPE.test(contentType));
        const base = {
          status: response.status,
          url,
          contentType,
          location: response.headers.get("location"),
        };
        if (!readable || response.body === null) {
          await response.body?.cancel();
          return { ...base, body: "", truncated: false };
        }

        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        let truncated = false;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const room = maxBytes - total;
          if (value.byteLength > room) {
            chunks.push(value.subarray(0, room));
            total += room;
            truncated = true;
            await reader.cancel();
            break;
          }
          chunks.push(value);
          total += value.byteLength;
        }
        const body = new TextDecoder("utf-8").decode(concatenate(chunks, total));
        return { ...base, body, truncated };
      } catch (error) {
        if (error instanceof FlawDotError) throw error;
        if (signal.aborted) throw cancelled();
        if (timedOut) {
          throw new FlawDotError(
            "TIMEOUT",
            `${originOf(url)} took longer than ${String(timeoutMs / 1000)} s to answer.`,
            { cause: error },
          );
        }
        throw new FlawDotError(
          "UNREACHABLE",
          `Could not reach ${originOf(url)}. Is your dev server running?`,
          { cause: error },
        );
      } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      }
    },
  };
}
