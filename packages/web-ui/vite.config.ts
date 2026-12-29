import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The interface is built to plain files, and the local server of FlawDot serves them. In development `vite` serves them
// and sends `/api` to the server that `npx flawdot` started (open its address once, with the token, to get the cookie).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://127.0.0.1:4317" } },
  build: { outDir: "ui-dist", emptyOutDir: true, sourcemap: false },
});
