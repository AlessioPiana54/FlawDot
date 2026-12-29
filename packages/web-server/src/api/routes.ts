import {
  FlawDotError,
  aiModeSchema,
  analysisPlanSchema,
  projectIdSchema,
  runIdSchema,
  setFindingStateInputSchema,
  settingsPatchSchema,
  viewportNameSchema,
  type DiscoverProgress,
  type ExporterPlugin,
} from "@flawdot/core-model";
import { Hono } from "hono";
import * as z from "zod";
import { fail } from "../errors.js";
import { readBody, readParam } from "./body.js";
import type { ApiDeps } from "./deps.js";
import { serveFile, exportedFile, type ExportedFileInfo } from "./files.js";
import { createAttemptLimit, createRunRegistry } from "./limits.js";
import { streamRunEvents } from "./sse.js";

const KEY_ATTEMPTS = 10;
const KEY_WINDOW_MS = 15 * 60 * 1000;
const BUSY =
  "An analysis is already running. Wait for it to end, or stop it, then start the next one.";

const discoveryBody = z.strictObject({
  url: z.string().min(1).max(2048),
  coverage: z.enum(["page", "site"]),
  viewports: z.array(viewportNameSchema).min(1),
  ai: aiModeSchema,
  limit: z.int().min(1).max(200).default(20),
  respectRobots: z.boolean().optional(),
  countInLinks: z.boolean().optional(),
});
const keyBody = z.strictObject({ apiKey: z.string().min(1).max(512) });
const retryBody = z.strictObject({
  url: z.string().min(1).max(2048),
  viewport: viewportNameSchema,
});
const exportBody = z.strictObject({
  runId: runIdSchema,
  format: z.enum(["pdf", "markdown", "png"]),
  page: z
    .strictObject({ url: z.string().min(1).max(2048), viewport: viewportNameSchema })
    .optional(),
});
const loginBody = z.strictObject({ url: z.string().min(1).max(2048) });
const historyQuery = z.strictObject({
  projectId: projectIdSchema,
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/** The routes of `/api`: each one turns a request into one call of the Facade and the answer into JSON. No rule of the domain is here. */
export function createApi(deps: ApiDeps): Hono {
  const api = new Hono();
  const runs = createRunRegistry();
  const keyAttempts = createAttemptLimit(KEY_ATTEMPTS, KEY_WINDOW_MS, deps.now);
  const exports = new Map<string, ExportedFileInfo>();
  // Where the discovery that is going on is, for the screen that waits for it. One person uses this server, so one is enough.
  let discovering: DiscoverProgress | null = null;

  api.get("/status", async (c) => {
    const keyBackend = (await deps.system.keyBackend?.()) ?? null;
    return c.json({
      version: deps.system.version,
      hasKey: await deps.apiKey.isSet(),
      node: process.versions.node,
      browserInstalled: await deps.system.browserInstalled(),
      // Only said when the key store can say it, and only for a key that is there: the place says nothing of its value.
      ...(keyBackend === null ? {} : { keyBackend }),
    });
  });

  // The key goes in, to the store, and never comes back: not in an answer, not in an error, not in an event.
  api.put("/key", async (c) => {
    const { apiKey } = await readBody(c, keyBody, "key");
    if (!keyAttempts.take()) {
      return fail(
        c,
        429,
        "AI_RATE_LIMIT",
        "Too many attempts with a key. Wait a few minutes and try again.",
        true,
      );
    }
    return c.json({ status: await deps.apiKey.set(apiKey) });
  });
  api.delete("/key", async (c) => {
    await deps.apiKey.clear();
    return c.json({ cleared: true });
  });

  api.get("/projects", async (c) => c.json({ projects: await deps.flawdot.projects() }));

  api.get("/discovery/progress", (c) =>
    c.json({ active: discovering !== null, progress: discovering }),
  );

  api.post("/discovery", async (c) => {
    const body = await readBody(c, discoveryBody, "discovery");
    discovering = { step: "pages" };
    try {
      const result = await deps.flawdot.discover(
        body.url,
        {
          coverage: body.coverage,
          viewports: body.viewports,
          ai: body.ai,
          limit: body.limit,
          ...(body.respectRobots === undefined ? {} : { respectRobots: body.respectRobots }),
          // Counting who links to whom costs up to 20 requests, and only changes the pick when the sitemaps already fill the limit.
          countInLinks: body.countInLinks ?? body.coverage === "site",
        },
        c.req.raw.signal,
        (progress) => {
          discovering = progress;
        },
      );
      return c.json(result);
    } finally {
      discovering = null;
    }
  });

  api.post("/estimates", async (c) =>
    c.json(deps.flawdot.estimate(await readBody(c, analysisPlanSchema, "plan"))),
  );

  api.get("/settings", async (c) => c.json(await deps.flawdot.settings.get()));
  api.patch("/settings", async (c) =>
    c.json(await deps.flawdot.settings.update(await readBody(c, settingsPatchSchema, "settings"))),
  );

  api.post("/runs", async (c) => {
    const plan = await readBody(c, analysisPlanSchema, "plan");
    if (runs.current() !== undefined) return fail(c, 409, "INVALID_INPUT", BUSY);
    const handle = deps.flawdot.analyze(plan);
    runs.add(handle);
    return c.json({ runId: handle.runId }, 202);
  });

  api.get("/runs", async (c) => {
    const query = readParam(historyQuery, c.req.query(), "query");
    const wanted = query.page * query.pageSize;
    // One more than the page asks for says whether there is a next page, with no total to count.
    const all = await deps.flawdot.history(query.projectId, { limit: wanted + 1 });
    const runsOfPage = all.slice(wanted - query.pageSize, wanted);
    return c.json({
      runs: runsOfPage,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: all.length > wanted,
    });
  });

  api.get("/runs/:id/events", (c) => {
    const runId = readParam(runIdSchema, c.req.param("id"), "run id");
    const handle = runs.get(runId);
    if (handle === undefined) {
      return fail(
        c,
        404,
        "INVALID_INPUT",
        "This run is not going in this session, so it has no events.",
      );
    }
    return streamRunEvents(c, handle, c.req.header("last-event-id"));
  });

  api.post("/runs/:id/cancel", async (c) => {
    const runId = readParam(runIdSchema, c.req.param("id"), "run id");
    return c.json({ outcome: await deps.flawdot.cancelRun(runId) });
  });

  api.post("/runs/:id/retries", async (c) => {
    const runId = readParam(runIdSchema, c.req.param("id"), "run id");
    const { url, viewport } = await readBody(c, retryBody, "retry");
    if (runs.current() !== undefined) return fail(c, 409, "INVALID_INPUT", BUSY);
    const handle = deps.flawdot.retryCapture(runId, url, viewport);
    // The kernel does not throw for a capture that is not the run's or is done: it gives a handle that is over and whose `done` rejects.
    const refused = await Promise.race([
      handle.done.then(
        () => undefined,
        (error: unknown) => error,
      ),
      new Promise<void>((resolve) => setImmediate(resolve)),
    ]);
    if (refused !== undefined) throw refused;
    runs.add(handle);
    return c.json({ runId: handle.runId }, 202);
  });

  api.get("/runs/:id/report", async (c) =>
    c.json(await deps.flawdot.report(readParam(runIdSchema, c.req.param("id"), "run id"))),
  );

  api.put("/finding-states", async (c) =>
    c.json(
      await deps.flawdot.setFindingState(
        await readBody(c, setFindingStateInputSchema, "finding state"),
      ),
    ),
  );

  api.post("/exports", async (c) => {
    const { runId, format, page } = await readBody(c, exportBody, "export");
    const exporter: ExporterPlugin | undefined = deps.exporters[format];
    if (exporter === undefined) {
      throw new FlawDotError("INVALID_INPUT", `The ${format} export is not available.`);
    }
    const report = await deps.flawdot.report(runId);
    const result = await exporter.export(report, page === undefined ? {} : { page });
    const files = result.files.map((file) => {
      const info = exportedFile(runId, file);
      exports.set(info.key, info);
      return { id: info.id, name: info.name, mediaType: info.mediaType, url: info.url };
    });
    return c.json({ exportId: `${runId}-${format}`, files, skipped: result.skipped ?? [] });
  });

  api.get("/files/:runId/:fileId", async (c) => {
    const runId = readParam(runIdSchema, c.req.param("runId"), "run id");
    return serveFile(c, runId, c.req.param("fileId"), deps, exports);
  });

  api.post("/login-sessions", async (c) => {
    const { url } = await readBody(c, loginBody, "login");
    return c.json(await deps.flawdot.login(url, c.req.raw.signal));
  });

  api.delete("/login-sessions/:projectId", async (c) => {
    const projectId = readParam(projectIdSchema, c.req.param("projectId"), "project id");
    await deps.flawdot.forgetLogin(projectId);
    return c.json({ forgotten: true });
  });

  return api;
}
