import { defineConfig } from "vitest/config";

// The tests of the interface in a real browser, against the real server (`pnpm --filter @flawdot/cli e2e:ui`, and CI).
// Not part of `check:task`: they need the built interface and Chromium.
export default defineConfig({
  test: {
    include: ["e2e-ui/**/*.e2e.ts"],
    testTimeout: 120_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
