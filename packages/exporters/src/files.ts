import { randomUUID } from "node:crypto";
import { copyFile, rename, rm, writeFile } from "node:fs/promises";
import { FlawDotError } from "@flawdot/core-model";

// A file is written beside its place and then moved there, so a crash never leaves a half file where a person looks. The
// error says what failed and never where: a path is not for a message that may reach a chat.

const failure = (what: string, cause: unknown): FlawDotError =>
  new FlawDotError("INTERNAL", `Could not ${what}`, { cause });

/** True when the error is that the file is not there. */
export const isMissing = (error: unknown): boolean =>
  typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";

async function viaTemporary(
  path: string,
  make: (temporary: string) => Promise<void>,
): Promise<void> {
  const temporary = `${path}.${randomUUID().slice(0, 8)}.part`;
  try {
    await make(temporary);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** Copies a file to its place. A source that is not there is the caller's to handle: the error is passed as it is. */
export async function copyInto(source: string, path: string): Promise<void> {
  try {
    await viaTemporary(path, (temporary) => copyFile(source, temporary));
  } catch (error) {
    if (isMissing(error)) throw error;
    throw failure("copy the annotated picture", error);
  }
}

export async function writeTextInto(path: string, text: string): Promise<void> {
  try {
    await viaTemporary(path, (temporary) => writeFile(temporary, text, "utf8"));
  } catch (error) {
    throw failure("write the report", error);
  }
}

export async function writeBytesInto(path: string, bytes: Uint8Array): Promise<void> {
  try {
    await viaTemporary(path, (temporary) => writeFile(temporary, bytes));
  } catch (error) {
    throw failure("write the report", error);
  }
}
