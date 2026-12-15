import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SESSION_LIMITS, type SessionState } from "@flawdot/core-model";
import { projectId, rejectionOf } from "@flawdot/test-support";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "../src/index.js";
import { SESSION_FILE_MAX_BYTES } from "../src/session-crypto.js";
import { CANARY, noRestrict, useFolders } from "./secrets.support.js";

// The session storage and IndexedDB of a site are kept in the same sealed file as the cookies: the format has not changed.
const newFolder = useFolders();
const site = projectId("example.com");

const login = (extra: object = {}): SessionState => ({
  cookies: [],
  origins: [
    {
      origin: "https://example.com",
      localStorage: [],
      sessionStorage: [{ name: "token", value: CANARY }],
      indexedDB: [
        {
          name: "auth",
          version: 3,
          stores: [
            {
              name: "tokens",
              autoIncrement: false,
              keyPath: "id",
              records: [
                { value: { id: 1, token: CANARY } },
                { keyEncoded: { d: "2026-12-15" }, value: 1 },
              ],
              indexes: [],
            },
          ],
        },
      ],
      ...extra,
    },
  ],
});

function setup() {
  const store = createDirectoryArtifactStore(join(newFolder(), "store"), {
    restrict: noRestrict,
    keys: createMemoryKeyVault(),
  });
  return { store, path: () => store.sessionPath(site) };
}

describe("a login with session storage and IndexedDB, at rest", () => {
  it("is sealed with the same prefix, holds none of its values in the file, and comes back whole", async () => {
    const { store, path } = setup();

    await store.saveSession(site, login());

    const text = readFileSync(path(), "utf8");
    expect(text.startsWith("FDSESS1.")).toBe(true);
    expect(text).not.toContain(CANARY);
    expect(await store.loadSession(site)).toEqual(login());
  });

  it("keeps a login that is nearer to the top than the old top allowed", async () => {
    const { store } = setup();
    const big = login({
      sessionStorage: [{ name: "pad", value: "x".repeat(SESSION_LIMITS.valueChars) }],
    });
    const origin = big.origins[0];
    const heavy = {
      ...big,
      origins: [
        {
          ...origin,
          indexedDB: [
            {
              name: "d",
              version: 1,
              stores: [
                {
                  name: "s",
                  autoIncrement: true,
                  records: Array.from({ length: 100 }, () => ({
                    value: "y".repeat(SESSION_LIMITS.valueChars),
                  })),
                  indexes: [],
                },
              ],
            },
          ],
        },
      ],
    } as SessionState;
    expect(JSON.stringify(heavy).length).toBeGreaterThan(512 * 1024);

    await store.saveSession(site, heavy);

    expect(await store.loadSession(site)).toEqual(heavy);
  });

  it("refuses a login over the top, and writes nothing", async () => {
    const { store } = setup();
    const origin = login().origins[0];
    const over = {
      cookies: [],
      origins: [
        {
          ...origin,
          sessionStorage: undefined,
          indexedDB: [
            {
              name: "d",
              version: 1,
              stores: [
                {
                  name: "s",
                  autoIncrement: true,
                  records: [{ value: "z".repeat(SESSION_LIMITS.totalChars) }],
                  indexes: [],
                },
              ],
            },
          ],
        },
      ],
    } as SessionState;

    const error = await rejectionOf(() => store.saveSession(site, over));

    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect(await store.loadSession(site)).toBeNull();
  });

  it("opens a file of the largest size a login may have", () => {
    expect(SESSION_FILE_MAX_BYTES).toBeGreaterThan(SESSION_LIMITS.totalChars);
  });
});
