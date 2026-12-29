import type { Browser } from "playwright-core";
import type { PdfJob, PdfRenderer } from "./pdf.js";

/** Where the browser comes from. The shared one of FlawDot (`createChromiumProvider()` of capture) is one of these. */
export interface BrowserSource {
  get(): Promise<Browser>;
}

const STEP_TIMEOUT_MS = 60_000;

/**
 * Prints a report with Chromium. The print has no network: the only requests that are answered are the pictures that the
 * job lists, from their files, and everything else is refused. The page has no script and no service worker. The browser is
 * the owner's: only the context of this print is closed.
 */
export function createPlaywrightPdfRenderer(deps: { browser: BrowserSource }): PdfRenderer {
  return {
    async render(job: PdfJob): Promise<Uint8Array> {
      const browser = await deps.browser.get();
      const context = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: "block",
        acceptDownloads: false,
      });
      try {
        context.setDefaultTimeout(STEP_TIMEOUT_MS);
        await context.route("**/*", async (route) => {
          const file = job.images.get(route.request().url());
          if (file === undefined) {
            await route.abort("blockedbyclient");
            return;
          }
          try {
            await route.fulfill({ path: file, contentType: "image/png" });
          } catch {
            // A picture that is not there prints as a broken picture: the report is not lost for it.
            await route.abort("failed");
          }
        });
        const page = await context.newPage();
        await page.emulateMedia({ media: "print" });
        // `load` waits for the pictures; the fonts are inside the document and are loaded when they are used.
        await page.setContent(job.html, { waitUntil: "load" });
        await page.evaluate("document.fonts.ready");
        const { top, right, bottom, left } = job.marginMm;
        const pdf = await page.pdf({
          preferCSSPageSize: true,
          printBackground: true,
          displayHeaderFooter: true,
          headerTemplate: "<span></span>",
          footerTemplate: job.footerHtml,
          margin: {
            top: `${String(top)}mm`,
            right: `${String(right)}mm`,
            bottom: `${String(bottom)}mm`,
            left: `${String(left)}mm`,
          },
        });
        return new Uint8Array(pdf);
      } finally {
        await context.close();
      }
    },
  };
}
