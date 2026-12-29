import type { spawn } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { chromiumInstalled } from "../src/env-checks.js";
import { openCommand, systemIo } from "../src/io.js";

describe("the command that opens an address", () => {
  it("is a fixed program of the system on Windows and macOS, without a shell and with the address as one argument", () => {
    expect(openCommand("win32", "file:///x.html", { SystemRoot: "D:\\Win" })).toEqual([
      "D:\\Win\\System32\\rundll32.exe",
      ["url.dll,FileProtocolHandler", "file:///x.html"],
    ]);
    expect(openCommand("win32", "u")[0]).toBe("C:\\Windows\\System32\\rundll32.exe");
    expect(openCommand("darwin", "u")).toEqual(["/usr/bin/open", ["u"]]);
    expect(openCommand("linux", "u")).toEqual(["xdg-open", ["u"]]);
  });
});

describe("systemIo().openUrl", () => {
  const fakeSpawn = () => {
    const child = { on: vi.fn(), unref: vi.fn() };
    const start = vi.fn(() => child) as unknown as typeof spawn;
    return { start, child };
  };

  it("starts the command detached, without a shell and without pipes, and lets it go", () => {
    const { start, child } = fakeSpawn();
    systemIo(start).openUrl("file:///launch.html");
    const [, args, options] = (start as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      string[],
      Record<string, unknown>,
    ];
    expect(args).toContain("file:///launch.html");
    expect(options).toMatchObject({ shell: false, detached: true, stdio: "ignore" });
    expect(child.unref).toHaveBeenCalledOnce();
  });

  it("does not throw when the command cannot be started, nor when it fails later", () => {
    const failing = vi.fn(() => {
      throw new Error("no such program");
    }) as unknown as typeof spawn;
    expect(() => {
      systemIo(failing).openUrl("x");
    }).not.toThrow();
    const { start, child } = fakeSpawn();
    systemIo(start).openUrl("x");
    const onError = child.on.mock.calls.find((call) => call[0] === "error")?.[1] as () => void;
    expect(() => onError()).not.toThrow();
  });
});

describe("chromiumInstalled", () => {
  it("says yes or no, and never throws", async () => {
    expect(typeof (await chromiumInstalled())).toBe("boolean");
  });
});
