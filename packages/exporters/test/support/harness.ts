import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ArtifactStore, ReportData, ReportPage } from "@flawdot/core-model";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "@flawdot/storage";

/** A folder for one test with an artifact store on it, and pictures that the report can point to. */
export interface Harness {
  root: string;
  artifacts: ArtifactStore;
  /** Writes a file for each page that is done and gives the page its path. The bytes say which page they are of. */
  withPictures(report: ReportData): Promise<ReportData>;
  read(path: string): Promise<Buffer>;
  cleanup(): Promise<void>;
}

export const bytesOf = (page: Pick<ReportPage, "url" | "viewport">): Buffer =>
  Buffer.from(`PNG-OF ${page.url} ${page.viewport}`);

export async function createHarness(): Promise<Harness> {
  const root = await mkdtemp(join(tmpdir(), "flawdot-exporters-"));
  const artifacts = createDirectoryArtifactStore(join(root, "artifacts"), {
    keys: createMemoryKeyVault(),
  });
  return {
    root,
    artifacts,
    async withPictures(report) {
      const pages: ReportPage[] = [];
      for (const [index, page] of report.pages.entries()) {
        if (page.status !== "done") {
          pages.push(page);
          continue;
        }
        const path = join(root, "pictures", `picture-${String(index)}.png`);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, bytesOf(page));
        pages.push({ ...page, annotatedPath: path });
      }
      return { ...report, pages };
    },
    read: (path) => readFile(path),
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
