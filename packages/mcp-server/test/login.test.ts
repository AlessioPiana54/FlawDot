import { afterEach, describe, expect, it, vi } from "vitest";
import { FlawDotError, type AbortSignalLike, type ProjectId } from "@flawdot/core-model";
import { UNEXPECTED } from "../src/result.js";
import { connect, textOf, type ConnectOptions, type Connected } from "./support/connect.js";

let current: Connected | undefined;
const start = async (options: ConnectOptions = {}): Promise<Connected> => {
  current = await connect({}, options);
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const PROJECT = "shop.example" as ProjectId;
const loginCall = (url: string) => ({ name: "flawdot_login", arguments: { url } });

describe("flawdot_login", () => {
  it("is listed with a description that says a window opens and the user logs in by hand", async () => {
    const { client } = await start();

    const { tools } = await client.listTools();

    const login = tools.find((tool) => tool.name === "flawdot_login");
    expect(login?.title).toBe("Log in to a site");
    expect(login?.description).toContain("window");
    expect(login?.description).toContain("by hand");
    expect(login?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    });
    expect(login?.inputSchema.required).toEqual(["url"]);
  });

  it("opens the login of the address, waits for the window to close and says that the login was saved", async () => {
    const login = vi.fn((_url: string, _signal?: AbortSignalLike) =>
      Promise.resolve({ saved: true, projectId: PROJECT }),
    );
    const { client } = await start({ kernel: { login } });

    const result = await client.callTool(loginCall("https://shop.example/account"));

    expect(result.isError).toBeFalsy();
    expect(login).toHaveBeenCalledOnce();
    expect(login.mock.calls[0]?.[0]).toBe("https://shop.example/account");
    const text = textOf(result);
    expect(text).toContain("saved");
    expect(text).toContain("https://shop.example");
    expect(text).toContain(PROJECT);
    expect(text).toContain("flawdot_analyze");
  });

  it("does not repeat the path or the query of the address it was given", async () => {
    const login = vi.fn(() => Promise.resolve({ saved: true, projectId: PROJECT }));
    const { client } = await start({ kernel: { login } });

    const result = await client.callTool(loginCall("https://shop.example/a?token=SECRET-WORD"));

    expect(textOf(result)).not.toContain("SECRET-WORD");
  });

  it("says that nothing was saved when the window closed without a login", async () => {
    const login = vi.fn(() => Promise.resolve({ saved: false, projectId: PROJECT }));
    const { client } = await start({ kernel: { login } });

    const result = await client.callTool(loginCall("https://shop.example/"));

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("nothing was saved");
    expect(textOf(result)).not.toContain("Login saved");
  });

  it("gives the kernel the signal of the call, so a client that cancels closes the window", async () => {
    let seen: AbortSignalLike | undefined;
    const login = vi.fn((_url: string, signal?: AbortSignalLike) => {
      seen = signal;
      return Promise.resolve({ saved: true, projectId: PROJECT });
    });
    const { client } = await start({ kernel: { login } });

    await client.callTool(loginCall("https://shop.example/"));

    expect(seen).toBeDefined();
    expect(seen?.aborted).toBe(false);
  });

  it("tells the error of the kernel with its hint, for a login that was cancelled", async () => {
    const login = vi.fn(() =>
      Promise.reject(new FlawDotError("CANCELLED", "The login was stopped.")),
    );
    const { client } = await start({ kernel: { login } });

    const result = await client.callTool(loginCall("https://shop.example/"));

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("The login was stopped.");
  });

  it("tells the error for a site whose login is already open", async () => {
    const login = vi.fn(() =>
      Promise.reject(
        new FlawDotError("INVALID_INPUT", "A login window is already open for this site."),
      ),
    );
    const { client } = await start({ kernel: { login } });

    const result = await client.callTool(loginCall("https://shop.example/"));

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("already open");
  });

  it("gives a fixed sentence for any other error and keeps the detail in the log", async () => {
    const login = vi.fn(() => Promise.reject(new Error("EACCES C:\\Users\\me\\secret")));
    const { client, logs } = await start({ kernel: { login } });

    const result = await client.callTool(loginCall("https://shop.example/"));

    expect(textOf(result)).toBe(UNEXPECTED);
    expect(logs.join("\n")).toContain("secret");
  });
});

describe("a page that needs a login", () => {
  it("tells to call flawdot_login, because it can now be done", async () => {
    const { client } = await start({
      kernel: {
        analyze: () => {
          throw new FlawDotError("LOGIN_REQUIRED", "The page asks for a login.");
        },
      },
    });

    const result = await client.callTool({
      name: "flawdot_analyze",
      arguments: { url: "http://localhost:3000/" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("flawdot_login");
    expect(textOf(result)).not.toContain("cannot");
  });
});
