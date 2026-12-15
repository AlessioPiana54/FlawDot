import { createGzip } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFetchHttpClient } from "../src/fetch-http.js";
import { failure, never } from "./support/errors.js";
import { closedOrigin, startServer, type TestServer } from "./support/server.js";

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

describe("createFetchHttpClient: nothing is left running", () => {
  it("clears its timer when the answer is in, so that nothing holds the process", async () => {
    vi.useFakeTimers();
    try {
      const http = createFetchHttpClient({
        fetchImpl: () =>
          Promise.resolve(new Response("ok", { headers: { "content-type": "text/html" } })),
      });
      await http.get("http://example.test/", never);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks with redirect: manual, so that a redirect is never followed by the library", async () => {
    let seen: RequestInit | undefined;
    const http = createFetchHttpClient({
      fetchImpl: (_url, init) => {
        seen = init;
        return Promise.resolve(new Response("ok", { headers: { "content-type": "text/html" } }));
      },
    });
    await http.get("http://example.test/", never);
    expect(seen?.redirect).toBe("manual");
    expect(seen?.method).toBe("GET");
  });
});

describe("createFetchHttpClient", () => {
  it("gives the status, the type, the body and the address of a page", async () => {
    const server = await serve((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<p>héllo</p>");
    });
    const http = createFetchHttpClient();

    const response = await http.get(`${server.origin}/page`, never);

    expect(response).toEqual({
      status: 200,
      url: `${server.origin}/page`,
      contentType: "text/html; charset=utf-8",
      body: "<p>héllo</p>",
      location: null,
      truncated: false,
    });
  });

  it("sends a GET and only that, and says who it is", async () => {
    const server = await serve((_req, res) => res.end("ok"));
    await createFetchHttpClient().get(`${server.origin}/x?y=1`, never);
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]).toMatchObject({ method: "GET", url: "/x?y=1" });
    expect(String(server.requests[0]?.headers["user-agent"])).toContain("FlawDot");
    expect(server.requests[0]?.headers.cookie).toBeUndefined();
    expect(server.requests[0]?.headers.authorization).toBeUndefined();
  });

  it("gives an error status as an answer, not as a failure", async () => {
    const server = await serve((_req, res) => {
      res.writeHead(404, { "content-type": "text/html" }).end("not here");
    });
    const response = await createFetchHttpClient().get(`${server.origin}/x`, never);
    expect(response).toMatchObject({ status: 404, body: "not here" });
  });

  it("does not follow a redirect: it gives it, with where it goes", async () => {
    const other = await serve((_req, res) => res.end("other"));
    const server = await serve((_req, res) => {
      res.writeHead(302, { location: `${other.origin}/away` }).end("moved");
    });

    const response = await createFetchHttpClient().get(`${server.origin}/x`, never);

    expect(response).toMatchObject({
      status: 302,
      body: "",
      location: `${other.origin}/away`,
    });
    expect(other.requests).toHaveLength(0);
  });

  it("gives a relative location as the server wrote it", async () => {
    const server = await serve((_req, res) => {
      res.writeHead(301, { location: "/target" }).end();
    });
    const response = await createFetchHttpClient().get(`${server.origin}/x`, never);
    expect(response.location).toBe("/target");
  });

  describe("size", () => {
    it("cuts a body that does not end, and closes the connection", async () => {
      let closed = false;
      const server = await serve((_req, res) => {
        res.writeHead(200, { "content-type": "text/html" });
        const timer = setInterval(() => res.write("<a href='/x'>".repeat(1000)), 1);
        res.on("close", () => {
          clearInterval(timer);
          closed = true;
        });
      });
      const http = createFetchHttpClient({ maxBytes: 100_000 });

      const response = await http.get(`${server.origin}/x`, never);

      expect(response.truncated).toBe(true);
      expect(response.body.length).toBeLessThanOrEqual(100_000);
      expect(response.body.length).toBeGreaterThan(50_000);
      await vi.waitFor(() => expect(closed).toBe(true));
    });

    it("counts the bytes after they are decompressed: a small file that is large is cut", async () => {
      const server = await serve((_req, res) => {
        res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
        const gzip = createGzip();
        gzip.pipe(res);
        gzip.end(Buffer.alloc(20 * 1024 * 1024, 97));
      });
      const http = createFetchHttpClient({ maxBytes: 1024 * 1024 });

      const response = await http.get(`${server.origin}/bomb`, never);

      expect(response.truncated).toBe(true);
      expect(response.body.length).toBeLessThanOrEqual(1024 * 1024);
    });

    it("does not say that a body that is exactly the size allowed was cut", async () => {
      const server = await serve((_req, res) => {
        res.writeHead(200, { "content-type": "text/html" }).end("a".repeat(1000));
      });
      const response = await createFetchHttpClient({ maxBytes: 1000 }).get(
        `${server.origin}/x`,
        never,
      );
      expect(response).toMatchObject({ truncated: false });
      expect(response.body).toHaveLength(1000);
    });
  });

  describe("what is not text", () => {
    it("is not read: an image gives an empty body and its type", async () => {
      const server = await serve((_req, res) => {
        res.writeHead(200, { "content-type": "image/png" }).end(Buffer.alloc(5000, 1));
      });
      const response = await createFetchHttpClient().get(`${server.origin}/x.png`, never);
      expect(response).toMatchObject({ status: 200, body: "", contentType: "image/png" });
    });

    it.each([
      "text/plain",
      "text/xml",
      "application/xml",
      "application/xhtml+xml",
      "application/rss+xml",
    ])("%s is read", async (type) => {
      const server = await serve((_req, res) => {
        res.writeHead(200, { "content-type": type }).end("hello");
      });
      expect((await createFetchHttpClient().get(`${server.origin}/x`, never)).body).toBe("hello");
    });

    it("a body with no type is read as text", async () => {
      const server = await serve((_req, res) => {
        res.removeHeader("content-type");
        res.end("hello");
      });
      expect((await createFetchHttpClient().get(`${server.origin}/x`, never)).body).toBe("hello");
    });

    it("bytes that are not UTF-8 do not make it fail", async () => {
      const server = await serve((_req, res) => {
        res
          .writeHead(200, { "content-type": "text/html" })
          .end(Buffer.from([0x3c, 0xff, 0xfe, 0x3e]));
      });
      const response = await createFetchHttpClient().get(`${server.origin}/x`, never);
      expect(response.body.startsWith("<")).toBe(true);
    });
  });

  describe("failures", () => {
    it("says UNREACHABLE for a port where nothing listens, and names only the origin", async () => {
      const origin = await closedOrigin();
      const error = await failure(
        createFetchHttpClient().get(`${origin}/secret?token=SECRET`, never),
      );
      expect(error.code).toBe("UNREACHABLE");
      expect(error.message).toContain(origin);
      expect(error.message).not.toContain("secret");
      expect(error.message).not.toContain("SECRET");
    });

    it("says TIMEOUT when the server does not answer, in the time given", async () => {
      const server = await serve(() => undefined); // it never answers
      const error = await failure(
        createFetchHttpClient({ timeoutMs: 100 }).get(`${server.origin}/x?token=SECRET`, never),
      );
      expect(error.code).toBe("TIMEOUT");
      expect(error.message).not.toContain("SECRET");
    });

    it("says TIMEOUT when the body does not end, too", async () => {
      const server = await serve((_req, res) => {
        res.writeHead(200, { "content-type": "text/html" });
        res.write("<p>start");
      });
      const error = await failure(
        createFetchHttpClient({ timeoutMs: 100 }).get(`${server.origin}/x`, never),
      );
      expect(error.code).toBe("TIMEOUT");
    });

    it("says CANCELLED when the signal is aborted while it waits, and drops the request", async () => {
      let closed = false;
      const server = await serve((_req, res) => {
        res.on("close", () => {
          closed = true;
        });
      });
      const controller = new AbortController();
      const work = createFetchHttpClient().get(`${server.origin}/x`, controller.signal);
      setTimeout(() => controller.abort(), 30);
      expect((await failure(work)).code).toBe("CANCELLED");
      await vi.waitFor(() => expect(closed).toBe(true));
    });

    it("says CANCELLED without sending anything when the signal was aborted before", async () => {
      const server = await serve((_req, res) => res.end("ok"));
      const controller = new AbortController();
      controller.abort();
      const error = await failure(
        createFetchHttpClient().get(`${server.origin}/x`, controller.signal),
      );
      expect(error.code).toBe("CANCELLED");
      expect(server.requests).toHaveLength(0);
    });

    it("does not leave a listener on the signal of the caller", async () => {
      const server = await serve((_req, res) => res.end("ok"));
      const controller = new AbortController();
      let added = 0;
      let removed = 0;
      const signal = {
        get aborted() {
          return controller.signal.aborted;
        },
        addEventListener: (type: "abort", listener: () => void, options?: { once?: boolean }) => {
          added += 1;
          controller.signal.addEventListener(type, listener, options);
        },
        removeEventListener: (type: "abort", listener: () => void) => {
          removed += 1;
          controller.signal.removeEventListener(type, listener);
        },
      };
      await createFetchHttpClient().get(`${server.origin}/x`, signal);
      expect(added).toBe(1);
      expect(removed).toBe(1);
    });

    it.each(["file:///etc/passwd", "ftp://example.com/x", "javascript:alert(1)", "not a url"])(
      "refuses %s as INVALID_INPUT before it sends anything",
      async (address) => {
        const error = await failure(createFetchHttpClient().get(address, never));
        expect(error.code).toBe("INVALID_INPUT");
      },
    );
  });
});
