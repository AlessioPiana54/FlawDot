import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FlawDotError, type KeyVault, type SessionState } from "@flawdot/core-model";
import { projectId, rejectionOf } from "@flawdot/test-support";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "../src/index.js";
import { openSession, sealSession } from "../src/session-crypto.js";
import { CANARY, noRestrict, useFolders } from "./secrets.support.js";

// Up to the Task 24a the port of a project was written after "-": port 3000 of localhost and a host called "localhost-3000"
// had one id, "localhost-3000", and one folder, `sessions/project-localhost-3000`, for their saved login. Now they are two
// projects, and the login in that folder goes to the one that it names, never to the other.
const newFolder = useFolders();
const LOG_IN_AGAIN = "The saved login of this site cannot be read: log in again.";
const port = projectId("localhost~3000");
const host = projectId("localhost-3000");

/** A login of `origin` (with a cookie of `domain`), or of nobody when both are left out. */
function login(
  value: string,
  where: { origin?: string; domain?: string } = {
    origin: "http://localhost:3000",
    domain: "localhost",
  },
): SessionState {
  return {
    cookies:
      where.domain === undefined
        ? []
        : [
            {
              name: "sid",
              value,
              domain: where.domain,
              path: "/",
              expires: -1,
              httpOnly: true,
              secure: false,
              sameSite: "Lax",
            },
          ],
    origins:
      where.origin === undefined
        ? []
        : [{ origin: where.origin, localStorage: [{ name: "token", value }] }],
  };
}
const ofPort = (value = CANARY) => login(value);
const ofHost = (value = CANARY) =>
  login(value, { origin: "http://localhost-3000", domain: "localhost-3000" });

async function setup(keys: KeyVault = createMemoryKeyVault()) {
  const root = join(newFolder(), "store");
  const store = createDirectoryArtifactStore(root, { restrict: noRestrict, keys });
  // The key of the vault, made now: the logins that an earlier version left are sealed with it.
  const realKey = (await keys.get()) ?? (await keys.getOrCreate());
  const file = (id: string): string =>
    join(root, "sessions", `project-${id}`, "storage-state.json");
  /** A login as an earlier version left it, in the folder of `id`: sealed for `id`, or in the clear. */
  const leave = (id: string, state: SessionState, clear = false): string => {
    mkdirSync(join(root, "sessions", `project-${id}`), { recursive: true });
    writeFileSync(
      file(id),
      clear ? JSON.stringify(state) : sealSession(realKey, id, JSON.stringify(state)),
    );
    return file(id);
  };
  return { store, key: realKey, file, leave };
}

