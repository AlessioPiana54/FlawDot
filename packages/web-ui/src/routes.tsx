import type { RouteObject } from "react-router";
import { useLoaderData, useRouteError } from "react-router";
import type { Settings } from "@flawdot/core-model";
import { ApiError, type ApiClient, type Status } from "./api-client.js";
import { Layout } from "./layout.js";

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

function NewAnalysis() {
  const status = useLoaderData() as Status;
  return (
    <section aria-labelledby="new-title">
      <h1 id="new-title">New analysis</h1>
      <p>
        {status.hasKey
          ? "Claude is connected. The AI checks are available."
          : "Free · rules only, no AI. Add a key in Settings to turn the AI checks on."}
      </p>
      {status.browserInstalled ? null : (
        <p role="alert">
          Chromium is not installed. Run <code>npx playwright-core install chromium</code>.
        </p>
      )}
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
export function createRoutes(api: ApiClient): RouteObject[] {
  return [
    {
      path: "/",
      Component: Layout,
      ErrorBoundary: RouteError,
      children: [
        {
          index: true,
          Component: NewAnalysis,
          loader: ({ request }) => api.status(request.signal),
        },
        { path: "history", Component: History },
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
