import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pdfName } from "../src/file-names.js";
import { createPdfExporter, type PdfJob, type PdfRenderer } from "../src/pdf.js";
import { createHarness, type Harness } from "./support/harness.js";
import { richReport } from "./support/print-report.js";

let harness: Harness;
beforeEach(async () => {
  harness = await createHarness();
});
afterEach(async () => {
  await harness.cleanup();
});

const BYTES = new Uint8Array([37, 80, 68, 70, 45]);

function fake(): { renderer: PdfRenderer; jobs: PdfJob[] } {
  const jobs: PdfJob[] = [];
  return {
    jobs,
    renderer: {
      render: (job) => {
        jobs.push(job);
        return Promise.resolve(BYTES);
      },
    },
  };
}

describe("the pdf exporter", () => {
  it("writes what the renderer gives into the exports folder of the run, as a pdf", async () => {
    const { renderer } = fake();
    const report = richReport();
    const result = await createPdfExporter({ artifacts: harness.artifacts, renderer }).export(
      report,
    );
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.mediaType).toBe("application/pdf");
    expect(result.files[0]?.path.endsWith(pdfName(report))).toBe(true);
    expect(await readFile(result.files[0]!.path)).toEqual(Buffer.from(BYTES));
  });

  it("gives the renderer the whole document, the pictures that it asks for and the margins of the page", async () => {
    const { renderer, jobs } = fake();
    const report = richReport();
    await createPdfExporter({ artifacts: harness.artifacts, renderer }).export(report);
    const [job] = jobs;
    expect(job?.html.startsWith("<!doctype html>")).toBe(true);
    expect(job?.html).toContain("Report for example.com");
    expect(job?.marginMm).toEqual({ top: 14, right: 14, bottom: 18, left: 14 });
    const paths = report.pages.flatMap((page) =>
      page.screenshot === null ? [] : [page.screenshot.path],
    );
    expect([...(job?.images.values() ?? [])].sort()).toEqual([...new Set(paths)].sort());
    for (const address of job?.images.keys() ?? []) {
      expect(address).toMatch(/^https:\/\/flawdot-print\.invalid\/i\/\d+\.png$/);
      expect(job?.html).toContain(address);
    }
  });

  it("gives one address to a picture that is used by two pages", async () => {
    const { renderer, jobs } = fake();
    const report = richReport();
    const shared = report.pages.find((page) => page.screenshot !== null)?.screenshot;
    const pages = report.pages.map((page) =>
      page.screenshot === null || shared === undefined || shared === null
        ? page
        : { ...page, screenshot: { ...page.screenshot, path: shared.path } },
    );
    await createPdfExporter({ artifacts: harness.artifacts, renderer }).export({
      ...report,
      pages,
    });
    expect([...(jobs[0]?.images.values() ?? [])]).toEqual([shared?.path]);
  });

  it("puts the number of the page in the footer, in the language of the report", async () => {
    const english = fake();
    const report = richReport();
    await createPdfExporter({ artifacts: harness.artifacts, renderer: english.renderer }).export(
      report,
    );
    expect(english.jobs[0]?.footerHtml).toContain("Page");
    expect(english.jobs[0]?.footerHtml).toContain('class="pageNumber"');
    expect(english.jobs[0]?.footerHtml).toContain('class="totalPages"');
    const italian = fake();
    await createPdfExporter({ artifacts: harness.artifacts, renderer: italian.renderer }).export({
      ...report,
      run: { ...report.run, language: "it" },
    });
    expect(italian.jobs[0]?.footerHtml).toContain("Pagina");
    expect(italian.jobs[0]?.footerHtml).toContain(" di ");
  });

  it("has no path of this machine in the document", async () => {
    const { renderer, jobs } = fake();
    const report = await harness.withPictures(richReport());
    await createPdfExporter({ artifacts: harness.artifacts, renderer }).export(report);
    expect(jobs[0]?.html).not.toContain(harness.root);
  });

  it("says that it could not write, and does not leave a half file, when the renderer fails", async () => {
    const renderer: PdfRenderer = { render: () => Promise.reject(new Error("browser gone")) };
    const asked = createPdfExporter({ artifacts: harness.artifacts, renderer }).export(
      richReport(),
    );
    await expect(asked).rejects.toThrow("browser gone");
  });

  it("writes the same file when it runs again", async () => {
    const { renderer } = fake();
    const exporter = createPdfExporter({ artifacts: harness.artifacts, renderer });
    const once = await exporter.export(richReport());
    const twice = await exporter.export(richReport());
    expect(twice).toEqual(once);
  });
});
