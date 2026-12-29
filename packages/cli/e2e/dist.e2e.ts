import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import pkg from "../package.json" with { type: "json" };

// The built file, started the way `npx flawdot` starts it: a real process, real pipes, another working folder.
const CLI = fileURLToPath(new URL("../dist/index.js", import.meta.url));

const PAGE = `<!doctype html><html lang="en"><head><title>Dist page</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><main><h1>Hello</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="200" height="100"></main></body></html>`;

let folder: string;
let web: Server;
let url: string;

beforeEach(async () => {
  expect(existsSync(CLI), "build first: pnpm --filter @flawdot/cli build").toBe(true);
  folder = mkdtempSync(join(tmpdir(), "flawdot-dist-"));
  web = createServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(PAGE);
  });
  await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve));
  const address = web.address();
  url = `http://127.0.0.1:${String(typeof address === "object" && address !== null ? address.port : 0)}/`;
});
afterEach(async () => {
  await new Promise<void>((resolve) => web.close(() => resolve()));
  // The process that was started here has this folder as its working folder, and on Windows it can still hold it for a
  // moment after its pipes are closed: the removal is tried again instead of failing with EPERM.
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const env = (): Record<string, string> => ({
  ...(Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  ) as Record<string, string>),
  FLAWDOT_HOME: join(folder, "home"),
});

describe("the built flawdot", () => {
  it("prints its version", () => {
    const run = spawnSync(process.execPath, [CLI, "--version"], { cwd: folder, encoding: "utf8" });

    expect(run.status).toBe(0);
    expect(run.stdout).toBe(`${pkg.version}\n`);
  });

  it("refuses an unknown command, with the usage on stderr and nothing on stdout", () => {
    const run = spawnSync(process.execPath, [CLI, "serve"], { cwd: folder, encoding: "utf8" });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("Usage:");
    expect(run.stdout).toBe("");
  });

  it("serves a client over stdio, analyzes a page and gives the picture", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI, "mcp"],
      cwd: folder,
      env: env(),
      stderr: "pipe",
    });
    const client = new Client({ name: "dist-test", version: "0" });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      // The tool that writes the report as a file came after the others: it is checked on its own.
      expect(tools.map((tool) => tool.name)).toContain("flawdot_export");
      expect(
        tools
          .map((tool) => tool.name)
          .filter((name) => name !== "flawdot_export")
          .sort(),
      ).toEqual([
        "flawdot_analyze",
        "flawdot_cancel",
        "flawdot_discover",
        "flawdot_history",
        "flawdot_login",
        "flawdot_next",
        "flawdot_record_findings",
        "flawdot_set_finding_state",
      ]);

      const started = await client.callTool({
        name: "flawdot_analyze",
        arguments: { url, viewports: ["desktop"] },
      });
      const runId = /Run id: (\w+)/.exec(JSON.stringify(started))?.[1];

      // Claude Code: answer every task that flawdot_next hands out with an empty list, until the result comes
      let result = await client.callTool({ name: "flawdot_next", arguments: { runId } });
      let tasks = 0;
      const textOf = (called: typeof result): string =>
        (called.content as { type: string; text?: string }[]).find((b) => b.type === "text")
          ?.text ?? "";
      while (textOf(result).startsWith("Task for the analysis") && tasks < 80) {
        tasks += 1;
        const requestId = /requestId: (\S+)/.exec(textOf(result))?.[1];
        const recorded = await client.callTool({
          name: "flawdot_record_findings",
          arguments: { requestId, findings: [] },
        });
        expect(recorded.isError).toBeFalsy();
        result = await client.callTool({ name: "flawdot_next", arguments: { runId } });
      }

      expect(tasks).toBeGreaterThan(0);
      expect(result.isError).toBeFalsy();
      const blocks = result.content as { type: string; text?: string }[];
      expect(blocks.find((block) => block.type === "text")?.text).toMatch(
        /\d+\. \[critical\] Image has no text alternative/,
      );
      expect(blocks.some((block) => block.type === "image")).toBe(true);

      // The files of the report: the PDF is printed by the browser of the bundle, with React inside it.
      for (const [format, extension, magic] of [
        ["pdf", ".pdf", "%PDF-"],
        ["markdown", ".md", "# Report for"],
        ["png", ".png", "PNG"],
      ] as const) {
        const exported = await client.callTool({
          name: "flawdot_export",
          arguments: { runId, format },
        });
        expect(exported.isError).toBeFalsy();
        const file = textOf(exported)
          .split("\n")
          .find((line) => line.startsWith("- ") && line.endsWith(extension))
          ?.slice(2);
        expect(file).toBeDefined();
        expect((await readFile(file ?? "")).toString("latin1").startsWith(magic)).toBe(true);
      }
    } finally {
      await client.close();
    }
  });

  it("writes only protocol messages to stdout, and ends with 0 when the client closes its end", async () => {
    const child = spawn(process.execPath, [CLI, "mcp"], { cwd: folder, env: env() });
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      out += chunk;
    });
    const exited = new Promise<number | null>((resolve) => child.on("close", resolve));

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "raw", version: "0" },
        },
      })}\n`,
    );
    await new Promise<void>((resolve) => {
      const wait = setInterval(() => {
        if (out.includes("\n")) {
          clearInterval(wait);
          resolve();
        }
      }, 20);
    });
    child.stdin.end();

    expect(await exited).toBe(0);
    for (const line of out.split("\n").filter((text) => text.trim() !== "")) {
      expect(JSON.parse(line)).toMatchObject({ jsonrpc: "2.0" });
    }
  });

  it("says without an interface that the web app is not there, and with one it serves it behind the token", async () => {
    const bare = spawnSync(process.execPath, [CLI], {
      cwd: folder,
      env: { ...env(), FLAWDOT_UI_DIR: join(folder, "no-interface") },
      encoding: "utf8",
    });
    expect(bare.status).toBe(1);
    expect(bare.stderr).toContain("not available yet");

    const ui = join(folder, "ui");
    mkdirSync(ui);
    writeFileSync(join(ui, "index.html"), "<!doctype html><title>From the bundle</title>");
    const child = spawn(process.execPath, [CLI, "--no-open", "--port", "46400"], {
      cwd: folder,
      env: { ...env(), FLAWDOT_UI_DIR: ui },
    });
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      out += chunk;
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const give = setTimeout(() => reject(new Error(`no address. Written: ${out}`)), 20_000);
        const wait = setInterval(() => {
          if (/\?t=[\w-]+/.test(out)) {
            clearTimeout(give);
            clearInterval(wait);
            resolve();
          }
        }, 20);
      });
      const [address] = /http:\/\/127\.0\.0\.1:\d+\/\?t=[\w-]+/.exec(out) ?? [];
      const first = await fetch(address ?? "", { redirect: "manual" });
      expect(first.status).toBe(303);
      const cookie = (first.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
      expect(cookie).toContain("flawdot_session=");
      const page = await fetch(new URL("/", address), { headers: { cookie } });
      expect(page.status).toBe(200);
      expect(await page.text()).toContain("From the bundle");
      expect((await fetch(new URL("/", address))).status).toBe(401);
    } finally {
      child.kill();
      await new Promise((resolve) => child.on("close", resolve));
    }
  });

  it("carries the web interface next to the bundle, and serves it when no other folder is named", async () => {
    const child = spawn(process.execPath, [CLI, "--no-open", "--port", "46450"], {
      cwd: folder,
      env: env(),
    });
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      out += chunk;
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const give = setTimeout(() => reject(new Error(`no address. Written: ${out}`)), 20_000);
        const wait = setInterval(() => {
          if (/\?t=[\w-]+/.test(out)) {
            clearTimeout(give);
            clearInterval(wait);
            resolve();
          }
        }, 20);
      });
      const [address] = /http:\/\/127\.0\.0\.1:\d+\/\?t=[\w-]+/.exec(out) ?? [];
      const first = await fetch(address ?? "", { redirect: "manual" });
      const cookie = (first.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
      const page = await fetch(new URL("/", address), { headers: { cookie } });
      const html = await page.text();
      expect(html).toContain('<div id="root">');
      const asset = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? "";
      const script = await fetch(new URL(asset, address), { headers: { cookie } });
      expect(script.status).toBe(200);
    } finally {
      child.kill();
      await new Promise((resolve) => child.on("close", resolve));
    }
  });
});
