// A copy of packages/test-support/src/listen.ts (tested there): this package may import only core-model (A1).
import type { Server } from "node:net";

// Ports that `fetch` (the "bad ports" of the WHATWG standard) and Chromium (`ERR_UNSAFE_PORT`) refuse to talk to. A server
// that asks the system for any port can be given one of these: on Windows the dynamic range may start at 1024 (it does on
// the machine of the author) and the ports are given one after the other, so 1720 and 1723 came up in a full run.
// Below 1024 no port is given to a server that asks for any.
const UNSAFE_PORTS: ReadonlySet<number> = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669,
  6679, 6697, 10080,
]);

/** True for a port that a browser or `fetch` will not connect to. */
export const isUnsafePort = (port: number): boolean => port < 1024 || UNSAFE_PORTS.has(port);

/**
 * Starts `server` on a free port of 127.0.0.1 that a browser and `fetch` accept, and gives the port. A port that they
 * refuse is let go and another is asked for. `unsafe` is for the tests of this function.
 */
export async function listenOnSafePort(
  server: Server,
  {
    host = "127.0.0.1",
    unsafe = isUnsafePort,
  }: { host?: string; unsafe?: (port: number) => boolean } = {},
): Promise<number> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, host, () => {
        server.off("error", reject);
        resolve();
      });
    });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("The server has no port");
    if (!unsafe(address.port)) return address.port;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  throw new Error("No port that a browser accepts was given to the server");
}
