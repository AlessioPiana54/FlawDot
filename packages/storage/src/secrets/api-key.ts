import { FlawDotError } from "@flawdot/core-model";

/** An API key is about a hundred characters, so a longer one is a mistake (and some stores have a limit of their own). */
export const API_KEY_MAX_LENGTH = 1024;

/**
 * What every store checks before it touches its backend, so that a key that is refused leaves the old one in place.
 * `trim` is only used to refuse a key made of spaces: what is stored is exactly what was given. The messages say what is
 * wrong with the key, and never repeat it.
 */
export function assertApiKey(key: string): void {
  if (key.trim() === "") {
    throw new FlawDotError("INVALID_INPUT", "The API key is empty");
  }
  if (key.length > API_KEY_MAX_LENGTH) {
    throw new FlawDotError(
      "INVALID_INPUT",
      `The API key is longer than ${String(API_KEY_MAX_LENGTH)} characters`,
    );
  }
}
