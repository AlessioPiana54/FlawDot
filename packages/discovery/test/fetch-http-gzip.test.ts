import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFetchHttpClient } from "../src/fetch-http.js";
import { never } from "./support/errors.js";
import { startServer, type TestServer } from "./support/server.js";

// Tests that read inputs of megabytes, or start servers, are given more than the default 5 s: a runner that is
// busy with other work (the browser tests) can take several times longer, and slow is not what they check.
vi.setConfig({ testTimeout: 30_000 });

const open: TestServer[] = [];
const serve = async (...args: Parameters<typeof startServer>): Promise<TestServer> => {
  const server = await startServer(...args);
  open.push(server);
  return server;
};
afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => server.close()));
});

const SITEMAP = `<urlset><url><loc>https://example.com/a</loc></url></urlset>`;

/** A server that answers every path with these bytes and this type. */
const answering = (body: Buffer | string, type: string, extra: Record<string, string> = {}) =>
  serve((_req, res) => {
    res.writeHead(200, { "content-type": type, ...extra }).end(body);
  });

describe("createFetchHttpClient: a sitemap that is compressed", () => {
  it("reads a file whose address ends in .xml.gz", async () => {
    const server = await answering(gzipSync(SITEMAP), "application/gzip");
    const response = await createFetchHttpClient().get(`${server.origin}/sitemap.xml.gz`, never);
    expect(response).toMatchObject({ status: 200, body: SITEMAP, truncated: false });
  });

  it("reads it whatever type the server says, when the address ends in .xml.gz", async () => {
    for (const type of ["application/octet-stream", "application/x-gzip", "binary/octet-stream"]) {
      const server = await answering(gzipSync(SITEMAP), type);
      const response = await createFetchHttpClient().get(`${server.origin}/s.xml.gz`, never);
      expect(response.body, type).toBe(SITEMAP);
    }
  });

  it("reads it by its type alone, on an address that does not say .gz", async () => {
    for (const type of ["application/gzip", "application/x-gzip", "Application/GZIP"]) {
      const server = await answering(gzipSync(SITEMAP), type);
      const response = await createFetchHttpClient().get(`${server.origin}/sitemap`, never);
      expect(response.body, type).toBe(SITEMAP);
    }
  });

  it("does not unpack twice what the server already sent with content-encoding: the library did it", async () => {
    // `fetch` takes content-encoding off by itself: what arrives is the XML, and it has no gzip header to unpack.
    const server = await answering(gzipSync(SITEMAP), "application/gzip", {
      "content-encoding": "gzip",
    });
    const response = await createFetchHttpClient().get(`${server.origin}/sitemap.xml.gz`, never);
    expect(response.body).toBe(SITEMAP);
  });

  it("reads as text a .xml.gz that is not compressed", async () => {
    const server = await answering(SITEMAP, "application/xml");
    const response = await createFetchHttpClient().get(`${server.origin}/sitemap.xml.gz`, never);
    expect(response.body).toBe(SITEMAP);
  });

  it("reads as text a file that begins with the first gzip byte and is not a gzip file", async () => {
    const server = await answering(Buffer.from("not a gzip file"), "application/gzip");
    const response = await createFetchHttpClient().get(`${server.origin}/s.xml.gz`, never);
    expect(response.body).toBe("not a gzip file");
  });

  it("reads a file that is compressed twice, as a server that compresses a .gz again sends it", async () => {
    const server = await answering(gzipSync(gzipSync(SITEMAP)), "application/gzip");
    const response = await createFetchHttpClient().get(`${server.origin}/s.xml.gz`, never);
    expect(response).toMatchObject({ body: SITEMAP, truncated: false });
  });

  it("does not read a file that is compressed three times", async () => {
    const server = await answering(gzipSync(gzipSync(gzipSync(SITEMAP))), "application/gzip");
    const response = await createFetchHttpClient().get(`${server.origin}/s.xml.gz`, never);
    expect(response.body).toBe("");
  });

  it("cuts a bomb inside two layers at the size allowed", async () => {
    // The inner file is stored, not packed, so the outer layer is small and gives 20 MB of a compressed file at once.
    const bomb = gzipSync(gzipSync(Buffer.alloc(20 * 1024 * 1024, 97), { level: 0 }));
    const server = await answering(bomb, "application/gzip");
    const response = await createFetchHttpClient({ maxBytes: 1024 * 1024 }).get(
      `${server.origin}/bomb.xml.gz`,
      never,
    );
    expect(response.truncated).toBe(true);
    expect(response.body).toBe(""); // what was cut is a compressed file: there is no text in it
  });

  it("gives an empty body, and no error, for a file that is not valid", async () => {
    const corrupt = Buffer.concat([
      Buffer.from([0x1f, 0x8b, 8, 0]),
      Buffer.from("garbage".repeat(20)),
    ]);
    const truncated = gzipSync(SITEMAP.repeat(50)).subarray(0, 20);
    for (const bytes of [corrupt, truncated, Buffer.from([0x1f, 0x8b])]) {
      const server = await answering(bytes, "application/gzip");
      const response = await createFetchHttpClient().get(`${server.origin}/s.xml.gz`, never);
      expect(response).toMatchObject({ status: 200, body: "", truncated: false });
    }
  });

  it("counts the bytes after they are unpacked: a small file that is large is cut", async () => {
    const bomb = gzipSync(Buffer.alloc(20 * 1024 * 1024, 97));
    expect(bomb.length).toBeLessThan(100 * 1024);
    const server = await answering(bomb, "application/gzip");
    const response = await createFetchHttpClient({ maxBytes: 1024 * 1024 }).get(
      `${server.origin}/bomb.xml.gz`,
      never,
    );
    expect(response.truncated).toBe(true);
    expect(response.body.length).toBeLessThanOrEqual(1024 * 1024);
    expect(response.body.length).toBeGreaterThan(512 * 1024);
  });

  it("does not say that a file that unpacks to exactly the size allowed was cut", async () => {
    const server = await answering(gzipSync("a".repeat(1000)), "application/gzip");
    const response = await createFetchHttpClient({ maxBytes: 1000 }).get(
      `${server.origin}/x.xml.gz`,
      never,
    );
    expect(response).toMatchObject({ truncated: false });
    expect(response.body).toHaveLength(1000);
  });

  it("does not read a file that is larger than the size allowed even before it is unpacked", async () => {
    const noise = Buffer.from(Array.from({ length: 5000 }, (_, n) => (n * 7919) % 251));
    const server = await answering(gzipSync(noise, { level: 0 }), "application/gzip");
    const response = await createFetchHttpClient({ maxBytes: 1000 }).get(
      `${server.origin}/big.xml.gz`,
      never,
    );
    expect(response).toMatchObject({ status: 200, body: "", truncated: true });
  });

  it("does not unpack what is not asked for: a text page that begins with the gzip bytes stays text", async () => {
    const server = await answering(gzipSync(SITEMAP), "text/html");
    const response = await createFetchHttpClient().get(`${server.origin}/page`, never);
    expect(response.body).not.toBe(SITEMAP);
  });

  it("is a timeout, and not an empty file, when the server stops in the middle", async () => {
    const server = await serve((_req, res) => {
      res.writeHead(200, { "content-type": "application/gzip" });
      res.write(gzipSync(SITEMAP.repeat(100)).subarray(0, 10)); // and never the rest
    });
    const http = createFetchHttpClient({ timeoutMs: 150 });
    await expect(http.get(`${server.origin}/s.xml.gz`, never)).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });

  it("is a cancel when the caller cancels in the middle", async () => {
    const server = await serve((_req, res) => {
      res.writeHead(200, { "content-type": "application/gzip" });
      res.write(gzipSync(SITEMAP.repeat(100)).subarray(0, 10));
    });
    const controller = new AbortController();
    const pending = createFetchHttpClient().get(`${server.origin}/s.xml.gz`, controller.signal);
    setTimeout(() => {
      controller.abort();
    }, 100);
    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
  });

  it("leaves a plain .xml alone", async () => {
    const server = await answering(SITEMAP, "application/xml");
    const response = await createFetchHttpClient().get(`${server.origin}/sitemap.xml`, never);
    expect(response.body).toBe(SITEMAP);
  });
});
