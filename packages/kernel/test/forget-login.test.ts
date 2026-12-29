import { FlawDotError, type LoginSession, type ProjectId } from "@flawdot/core-model";
import { rejectionOf } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { makeKernel } from "./support/fakes.js";

const cleared = () => {
  const ids: ProjectId[] = [];
  return { ids, sessions: { clearSession: (id: ProjectId) => Promise.resolve(void ids.push(id)) } };
};

describe("forgetLogin", () => {
  it("forgets the saved login of the project", async () => {
    const { ids, sessions } = cleared();
    const { kernel, storage } = makeKernel({ sessions });
    const project = await storage.projects.getOrCreate("https://app.example.com");
    await kernel.forgetLogin(project.id);
    expect(ids).toEqual([project.id]);
  });

  it("refuses an id that is not one, and touches nothing", async () => {
    const { ids, sessions } = cleared();
    const { kernel } = makeKernel({ sessions });
    const error = await rejectionOf(() => kernel.forgetLogin("../etc" as ProjectId));
    expect(error).toBeInstanceOf(FlawDotError);
    expect((error as FlawDotError).code).toBe("INVALID_INPUT");
    expect(ids).toEqual([]);
  });

  it("refuses while the login window of that site is open, which would save it again", async () => {
    const { ids, sessions } = cleared();
    let finish: () => void = () => undefined;
    const login: LoginSession = {
      login: () => new Promise((resolve) => (finish = () => resolve({ saved: true }))),
    };
    const { kernel, storage } = makeKernel({ sessions, login });
    const opened = kernel.login("https://app.example.com/login");
    const project = await storage.projects.getOrCreate("https://app.example.com");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const error = await rejectionOf(() => kernel.forgetLogin(project.id));
    expect((error as FlawDotError).code).toBe("INVALID_INPUT");
    expect(ids).toEqual([]);
    finish();
    await opened;
    await kernel.forgetLogin(project.id);
    expect(ids).toEqual([project.id]);
  });

  it("says a failure of the store in words that tell nothing of it", async () => {
    const { kernel } = makeKernel({
      sessions: { clearSession: () => Promise.reject(new Error("a path of the disk failed")) },
    });
    const error = (await rejectionOf(() =>
      kernel.forgetLogin("app.example.com" as ProjectId),
    )) as FlawDotError;
    expect(error.code).toBe("INTERNAL");
    expect(error.message).toBe("The saved login could not be forgotten.");
  });
});
