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
/** A compressed file that is asked for as such (a sitemap): by its type, or by its address ending in `.xml.gz`. */
const GZIP_TYPE = /^application\/(?:x-)?gzip/i;
const GZIP_ADDRESS = /\.xml\.gz$/i;

function concatenate(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

interface Read {
  readonly bytes: Uint8Array;
  /** There was more than `max`: the rest was not read, and the connection is closed. */
  readonly truncated: boolean;
}

/** Reads a stream in pieces, up to `max` bytes. */
async function readCapped(stream: ReadableStream<Uint8Array>, max: number): Promise<Read> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = max - total;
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
  return { bytes: concatenate(chunks, total), truncated };
}

/** The two bytes that every gzip file begins with. */
const isGzipFile = (bytes: Uint8Array): boolean => bytes[0] === 0x1f && bytes[1] === 0x8b;

/** A file that is compressed inside another is read down to this many layers (a server that compresses a `.gz` again). */
const MAX_LAYERS = 2;
const NOTHING: Read = { bytes: new Uint8Array(0), truncated: false };

/**
 * The bytes of a compressed file, unpacked, at most `max` of them. The file itself is read up to `max` too (a sitemap
 * of more than that, compressed, is not worth reading), and what comes out is counted after it is unpacked, so a
 * small file that is a bomb is cut as soon as it has given `max`. It is unpacked again while it begins with the gzip
 * bytes, up to {@link MAX_LAYERS} times: a file that does not begin with them is taken as it is (`fetch` unpacks what
 * the server says is `content-encoding: gzip` by itself, and that is not unpacked twice). A file that is not valid, or
 * has more layers, is empty, and not an error: a sitemap that cannot be read is left out.
 */
async function readCompressed(stream: ReadableStream<Uint8Array>, max: number): Promise<Read> {
  let current = await readCapped(stream, max);
  if (current.truncated) return { bytes: NOTHING.bytes, truncated: true };
  for (let layer = 0; isGzipFile(current.bytes); layer += 1) {
    if (layer === MAX_LAYERS) return NOTHING;
    try {
      const unpacked = new Blob([current.bytes])
        .stream()
        .pipeThrough(new DecompressionStream("gzip"));
      current = await readCapped(unpacked, max);
    } catch {
      return NOTHING;
    }
    // Cut while it is still a compressed file inside: there is no text in it to give.
    if (current.truncated && isGzipFile(current.bytes))
      return { bytes: NOTHING.bytes, truncated: true };
  }
  return current;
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
        const compressed = GZIP_TYPE.test(contentType) || GZIP_ADDRESS.test(target.pathname);
        const readable =
          !redirects && (compressed || contentType === "" || TEXT_TYPE.test(contentType));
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

        const { bytes, truncated } = compressed
          ? await readCompressed(response.body, maxBytes)
          : await readCapped(response.body, maxBytes);
        return { ...base, body: new TextDecoder("utf-8").decode(bytes), truncated };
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
