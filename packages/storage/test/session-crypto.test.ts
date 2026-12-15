import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SESSION_LIMITS } from "@flawdot/core-model";
import { isSealedSession, openSession, sealSession } from "../src/session-crypto.js";

// The seal of a saved login: AES-256-GCM, a new nonce for every seal, and the project bound to it. Nothing here touches a
// disk or a keyring: bytes in, text out.

const key = (): Uint8Array => randomBytes(32);
const PLAIN = JSON.stringify({ cookies: [], origins: [] });
const project = "example.com";

/** The text with one character of its body changed to another valid one. */
function flip(text: string, at: number): string {
  return `${text.slice(0, at)}${text[at] === "A" ? "B" : "A"}${text.slice(at + 1)}`;
}

describe("sealSession and openSession", () => {
  it("gives back what was sealed, for the same key and the same project", () => {
    const k = key();
    expect(openSession(k, project, sealSession(k, project, PLAIN))).toBe(PLAIN);
  });

  it("keeps what is sealed out of the text: no word of the plaintext, only the prefix and base64url", () => {
    const secret = "SENTINEL-cookie-value-1234";
    const sealed = sealSession(key(), project, `{"cookies":[{"value":"${secret}"}]}`);
    expect(sealed).not.toContain(secret);
    expect(sealed).not.toContain("cookies");
    expect(sealed).toMatch(/^FDSESS1\.[A-Za-z0-9_-]+$/);
  });

  it("uses a new nonce for every seal, so one text sealed twice is two different texts", () => {
    const k = key();
    const first = sealSession(k, project, PLAIN);
    const second = sealSession(k, project, PLAIN);
    expect(first).not.toBe(second);
    expect(openSession(k, project, first)).toBe(PLAIN);
    expect(openSession(k, project, second)).toBe(PLAIN);
  });

  it("keeps text that is not ASCII whole", () => {
    const k = key();
    const text = JSON.stringify({ value: "caffè — 日本語 🙂" });
    expect(openSession(k, project, sealSession(k, project, text))).toBe(text);
  });

  it("gives nothing for another key", () => {
    const sealed = sealSession(key(), project, PLAIN);
    expect(openSession(key(), project, sealed)).toBeNull();
  });

  it("gives nothing for another project: a file copied to the folder of another site is no login there", () => {
    const k = key();
    const sealed = sealSession(k, "example.com", PLAIN);
    expect(openSession(k, "example.org", sealed)).toBeNull();
    expect(openSession(k, "example.com", sealed)).toBe(PLAIN);
  });

  it("gives nothing when one character of the nonce, the tag or the body is changed", () => {
    const k = key();
    const sealed = sealSession(k, project, PLAIN);
    const body = sealed.slice("FDSESS1.".length);
    // 12 bytes of nonce and 16 of tag are the first 38 characters of base64url; the body follows.
    for (const at of [0, 10, 16, 30, 37, 38, body.length - 1]) {
      const changed = `FDSESS1.${flip(body, at)}`;
      expect(openSession(k, project, changed), `character ${String(at)}`).toBeNull();
    }
  });

  it("gives nothing for any other character at the end, even one that changes no byte of what is sealed", () => {
    const k = key();
    // 27 bytes of text and 28 of nonce and tag are 55 bytes: the last character of the 74 holds two bits that no byte uses
    const sealed = sealSession(k, project, PLAIN);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const same = alphabet
      .split("")
      .filter(
        (c) => c !== sealed.at(-1) && openSession(k, project, sealed.slice(0, -1) + c) !== null,
      );
    expect(same).toEqual([]);
  });

  it("gives nothing for a text that is cut short, empty, or without the prefix", () => {
    const k = key();
    const sealed = sealSession(k, project, PLAIN);
    expect(openSession(k, project, sealed.slice(0, sealed.length - 4))).toBeNull();
    expect(openSession(k, project, "FDSESS1.")).toBeNull();
    expect(openSession(k, project, "FDSESS1.AAAA")).toBeNull();
    expect(openSession(k, project, "")).toBeNull();
    expect(openSession(k, project, sealed.slice("FDSESS1.".length))).toBeNull();
    expect(openSession(k, project, PLAIN)).toBeNull();
  });

  it("gives nothing for a text that has characters outside base64url, or is too long to be a login", () => {
    const k = key();
    expect(
      openSession(k, project, "FDSESS1.@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@"),
    ).toBeNull();
    const tooLong = `FDSESS1.${"A".repeat(SESSION_LIMITS.totalChars * 3)}`;
    expect(openSession(k, project, tooLong)).toBeNull();
  });

  it("refuses to seal with a key that is not 32 bytes, and never opens with one", () => {
    expect(() => sealSession(randomBytes(31), project, PLAIN)).toThrow();
    expect(() => sealSession(randomBytes(33), project, PLAIN)).toThrow();
    const sealed = sealSession(key(), project, PLAIN);
    expect(openSession(randomBytes(31), project, sealed)).toBeNull();
    expect(openSession(randomBytes(33), project, sealed)).toBeNull();
  });

  it("does not put the key, the project or the plaintext in the error of a refused key", () => {
    const secret = "SENTINEL-plain";
    try {
      sealSession(randomBytes(5), "project-name", secret);
      expect.unreachable();
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(secret);
      expect(String((error as Error).message)).not.toContain("project-name");
    }
  });
});

describe("isSealedSession", () => {
  it("tells a sealed login from a plaintext one by the prefix alone", () => {
    expect(isSealedSession(sealSession(key(), project, PLAIN))).toBe(true);
    expect(isSealedSession(PLAIN)).toBe(false);
    expect(isSealedSession("")).toBe(false);
    expect(isSealedSession("FDSESS1")).toBe(false);
  });
});
