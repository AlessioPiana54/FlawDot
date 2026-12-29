import { randomBytes } from "node:crypto";
import type { Server } from "node:http";
import { FlawDotError } from "@flawdot/core-model";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorBody, fail, handleError } from "./errors.js";
import {
  hostGuard,
  MAX_BODY_BYTES,
  originGuard,
  pageGate,
  securityHeaders,
  tokenGate,
} from "./security.js";
import { serveInterface } from "./static.js";

/** The first port that is tried; if it is taken, the next one is. */
export const FIRST_PORT = 4317;
const PORTS_TRIED = 50;
const LOOPBACK = "127.0.0.1";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export interface WebAppOptions {
  /** The folder with the interface, already built. */
  uiDir: string;
  /** The secret of this start: the link has it, the cookie of the browser gets it. */
  token: string;
  /** The second secret: it is in the fragment of the link, never in a file that is served. A fresh one when it is left out. */
  pageSecret?: string;
  /** The port that the server listens on: the guards need it to know the names that are its own. */
  port: number;
  /** The routes of `/api`, which the next task writes. Without it every `/api` path is a 404. */
  api?: Hono;
  /** Where a stack goes. It is the terminal of this computer, and it never has the token or a key. */
  log?: (line: string) => void;
}

/** A fresh token: 32 bytes of the system's random, in a form that is safe in an address. */
export const newToken = (): string => randomBytes(32).toString("base64url");

/**
 * The server as a function of requests, so that a test can ask it with `app.request()`. The chain is: headers (on every
 * answer), `Host`, the token, `Origin`, the size of the body, then the API or the files of the interface.
 */
export function createWebApp(options: WebAppOptions): Hono {
  if (!TOKEN_PATTERN.test(options.token)) {
    throw new FlawDotError(
      "INVALID_INPUT",
      "The token of the server is too short or has odd characters.",
    );
  }
  const pageSecret = options.pageSecret ?? randomBytes(24).toString("base64url");
  const app = new Hono();
  app.use(securityHeaders());
  app.use(hostGuard(options.port));
  app.use(tokenGate(options.token));
  app.use(originGuard(options.port));
  app.use("/api/*", pageGate(pageSecret));
  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => fail(c, 413, "INVALID_INPUT", "The request is too large."),
    }),
  );
  app.route("/api", options.api ?? new Hono());
  app.use(serveInterface(options.uiDir));
  app.notFound((c) => c.json(errorBody("INVALID_INPUT", "Not found."), 404));
  app.onError(handleError(options.log ?? (() => undefined)));
  return app;
}

export interface WebServerOptions {
  uiDir: string;
  token: string;
  /** The second secret of the page (see `pageGate`). A fresh one for each server when it is left out. */
  pageSecret?: string;
  /** Where to start looking for a free port. Default 4317. */
  port?: number;
  api?: (port: number) => Hono;
  log?: (line: string) => void;
}

export interface WebServer {
  /**
   * The address to open, with the token: it is the only place where the token is written. The second secret is apart: the
   * link to open is `${url}#p=${pageSecret}`, with it in the fragment, which a browser never sends to a server.
   */
  start(): Promise<{ url: string; port: number; pageSecret: string }>;
  stop(): Promise<void>;
}

function listen(app: Hono, port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port, hostname: LOOPBACK }) as Server;
    server.once("error", reject);
    server.once("listening", () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

/** The server on the loopback interface and nowhere else, on the first free port from `port` up. */
export function createWebServer(options: WebServerOptions): WebServer {
  let running: Server | undefined;
  const pageSecret = options.pageSecret ?? newToken();
  return {
    async start() {
      if (running !== undefined) {
        throw new FlawDotError("INTERNAL", "The server is already running.");
      }
      const first = options.port ?? FIRST_PORT;
      for (let port = first; port < first + PORTS_TRIED; port += 1) {
        const app = createWebApp({
          uiDir: options.uiDir,
          token: options.token,
          pageSecret,
          port,
          ...(options.api === undefined ? {} : { api: options.api(port) }),
          ...(options.log === undefined ? {} : { log: options.log }),
        });
        try {
          running = await listen(app, port);
        } catch (error) {
          if (isInUse(error)) continue;
          throw new FlawDotError("INTERNAL", "FlawDot could not open its local server.", {
            retryable: true,
            cause: error,
          });
        }
        return {
          url: `http://${LOOPBACK}:${String(port)}/?t=${options.token}`,
          port,
          pageSecret,
        };
      }
      throw new FlawDotError(
        "INTERNAL",
        `FlawDot found no free port from ${String(first)} to ${String(first + PORTS_TRIED - 1)}.`,
        { retryable: true },
      );
    },

    async stop() {
      const server = running;
      running = undefined;
      if (server === undefined) return;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        // A stream of events that is open would keep the server up for ever.
        server.closeAllConnections();
      });
    },
  };
}

function isInUse(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === "EADDRINUSE"
  );
}
