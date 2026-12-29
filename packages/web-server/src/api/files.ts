import { readFile, stat } from "node:fs/promises";
import { type ExportedFile } from "@flawdot/core-model";
import type { Context } from "hono";
import { fail } from "./../errors.js";
import type { ApiDeps } from "./deps.js";

/** A file that an export wrote and that the API gave an id: only these can be asked for under `export-`. */
export interface ExportedFileInfo {
  /** `<runId>/<id>`: where it is looked up. */
  readonly key: string;
  readonly id: string;
  readonly name: string;
  /** The type that the export registered. It is fixed here: what the file is called says nothing of how it is served. */
  readonly mediaType: string;
  readonly url: string;
}

/** The only types that are ever sent, with the way the browser should take each one. */
const SERVED: Readonly<Record<string, { type: string; download: boolean }>> = {
  "application/pdf": { type: "application/pdf", download: true },
  "text/markdown": { type: "text/markdown; charset=utf-8", download: true },
  "image/png": { type: "image/png", download: false },
};

const baseName = (path: string): string => path.split(/[\\/]/).at(-1) ?? "";

export function exportedFile(runId: string, file: ExportedFile): ExportedFileInfo {
  const name = baseName(file.path);
  const id = `export-${name}`;
  return {
    key: `${runId}/${id}`,
    id,
    name,
    mediaType: file.mediaType,
    url: `/api/files/${runId}/${encodeURIComponent(id)}`,
  };
}

const notFound = (c: Context): Response => fail(c, 404, "INVALID_INPUT", "Not found.");

async function bytes(path: string): Promise<Uint8Array | undefined> {
  try {
    if (!(await stat(path)).isFile()) return undefined;
    return new Uint8Array(await readFile(path));
  } catch {
    return undefined;
  }
}

/**
 * A file of a run, by its id and never by a path. The id of a picture is its place in the report (`screenshot-0`,
 * `annotated-2`); the id of an export is the one that the export got when it was made. What the id says is looked up
 * here, so nothing that the client sends is ever joined to a folder, and the type of the answer is fixed.
 */
export async function serveFile(
  c: Context,
  runId: string,
  fileId: string,
  deps: Pick<ApiDeps, "flawdot" | "artifacts">,
  exports: ReadonlyMap<string, ExportedFileInfo>,
): Promise<Response> {
  const picture = /^(screenshot|annotated)-(\d{1,4})$/.exec(fileId);
  if (picture !== null) {
    const report = await deps.flawdot.report(runId as Parameters<typeof deps.flawdot.report>[0]);
    const page = report.pages[Number(picture[2])];
    const path = picture[1] === "screenshot" ? page?.screenshot?.path : page?.annotatedPath;
    const body = path === undefined || path === null ? undefined : await bytes(path);
    if (body === undefined) return notFound(c);
    return new Response(body, { status: 200, headers: { "Content-Type": "image/png" } });
  }

  const info = exports.get(`${runId}/${fileId}`);
  if (info === undefined) return notFound(c);
  let path: string;
  try {
    path = deps.artifacts.pathFor(
      runId as Parameters<typeof deps.artifacts.pathFor>[0],
      "export",
      info.name,
    );
  } catch {
    return notFound(c);
  }
  const body = await bytes(path);
  if (body === undefined) return notFound(c);
  const served = SERVED[info.mediaType] ?? { type: "application/octet-stream", download: true };
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": served.type,
      "Content-Disposition": `${served.download ? "attachment" : "inline"}; filename="${info.name}"`,
    },
  });
}
