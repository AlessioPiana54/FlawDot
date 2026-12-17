import { FlawDotError } from "@flawdot/core-model";

/**
 * Every `INTERNAL` error of the secret stores says one of these and nothing else: not the key, not a path, not the text
 * of the system. What the keyring, the file system or `icacls` says can hold any of them, so it is never forwarded, and it
 * is not kept as `cause` either (a dump with `showHidden` would print it).
 */
export type SecretErrorMessage =
  | "The API key could not be read from the system keyring"
  | "The API key could not be saved in the system keyring"
  | "The API key could not be removed from the system keyring"
  | "The API key is being changed by another process"
  | "The lock of the API key could not be made"
  | "The key file could not be read"
  | "The key file is not valid"
  | "The key file could not be written"
  | "The key file could not be made private"
  | "The key file could not be removed"
  | "The login key could not be read"
  | "The login key could not be saved"
  | "The login key could not be removed"
  | "The login key is being made by another process";

export function secretError(message: SecretErrorMessage): FlawDotError {
  return new FlawDotError("INTERNAL", message);
}

/** Runs `op`. A `FlawDotError` (the key was refused, a store said what is wrong) passes; anything else becomes `message`. */
export async function guarded<T>(
  message: SecretErrorMessage,
  op: () => Promise<T> | T,
): Promise<T> {
  try {
    return await op();
  } catch (error) {
    throw error instanceof FlawDotError ? error : secretError(message);
  }
}
