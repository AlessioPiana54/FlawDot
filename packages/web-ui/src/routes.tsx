import type { RouteObject } from "react-router";
import { useLoaderData, useRouteError } from "react-router";
import type { Settings } from "@flawdot/core-model";
import { ApiError, type ApiClient } from "./api-client.js";
import { Layout } from "./layout.js";
import { Running } from "./screens/running/Running.js";
import type { EventSourceLike } from "./screens/running/use-run-events.js";
import { NewAnalysis } from "./screens/new-analysis/NewAnalysis.js";

/** What a screen says when its data did not come: the message of the server, and how to go on. */
function Problem({ error }: { error: unknown }) {
  const offline = error instanceof ApiError && error.code === "OFFLINE";
  const message =
    error instanceof ApiError
      ? error.message
      : "Something went wrong. Reload the page to try again.";
  return (
    <section aria-labelledby="problem-title">
      <h1 id="problem-title">{offline ? "FlawDot is not running" : "That did not work"}</h1>
      <p role="alert">{message}</p>
      {offline ? null : <p>Reload the page to try again.</p>}
    </section>
  );
}

function RouteError() {
  return <Problem error={useRouteError()} />;
}

function ReportSoon() {
  return (
    <section aria-labelledby="report-title">
      <h1 id="report-title">Report</h1>
      <p>The report of this analysis will be shown here.</p>
    </section>
  );
}

function History() {
  return (
    <section aria-labelledby="history-title">
      <h1 id="history-title">History</h1>
      <p>The analyses of your sites will be listed here.</p>
    </section>
  );
}

function SettingsScreen() {
  const settings = useLoaderData() as Settings;
  return (
    <section aria-labelledby="settings-title">
      <h1 id="settings-title">Settings</h1>
      <dl className="facts">
        <dt>Default language of the report</dt>
        <dd>{settings.defaultLanguage === "it" ? "Italian" : "English"}</dd>
        <dt>AI level</dt>
        <dd>{settings.aiTier === "accurate" ? "Accurate" : "Economy"}</dd>
        <dt>Viewports</dt>
        <dd>{settings.viewports.join(", ")}</dd>
      </dl>
    </section>
  );
}

function NotFound() {
  return (
    <section aria-labelledby="missing-title">
      <h1 id="missing-title">This page does not exist</h1>
      <p>Use the bar on the side to go back to a screen of FlawDot.</p>
    </section>
  );
}

/**
 * The routes of the app. Each screen has its loader, which asks the API with the signal of the navigation, so a screen that
 * was left stops asking. The client comes from outside, so a test gives a fake one.
 */
export function createRoutes(
  api: ApiClient,
  options: { createSource?: (url: string) => EventSourceLike } = {},
): RouteObject[] {
  return [
    {
      path: "/",
      Component: Layout,
      ErrorBoundary: RouteError,
      children: [
        {
          index: true,
          element: <NewAnalysis api={api} />,
          loader: async ({ request }) => ({
            status: await api.status(request.signal),
            settings: await api.settings.get(request.signal),
          }),
        },
        { path: "history", Component: History },
        {
          path: "runs/:id/live",
          element: (
            <Running
              api={api}
              {...(options.createSource === undefined
                ? {}
                : { createSource: options.createSource })}
            />
          ),
        },
        { path: "runs/:id", Component: ReportSoon },
        {
          path: "settings",
          Component: SettingsScreen,
          loader: ({ request }) => api.settings.get(request.signal),
        },
        { path: "*", Component: NotFound },
      ],
    },
  ];
}
