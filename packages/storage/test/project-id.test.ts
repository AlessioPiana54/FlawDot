import { describe, expect, it } from "vitest";
import type { SessionState } from "@flawdot/core-model";
import { projectId } from "@flawdot/test-support";
import { ownerOfLogin, sharedLegacyId } from "../src/project-id.js";

// Port 3000 of localhost and a host called "localhost-3000" had one id before the Task 24a.
describe("sharedLegacyId", () => {
  it.each(["localhost~3000", "localhost-3000"])("gives the same pair for %s", (id) => {
    expect(sharedLegacyId(projectId(id))).toEqual({
      legacy: "localhost-3000",
      withPort: "localhost~3000",
      host: "localhost",
      port: "3000",
    });
  });

  it.each([
    ["a host with no port and no digits at the end", "example.com"],
    ["digits that are no port: 0", "server-0"],
    ["digits that are no port: above 65535", "server-65536"],
    ["digits with a zero in front", "server-0800"],
    ["digits that are not at the end", "a-1.example"],
  ])("gives nothing for %s", (_label, id) => {
    expect(sharedLegacyId(projectId(id))).toBeNull();
  });

  it("reads the last dash and the largest port", () => {
    expect(sharedLegacyId(projectId("my-app-65535"))).toMatchObject({
      host: "my-app",
      port: "65535",
      withPort: "my-app~65535",
    });
  });
});

describe("ownerOfLogin", () => {
  const shared = sharedLegacyId(projectId("localhost~3000"));
  if (shared === null) throw new Error("no pair");
  const state = (origins: string[], domains: string[]): SessionState => ({
    cookies: domains.map((domain) => ({
      name: "sid",
      value: "v",
      domain,
      path: "/",
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    })),
    origins: origins.map((origin) => ({ origin, localStorage: [] })),
  });

  it.each([
    ["an origin of the port", ["http://localhost:3000"], [], "port"],
    ["an origin of the port over https", ["https://localhost:3000"], [], "port"],
    ["a cookie of the host name of the port", [], ["localhost"], "port"],
    ["a cookie with a dot in front", [], [".localhost"], "port"],
    ["an origin of the host", ["http://localhost-3000"], [], "host"],
    ["a cookie of the host", [], ["localhost-3000"], "host"],
    ["both, from the origin and the cookie", ["http://localhost:3000"], ["localhost-3000"], "both"],
    ["nothing", [], [], "none"],
    ["another port of localhost only", ["http://localhost:4000"], [], "none"],
    ["the host on another port only", ["http://localhost-3000:8080"], [], "none"],
    ["other sites only", ["https://example.com"], ["example.com"], "none"],
    [
      "the port, and another site",
      ["http://localhost:3000", "https://cdn.example"],
      ["cdn.example"],
      "port",
    ],
  ])("says the owner of a login with %s", (_label, origins, domains, owner) => {
    expect(ownerOfLogin(state(origins, domains), shared)).toBe(owner);
  });
});
