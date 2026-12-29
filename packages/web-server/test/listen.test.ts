import { request as httpRequest } from "node:http";
import { createServer, connect, type Server } from "node:net";
import { networkInterfaces } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { createWebServer, newToken, type WebServer } from "../src/index.js";
import { makeHarness } from "./support/app.js";

const running: WebServer[] = [];
const blockers: Server[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.stop()));
  await Promise.all(
    blockers
      .splice(0)
      .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

async function start(port: number, uiDir: string, token = newToken()) {
  const server = createWebServer({ uiDir, token, port });
  running.push(server);
  return { ...(await server.start()), token };
}

/** A GET with the Host that the test chooses: `fetch` does not let a script lie about it. */
function get(port: number, host: string, headers: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path: "/", headers: { host, ...headers } },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("the server that listens", () => {
  it("opens on 127.0.0.1 and gives the link with the token, which is in no other place", async () => {
    const h = await makeHarness();
    try {
      const { url, port, token } = await start(46100, h.uiDir);
      expect(url).toBe(`http://127.0.0.1:${String(port)}/?t=${token}`);
      expect(port).toBeGreaterThanOrEqual(46100);
    } finally {
      await h.cleanup();
    }
  });

  it("answers over the socket: a request with the cookie, a wrong Host and no cookie", async () => {
    const h = await makeHarness();
    try {
      const { port, token } = await start(46110, h.uiDir);
      expect(await get(port, `127.0.0.1:${String(port)}`)).toBe(401);
      expect(
        await get(port, `127.0.0.1:${String(port)}`, { cookie: `flawdot_session=${token}` }),
      ).toBe(200);
      expect(await get(port, "evil.example", { cookie: `flawdot_session=${token}` })).toBe(421);
    } finally {
      await h.cleanup();
    }
  });

  it("takes the next port when the first is in use", async () => {
    const h = await makeHarness();
    try {
      const blocker = createServer();
      blockers.push(blocker);
      await new Promise<void>((resolve) => blocker.listen(46120, "127.0.0.1", resolve));
      const { port } = await start(46120, h.uiDir);
      expect(port).toBe(46121);
    } finally {
      await h.cleanup();
    }
  });

  it("does not listen on another interface of the machine", async () => {
    const h = await makeHarness();
    try {
      const { port } = await start(46130, h.uiDir);
      const other = Object.values(networkInterfaces())
        .flat()
        .find((entry) => entry !== undefined && entry.family === "IPv4" && !entry.internal);
      if (other === undefined) return; // no network interface besides the loopback: nothing to check here
      const reached = await new Promise<boolean>((resolve) => {
        const socket = connect({ host: other.address, port, timeout: 1500 });
        socket.once("connect", () => {
          socket.destroy();
          resolve(true);
        });
        socket.once("error", () => resolve(false));
        socket.once("timeout", () => {
          socket.destroy();
          resolve(false);
        });
      });
      expect(reached).toBe(false);
    } finally {
      await h.cleanup();
    }
  });

  it("stops: nothing answers on the port afterwards, and it can start again", async () => {
    const h = await makeHarness();
    try {
      const server = createWebServer({ uiDir: h.uiDir, token: newToken(), port: 46140 });
      const { port } = await server.start();
      await server.stop();
      await server.stop(); // twice is fine
      await expect(get(port, `127.0.0.1:${String(port)}`)).rejects.toBeDefined();
      const again = await server.start();
      expect(again.port).toBe(port);
      await server.stop();
    } finally {
      await h.cleanup();
    }
  });

  it("refuses to start twice, and a token that is too short or odd", async () => {
    const h = await makeHarness();
    try {
      const server = createWebServer({ uiDir: h.uiDir, token: newToken(), port: 46150 });
      running.push(server);
      await server.start();
      await expect(server.start()).rejects.toMatchObject({ code: "INTERNAL" });
      const weak = createWebServer({ uiDir: h.uiDir, token: "short", port: 46160 });
      await expect(weak.start()).rejects.toMatchObject({ code: "INVALID_INPUT" });
      const odd = createWebServer({ uiDir: h.uiDir, token: `${newToken()}"; x=1`, port: 46170 });
      await expect(odd.start()).rejects.toMatchObject({ code: "INVALID_INPUT" });
    } finally {
      await h.cleanup();
    }
  });
});

describe("the token", () => {
  it("is different at every start and long enough to guess in no lifetime", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newToken()));
    expect(tokens.size).toBe(50);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
