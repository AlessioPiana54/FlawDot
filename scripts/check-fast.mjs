#!/usr/bin/env node
// check-fast.mjs: the static checks (types, lint, formatting) of `pnpm check:fast`, started together.
// They read the same files and write nothing that another one needs, so the time of the slowest is the time of all
// (it was the sum of the three when they ran one after the other, about 28 s against about 12 s).
// Usage: node scripts/check-fast.mjs [--commands <file>]   (a JSON list of {name, command: [program, ...arguments]})
// Exit codes: 0 all passed, the code of the first (in the order of the list) that failed, 2 it could not run.
// The output of each is printed whole, in order, once all have ended: lines of two checks are never mixed.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const bail = (message) => {
  console.error(`check-fast: ${message}`);
  process.exit(2);
};

const at = process.argv.indexOf("--commands");
const pnpm = (...args) => {
  const path = process.env.npm_execpath;
  if (!path) bail("run it with `pnpm check:fast`: it needs to know where pnpm is");
  return /\.[cm]?js$/.test(path) ? [process.execPath, path, ...args] : [path, ...args];
};
let commands;
if (at > -1) {
  try {
    commands = JSON.parse(readFileSync(resolve(process.argv[at + 1] ?? ""), "utf8"));
  } catch {
    bail("the commands file is missing or is not valid JSON");
  }
} else {
  commands = [
    { name: "typecheck", command: pnpm("typecheck") },
    { name: "lint", command: pnpm("lint") },
    { name: "format:check", command: pnpm("format:check") },
  ];
}
const valid = (c) =>
  typeof c?.name === "string" &&
  Array.isArray(c.command) &&
  c.command.length > 0 &&
  c.command.every((part) => typeof part === "string");
if (!Array.isArray(commands) || commands.length === 0 || !commands.every(valid)) {
  bail(
    "the commands need a name and a command (a list of arguments) each, and there must be at least one",
  );
}

const run = ({ name, command: [program, ...args] }) =>
  new Promise((done) => {
    const chunks = [];
    const child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
    child.on("error", (error) => {
      chunks.push(Buffer.from(`could not start ${program}: ${error.message}\n`));
      done({ name, code: 2, output: Buffer.concat(chunks).toString("utf8") });
    });
    child.on("close", (code) => {
      done({ name, code: code ?? 2, output: Buffer.concat(chunks).toString("utf8") });
    });
  });

const results = await Promise.all(commands.map(run));
for (const { name, code, output } of results) {
  console.log(`== ${name}${code === 0 ? "" : ` (failed, exit ${code})`}`);
  process.stdout.write(output.endsWith("\n") || output === "" ? output : `${output}\n`);
}
const failed = results.find((r) => r.code !== 0);
process.exitCode = failed === undefined ? 0 : failed.code;