describe("the login that an earlier version left in the folder that two projects shared", () => {
  it("goes to the port when it is a login of the port: sealed again for the new id, and the old file removed", async () => {
    const { store, key, file, leave } = await setup();
    leave("localhost-3000", ofPort());

    expect(await store.loadSession(port)).toEqual(ofPort());

    expect(existsSync(file("localhost-3000"))).toBe(false);
    const text = readFileSync(file("localhost~3000"), "utf8");
    expect(openSession(key, "localhost~3000", text)).toBe(JSON.stringify(ofPort()));
    expect(await store.loadSession(host)).toBeNull();
  });

  it("goes to the port when it was saved in the clear, and is sealed for the new id", async () => {
    const { store, key, file, leave } = await setup();
    leave("localhost-3000", ofPort(), true);

    expect(await store.loadSession(port)).toEqual(ofPort());

    const text = readFileSync(file("localhost~3000"), "utf8");
    expect(openSession(key, "localhost~3000", text)).toBe(JSON.stringify(ofPort()));
  });

  it("goes to the port also when the host asks first, and the host gets nothing", async () => {
    const { store, file, leave } = await setup();
    leave("localhost-3000", ofPort());

    expect(await store.loadSession(host)).toBeNull();

    expect(existsSync(file("localhost-3000"))).toBe(false);
    expect(await store.loadSession(port)).toEqual(ofPort());
  });

  it("knows the port from a cookie of the host name alone, with a dot in front", async () => {
    const { store, leave } = await setup();
    const cookieOnly = login(CANARY, { domain: ".localhost" });
    leave("localhost-3000", cookieOnly);

    expect(await store.loadSession(port)).toEqual(cookieOnly);
  });

  it("stays with the host when it is a login of the host called localhost-3000", async () => {
    const { store, file, leave } = await setup();
    leave("localhost-3000", ofHost());

    expect(await store.loadSession(port)).toBeNull();

    expect(existsSync(file("localhost-3000"))).toBe(true);
    expect(existsSync(file("localhost~3000"))).toBe(false);
    expect(await store.loadSession(host)).toEqual(ofHost());
  });

  it("is not moved when nothing in it names either: the port has no login, and nothing is given away", async () => {
    const { store, file, leave } = await setup();
    const nobody = login(CANARY, {});
    leave("localhost-3000", nobody);

    expect(await store.loadSession(port)).toBeNull();

    expect(existsSync(file("localhost-3000"))).toBe(true);
    expect(existsSync(file("localhost~3000"))).toBe(false);
  });

  it("is given to neither when it names both: the port has none, and the host is asked to log in again", async () => {
    const { store, file, leave } = await setup();
    const both = login(CANARY, { origin: "http://localhost:3000", domain: "localhost-3000" });
    leave("localhost-3000", both);

    expect(await store.loadSession(port)).toBeNull();
    const error = await rejectionOf(() => store.loadSession(host));

    expect(error.message).toBe(LOG_IN_AGAIN);
    expect(existsSync(file("localhost-3000"))).toBe(true);
  });

  it("is never given to the host when it could not be moved to the port", async () => {
    const memory = createMemoryKeyVault();
    await memory.getOrCreate();
    // The key can be read but not handed out to seal (a keyring that fails on that call): the move cannot be made.
    const vault: KeyVault = {
      get: () => memory.get(),
      getOrCreate: () => Promise.reject(new FlawDotError("INTERNAL", "no")),
      clear: () => memory.clear(),
    };
    const { store, file, leave } = await setup(vault);
    leave("localhost-3000", ofPort());

    const error = await rejectionOf(() => store.loadSession(host));

    expect(error.message).toBe(LOG_IN_AGAIN);
    expect(existsSync(file("localhost-3000"))).toBe(true);
    expect(await store.loadSession(port)).toBeNull();
  });

  it("is dropped, and the login that the port has of its own kept, when both are there", async () => {
    const { store, file, leave } = await setup();
    leave("localhost~3000", ofPort("new"));
    leave("localhost-3000", ofPort("old"));

    expect(await store.loadSession(port)).toEqual(ofPort("new"));

    expect(existsSync(file("localhost-3000"))).toBe(false);
  });

  it("is removed by a clear of the port, so it never comes back to either", async () => {
    const { store, leave } = await setup();
    leave("localhost-3000", ofPort());

    await store.clearSession(port);

    expect(await store.loadSession(port)).toBeNull();
    expect(await store.loadSession(host)).toBeNull();
  });

  it("is replaced by a save of the port", async () => {
    const { store, file, leave } = await setup();
    leave("localhost-3000", ofPort("old"));

    await store.saveSession(port, ofPort("new"));

    expect(await store.loadSession(port)).toEqual(ofPort("new"));
    expect(existsSync(file("localhost-3000"))).toBe(false);
  });

  it("goes to the port before a save of the host takes the folder", async () => {
    const { store, leave } = await setup();
    leave("localhost-3000", ofPort("port"));

    await store.saveSession(host, ofHost("host"));

    expect(await store.loadSession(port)).toEqual(ofPort("port"));
    expect(await store.loadSession(host)).toEqual(ofHost("host"));
  });

  it("is not looked for by another port of the same host", async () => {
    const { store, leave } = await setup();
    leave(
      "localhost-4000",
      login(CANARY, { origin: "http://localhost:4000", domain: "localhost" }),
    );

    expect(await store.loadSession(port)).toBeNull();
    expect(await store.loadSession(projectId("localhost~4000"))).toEqual(
      login(CANARY, { origin: "http://localhost:4000", domain: "localhost" }),
    );
  });

  it("does not open in the folder of another port: a file sealed for another id stays unreadable", async () => {
    const { store, key, file, leave } = await setup();
    leave("localhost~3000", ofPort());
    writeFileSync(
      file("localhost~3000"),
      sealSession(key, "localhost-4000", JSON.stringify(ofPort())),
    );

    const error = await rejectionOf(() => store.loadSession(port));

    expect(error.message).toBe(LOG_IN_AGAIN);
  });

  it("keeps the folder of a host whose name ends with a dash and digits, with its own login", async () => {
    const { store, file, leave } = await setup();
    const server = login(CANARY, { origin: "http://server-1234", domain: "server-1234" });
    leave("server-1234", server);

    expect(await store.loadSession(projectId("server-1234"))).toEqual(server);
    expect(await store.loadSession(projectId("server~1234"))).toBeNull();

    expect(existsSync(file("server-1234"))).toBe(true);
  });

  it("never swaps the logins of the two projects once both are saved", async () => {
    const { store } = await setup();

    await store.saveSession(port, ofPort("port"));
    await store.saveSession(host, ofHost("host"));

    expect(await store.loadSession(port)).toEqual(ofPort("port"));
    expect(await store.loadSession(host)).toEqual(ofHost("host"));
    expect(store.sessionPath(port)).not.toBe(store.sessionPath(host));
  });
});
