import { FlawDotError, parseOrThrow } from "@flawdot/core-model";
import type { Context } from "hono";
import type * as z from "zod";

/**
 * The JSON body of a request, checked against a schema. A body that is not JSON, or that says it is something else, is an
 * error of the request with the shape of every error. Asking for `application/json` also keeps a form of another site from
 * posting here: a form cannot send that type without a preflight, and this server answers no preflight.
 */
export async function readBody<S extends z.ZodType>(
  c: Context,
  schema: S,
  what = "request",
): Promise<z.output<S>> {
  const type = c.req.header("content-type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(type)) {
    throw new FlawDotError(
      "INVALID_INPUT",
      "The request must be JSON (Content-Type: application/json).",
    );
  }
  let value: unknown;
  try {
    value = await c.req.json();
  } catch {
    throw new FlawDotError("INVALID_INPUT", "The body of the request is not valid JSON.");
  }
  return parseOrThrow(schema, value, { what });
}

/** A value of the address (`:id`, `?page=`), checked against a schema. */
export function readParam<S extends z.ZodType>(
  schema: S,
  value: unknown,
  what: string,
): z.output<S> {
  return parseOrThrow(schema, value, { what });
}
