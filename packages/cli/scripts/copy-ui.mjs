import { cpSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The built interface goes next to the bundle (dist/ui): the program looks for it there. The interface is built first.
const from = fileURLToPath(new URL("../../web-ui/ui-dist/", import.meta.url));
const to = fileURLToPath(new URL("../dist/ui/", import.meta.url));
if (!existsSync(from)) {
  console.error("The interface is not built: run pnpm --filter @flawdot/web-ui build");
  process.exit(1);
}
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
