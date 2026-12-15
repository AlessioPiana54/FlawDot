/**
 * The seal of a saved login: AES-256-GCM, a new nonce for every seal, and the project bound to the text (an
 * authenticated extra, `AAD`), so that a file copied to the folder of another site does not open there.
 *
 * The sealed text is one token: `FDSESS1.` and then base64url of the nonce (12 bytes), the tag (16 bytes) and the
 * encrypted text. The version is in the prefix, so a later format is another prefix. A plaintext login is JSON and starts
 * with `{`, so the two are told apart by the prefix alone and are never confused.
 *
 * It is pure: no file, no key store. A failure to open says nothing but "no" (`null`): the
 * reasons (a wrong key, another project, a changed byte, a cut text) are one answer, and nothing of the input is kept in
 * an error.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { SESSION_LIMITS } from "@flawdot/core-model";

const PREFIX = "FDSESS1.";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
/** The length of the key of a login: AES-256. */
export const LOGIN_KEY_BYTES = 32;

// The most a sealed login can be: the plaintext is at most `totalChars` characters, each of up to 3 bytes of UTF-8, plus
// the nonce and the tag, in base64url (4 characters for 3 bytes). A longer text is not a login, and is not decoded.
/** The most a file of a saved login can hold, sealed or not: a longer file is not read, it is not a login. */
export const SESSION_FILE_MAX_BYTES =
  PREFIX.length + Math.ceil(((SESSION_LIMITS.totalChars * 3 + NONCE_BYTES + TAG_BYTES) * 4) / 3);

const BASE64URL = /^[A-Za-z0-9_-]*$/;

const associatedData = (projectId: string): Buffer =>
  Buffer.from(`flawdot-login-v1\0${projectId}`, "utf8");

export function isSealedSession(text: string): boolean {
  return text.startsWith(PREFIX);
}

/** Throws (with a fixed message) when `key` is not 32 bytes: a bug of the caller, never a thing to seal with anyway. */
export function sealSession(key: Uint8Array, projectId: string, plaintext: string): string {
  // `createCipheriv` refuses a key of another length too, but with a message of its own: this one is fixed.
  if (key.length !== LOGIN_KEY_BYTES) {
    throw new Error("The key of a login must be 32 bytes");
  }
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(projectId));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64url");
}

/** The plaintext, or `null` for anything that is not a login sealed with this key for this project. Never throws. */
export function openSession(key: Uint8Array, projectId: string, text: string): string | null {
  if (
    key.length !== LOGIN_KEY_BYTES ||
    !isSealedSession(text) ||
    text.length > SESSION_FILE_MAX_BYTES
  ) {
    return null;
  }
  const encoded = text.slice(PREFIX.length);
  // `Buffer.from(..., "base64url")` skips what it cannot read, so a changed character is not noticed there: the shape is
  // checked first, and the tag does the rest.
  if (!BASE64URL.test(encoded)) {
    return null;
  }
  const raw = Buffer.from(encoded, "base64url");
  // The last character of base64url can hold bits that no byte uses: another character there gives the same bytes. Only
  // the one text that these bytes are written as opens, so a changed file never opens, whichever character was changed.
  if (raw.length < NONCE_BYTES + TAG_BYTES || raw.toString("base64url") !== encoded) {
    return null;
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, NONCE_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(associatedData(projectId));
    decipher.setAuthTag(raw.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(raw.subarray(NONCE_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
