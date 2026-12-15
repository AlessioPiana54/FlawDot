import { isFlawDotError, type AbortSignalLike, type FlawDotError } from "@flawdot/core-model";

/** A signal that is never aborted. */
export const never: AbortSignalLike = new AbortController().signal;

/** The `FlawDotError` that a promise rejects with. It fails, with the cause, if the promise does not reject with one. */
export async function failure(work: Promise<unknown>): Promise<FlawDotError> {
  const error = await work.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!isFlawDotError(error)) {
    throw new Error("it did not fail with a FlawDotError", { cause: error });
  }
  return error;
}
