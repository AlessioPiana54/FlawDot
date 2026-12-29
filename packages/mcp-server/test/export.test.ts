import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExportResult, ExporterPlugin, ReportData } from "@flawdot/core-model";
import { R1, connect, textOf, type Connected } from "./support/connect.js";
import { fakeHandle } from "./support/fake-handle.js";
import { makeReport } from "./support/report.js";

let current: Connected | undefined;
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const exporter = (
  id: ExporterPlugin["id"],
  result: ExportResult = { files: [{ path: `/home/out/report.${id}`, mediaType: "text/plain" }] },
) => {
  const exported = vi.fn((_report: ReportData) => Promise.resolve(result));
  const plugin: ExporterPlugin = { id, export: (report) => exported(report) };
  return { plugin, exported };
};

const call = (c: Connected, args: Record<string, unknown>) =>
  c.client.callTool({ name: "flawdot_export", arguments: args });

describe("flawdot_export", () => {
  it("is not a tool when there is no exporter", async () => {
    current = await connect();
    const { tools } = await current.client.listTools();
    expect(tools.map((tool) => tool.name)).not.toContain("flawdot_export");
  });

  it("is a tool that writes files and can be called again for the same files", async () => {
    current = await connect({ exporters: { pdf: exporter("pdf").plugin } });
    const { tools } = await current.client.listTools();
    const tool = tools.find((candidate) => candidate.name === "flawdot_export");
    expect(tool?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(["runId", "format"]);
  });

  it("writes the format that is asked for, of the run that is asked for, and says where the files are", async () => {
    const pdf = exporter("pdf", {
      files: [{ path: "/home/out/example-com_report.pdf", mediaType: "application/pdf" }],
    });
    const markdown = exporter("markdown");
    current = await connect({ exporters: { pdf: pdf.plugin, markdown: markdown.plugin } });
    const result = await call(current, { runId: R1, format: "pdf" });
    expect(result.isError).toBeFalsy();
    expect(pdf.exported).toHaveBeenCalledTimes(1);
    expect(markdown.exported).not.toHaveBeenCalled();
    const text = textOf(result);
    expect(text).toContain("Wrote the PDF export of run");
    expect(text).toContain("- /home/out/example-com_report.pdf");
  });

  it("says which pages were left out, and why", async () => {
    const png = exporter("png", {
      files: [],
      skipped: [
        { url: "https://example.com/a", viewport: "mobile", reason: "failed" },
        { url: "https://example.com/b", viewport: "desktop", reason: "not_run" },
        { url: "https://example.com/c", viewport: "desktop", reason: "no_picture" },
      ],
    });
    current = await connect({ exporters: { png: png.plugin } });
    const text = textOf(await call(current, { runId: R1, format: "png" }));
    expect(text).toContain("Nothing was written");
    expect(text).toContain(
      "Left out: https://example.com/a (mobile), the page could not be captured.",
    );
    expect(text).toContain("the run ended before it got there");
    expect(text).toContain("there is no picture of it");
  });

  it("refuses a format that has no exporter", async () => {
    current = await connect({ exporters: { markdown: exporter("markdown").plugin } });
    const result = await call(current, { runId: R1, format: "pdf" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("The PDF export is not available.");
  });

  it("refuses a format that does not exist, and an id that is not an id", async () => {
    current = await connect({ exporters: { pdf: exporter("pdf").plugin } });
    expect((await call(current, { runId: R1, format: "docx" })).isError).toBe(true);
    const bad = await call(current, { runId: "not-an-id", format: "pdf" });
    expect(bad.isError).toBe(true);
  });

  it("refuses a run that is still going, and says what to do", async () => {
    const pdf = exporter("pdf");
    current = await connect(
      { exporters: { pdf: pdf.plugin } },
      { kernel: { analyze: () => fakeHandle(R1) } },
    );
    await current.client.callTool({
      name: "flawdot_analyze",
      arguments: { url: "http://localhost:3000/" },
    });
    const result = await call(current, { runId: R1, format: "pdf" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("still going");
    expect(pdf.exported).not.toHaveBeenCalled();
  });

  it("refuses a run that another process is still working on", async () => {
    const pdf = exporter("pdf");
    const base = makeReport();
    current = await connect(
      { exporters: { pdf: pdf.plugin } },
      {
        kernel: {
          report: () => Promise.resolve({ ...base, run: { ...base.run, status: "running" } }),
        },
      },
    );
    const result = await call(current, { runId: base.run.id, format: "pdf" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("still going");
    expect(pdf.exported).not.toHaveBeenCalled();
  });

  it("gives the exporter the saved report of the run", async () => {
    const pdf = exporter("pdf");
    current = await connect({ exporters: { pdf: pdf.plugin } });
    await call(current, { runId: R1, format: "pdf" });
    expect(pdf.exported.mock.calls[0]?.[0]?.run.id).toBe(R1);
    expect(pdf.exported.mock.calls[0]?.[0]?.pages).toHaveLength(makeReport().pages.length);
  });

  it("does not tell the client what an unexpected failure was", async () => {
    const broken: ExporterPlugin = {
      id: "pdf",
      export: () => Promise.reject(new Error("/secret/path exploded")),
    };
    current = await connect({ exporters: { pdf: broken } });
    const result = await call(current, { runId: R1, format: "pdf" });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain("/secret/path");
  });
});
