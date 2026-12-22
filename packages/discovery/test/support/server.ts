import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { listenOnSafePort } from "./listen.js";

export interface TestServer {
  /** "http://127.0.0.1:<port>": the system chooses the port, and nothing but this machine can reach it. */
  readonly origin: string;
  /** Every request that came, in order. */
  readonly requests: { method: string; url: string; headers: IncomingMessage["headers"] }[];
  close(): Promise<void>;
}

export type Handler = (request: IncomingMessage, response: ServerResponse, origin: string) => void;

/** A small server on the loopback, for the tests of what goes over the wire. */
export async function startServer(handler: Handler): Promise<TestServer> {
  const requests: TestServer["requests"] = [];
  let origin = "";
  const server = createServer((request, response) => {
    requests.push({
      method: request.method ?? "",
      url: request.url ?? "",
      headers: request.headers,
    });
    handler(request, response, origin);
  });
  await listenOnSafePort(server);
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  origin = `http://127.0.0.1:${String(address.port)}`;
  return {
    origin,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}

/** The address of a port where nothing listens: a connection to it is refused. */
export async function closedOrigin(): Promise<string> {
  const server = await startServer(() => undefined);
  const { origin } = server;
  await server.close();
  return origin;
}
