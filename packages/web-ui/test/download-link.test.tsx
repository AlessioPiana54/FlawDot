// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../src/api-client.js";
import { forgetPageSecret, takePageSecret } from "../src/page-secret.js";
import { createRoutes } from "../src/routes.js";
import { page, reportOf } from "./support/fixtures.js";

afterEach(() => {
  cleanup();
  forgetPageSecret();
  window.history.replaceState(null, "", "/");
});

// A link cannot send a header, so the address of a file carries the second secret of the page, or the server refuses it.
describe("the link of an exported file", () => {
  it("carries the secret of the page in its address", async () => {
    window.history.replaceState(null, "", "/#p=page-secret_1");
    takePageSecret();
    const report = reportOf([page([], { url: "https://example.com/" })]);
    const api = {
      report: vi.fn(() => Promise.resolve(report)),
      exportRun: vi.fn(() =>
        Promise.resolve({
          files: [
            {
              id: "f",
              name: "x.pdf",
              mediaType: "application/pdf",
              url: "/api/files/r/export-x.pdf",
            },
          ],
          skipped: [],
        }),
      ),
    } as unknown as ApiClient;
    const router = createMemoryRouter(createRoutes(api), {
      initialEntries: [`/runs/${report.run.id}`],
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { level: 1, name: /Report for/ });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    });
    expect(screen.getByRole("link", { name: "x.pdf" }).getAttribute("href")).toBe(
      "/api/files/r/export-x.pdf?p=page-secret_1",
    );
  });
});
