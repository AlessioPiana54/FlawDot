import { isFlawDotError, type FlawDotErrorCode } from "@flawdot/core-model";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** What every failure of the API looks like, whatever went wrong. The UI reads `code` and `retryable`, a person reads `message`. */
export interface ErrorBody {
  readonly error: {
    readonly code: FlawDotErrorCode;
    readonly message: string;
    readonly retryable: boolean;
  };
}

/** The status of the response for each code of FlawDot. The code stays in the body, so the status is only for a proxy or a log. */
export const STATUS_OF_CODE: Readonly<Record<FlawDotErrorCode, ContentfulStatusCode>> = {
  INVALID_INPUT: 400,
  UNREACHABLE: 502,
  TIMEOUT: 504,
  LOGIN_REQUIRED: 409,
  AI_AUTH: 424,
  AI_RATE_LIMIT: 429,
  AI_BAD_RESPONSE: 502,
  CANCELLED: 409,
  INTERNAL: 500,
};

export const errorBody = (
  code: FlawDotErrorCode,
  message: string,
  retryable = false,
): ErrorBody => ({
  error: { code, message, retryable },
});

/** A response of the API that is an error, with the status and the shape of every other one. */
export function fail(
  c: Context,
  status: ContentfulStatusCode,
  code: FlawDotErrorCode,
  message: string,
  retryable = false,
): Response {
  return c.json(errorBody(code, message, retryable), status);
}

const UNEXPECTED =
  "FlawDot failed unexpectedly. Try again; the details are in the log of the terminal.";

/**
 * The one place where a thrown error becomes a response. A `FlawDotError` is written for the user: it goes out as it is.
 * Anything else may hold a path, a name from the page or a secret: the browser gets a fixed sentence, and the stack goes to
 * the log of this computer only.
 */
export function handleError(log: (line: string) => void) {
  return (error: Error, c: Context): Response => {
    if (isFlawDotError(error)) {
      if (error.code === "INTERNAL") log(error.stack ?? error.message);
      const shape = error.toShape();
      return c.json(
        errorBody(shape.code, shape.message, shape.retryable),
        STATUS_OF_CODE[error.code],
      );
    }
    if (error instanceof HTTPException) {
      const status = error.status === 413 || error.status === 404 ? error.status : 400;
      const message =
        status === 413
          ? "The request is too large."
          : status === 404
            ? "Not found."
            : "The request is not valid.";
      return fail(c, status, "INVALID_INPUT", message);
    }
    log(error.stack ?? error.message);
    return fail(c, 500, "INTERNAL", UNEXPECTED);
  };
}
