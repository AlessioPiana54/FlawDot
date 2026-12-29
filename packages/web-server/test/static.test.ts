import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeHarness, TOKEN, type Harness } from "./support/app.js";

let h: Harness;
beforeEach(async () => {
  h = await makeHarness();
});
afterEach(async () => {
  await h.cleanup();
});

describe("the files of the interface", () => {
  it("gives the page for the root and for a route of the interface", async () => {
    for (const path of ["/", "/report/abc", "/settings"]) {
      const response = await h.ask(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(await response.text()).toContain("<title>FlawDot</title>");
    }
  });

  it.each([
    ["/assets/app.js", "text/javascript; charset=utf-8"],
    ["/assets/style.css", "text/css; charset=utf-8"],
    ["/assets/mystery.xyz", "application/octet-stream"],
  ])("gives %s with the type %s", async (path, type) => {
    const response = await h.ask(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(type);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("gives no body for a HEAD", async () => {
    const response = await h.ask("/assets/app.js", { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });

  it("says 404 for a file that is not there, and does not answer a path that looks like a file with the page", async () => {
    const response = await h.ask("/assets/missing.js");
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("does not serve a change of the files: only GET and HEAD", async () => {
    const response = await h.ask("/assets/app.js", { method: "POST" });
    expect(response.status).toBe(404);
  });
});

describe("a path that tries to leave the folder (traversal)", () => {
  const paths = [
    "/../outside.txt",
    "/..%2Foutside.txt",
    "/%2e%2e/outside.txt",
    "/%2E%2E%2Foutside.txt",
    "/assets/../../outside.txt",
    "/assets/..%2f..%2foutside.txt",
    "/assets/%2e%2e/%2e%2e/outside.txt",
    "/%5c..%5coutside.txt",
    "/..%5coutside.txt",
    "/assets/..%255c..%255coutside.txt",
    "/%00",
    "/assets/app.js%00.png",
    "//outside.txt",
    "/./outside.txt",
    "/%c0%ae%c0%ae/outside.txt",
    "/..;/outside.txt",
  ];

  it.each(paths)("does not give the file for %s", async (path) => {
    const response = await h.ask(path);
    const text = await response.text();
    expect(text).not.toContain("NOT FOR THE BROWSER");
    // A path that is only odd falls back on the page of the interface; one that goes out never gives a file.
    expect([200, 404]).toContain(response.status);
  });

  it("gives a 404 for the ones that clearly try to leave, and never the contents of the files in other folders", async () => {
    for (const path of [
      "/../outside.txt",
      "/..%2Foutside.txt",
      "/%2e%2e/outside.txt",
      "/%5c..%5coutside.txt",
    ]) {
      expect((await h.ask(path)).status, path).toBe(404);
    }
  });

  it("does not give a file that starts with a dot", async () => {
    for (const path of ["/.env", "/assets/.env", "/.git/config"]) {
      const response = await h.ask(path);
      expect(await response.text(), path).not.toContain("SECRET=1");
      expect(response.status, path).toBe(404);
    }
  });

  it("does not follow a link that points outside the folder", async () => {
    try {
      await symlink(h.secretFile, join(h.uiDir, "assets", "link.txt"));
    } catch {
      return; // Windows without the right to make links: nothing to check on this machine.
    }
    const response = await h.ask("/assets/link.txt");
    expect(await response.text()).not.toContain("NOT FOR THE BROWSER");
    expect(response.status).toBe(404);
  });

  it("does not follow a folder that is a link to the outside", async () => {
    try {
      await symlink(h.dir, join(h.uiDir, "out"), "junction");
    } catch {
      return;
    }
    const response = await h.ask("/out/outside.txt");
    expect(await response.text()).not.toContain("NOT FOR THE BROWSER");
  });
});

describe("a folder that is not built", () => {
  it("says so, with the shape of an error, and not with a path", async () => {
    await writeFile(join(h.dir, "marker"), "x");
    const { createWebApp } = await import("../src/index.js");
    const app = createWebApp({ uiDir: join(h.dir, "no-such-ui"), token: TOKEN, port: 4400 });
    const response = await app.request("http://127.0.0.1:4400/", {
      headers: { host: "127.0.0.1:4400", cookie: `flawdot_session=${TOKEN}` },
    });
    expect(response.status).toBe(404);
    const body = JSON.stringify(await response.json());
    expect(body).toContain("not built");
    expect(body).not.toContain(h.dir);
  });

  it("works for a folder that has no index.html: a route is a 404", async () => {
    const empty = join(h.dir, "empty-ui");
    await mkdir(empty);
    const { createWebApp } = await import("../src/index.js");
    const app = createWebApp({ uiDir: empty, token: TOKEN, port: 4400 });
    const response = await app.request("http://127.0.0.1:4400/anything", {
      headers: { host: "127.0.0.1:4400", cookie: `flawdot_session=${TOKEN}` },
    });
    expect(response.status).toBe(404);
  });
});
