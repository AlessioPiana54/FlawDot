import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { isUnsafePort, listenOnSafePort } from "../src/listen.js";

const servers = new Set<ReturnType<typeof createServer>>();
const make = () => {
  const server = createServer();
  servers.add(server);
  return server;
};
afterEach(async () => {
  for (const server of servers) {
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  servers.clear();
});

describe("isUnsafePort", () => {
  it.each([80, 1023, 1720, 1723, 6000, 6667, 10080])("refuses %i", (port) => {
    expect(isUnsafePort(port)).toBe(true);
  });
  it.each([1024, 3000, 8080, 49152, 65535])("accepts %i", (port) => {
    expect(isUnsafePort(port)).toBe(false);
  });
});

describe("listenOnSafePort", () => {
  it("gives the port that the server listens on", async () => {
    const server = make();
    const port = await listenOnSafePort(server);
    expect(server.listening).toBe(true);
    expect(port).toBeGreaterThan(1023);
    expect(isUnsafePort(port)).toBe(false);
  });

  it("lets go of a port that is refused and asks for another one", async () => {
    const server = make();
    const seen: number[] = [];
    await listenOnSafePort(server, {
      unsafe: (candidate) => {
        seen.push(candidate);
        return seen.length < 3;
      },
    });
    expect(seen).toHaveLength(3);
    expect(server.listening).toBe(true);
  });

  it("gives up with a clear error when every port is refused", async () => {
    const server = make();
    await expect(listenOnSafePort(server, { unsafe: () => true })).rejects.toThrow(
      "No port that a browser accepts",
    );
    expect(server.listening).toBe(false);
  });
});
