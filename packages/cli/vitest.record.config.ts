import { defineConfig } from "vitest/config";

// Only the recorder of the fixtures of the model: `pnpm --filter @flawdot/cli record-fixtures`. It is not part of any test run.
export default defineConfig({
  test: { include: ["record/**/*.record.ts"], testTimeout: 600_000, hookTimeout: 60_000 },
});
