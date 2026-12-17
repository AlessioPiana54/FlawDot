import { defineConfig } from "vitest/config";

// The slow tests of the storage package: real processes that race on one home folder. Run by
// `pnpm --filter @flawdot/storage test:e2e` and by CI, not by `check:task` (each test starts several processes, a few seconds).
export default defineConfig({
  test: { include: ["e2e/**/*.e2e.ts"], testTimeout: 90_000, hookTimeout: 30_000 },
});
