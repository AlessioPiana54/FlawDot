import type { RouteObject } from "react-router";
import { useRouteError } from "react-router";
import { ApiError, type ApiClient } from "./api-client.js";
import { Layout, type LayoutData } from "./layout.js";
import { History } from "./screens/history/History.js";
import { Settings } from "./screens/settings/Settings.js";
import { Report } from "./screens/report/Report.js";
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
      // The side bar shows the site of the last analysis and its latest ones: asked again at every move, so a run that has
      // just ended is there. It never stops a screen: without it the bar is only the places.
      shouldRevalidate: () => true,
      loader: async ({ request }): Promise<LayoutData> => {
        try {
          const projects = await api.projects(request.signal);
          // The site that History or the bar asked for, else the last one analyzed.
          const wanted = new URL(request.url).searchParams.get("project");
          const project = projects.find((one) => one.id === wanted) ?? projects[0] ?? null;
          if (project === null) return { project, projects, runs: [] };
          const { runs } = await api.runs(project.id, 1, request.signal);
          return { project, projects, runs: runs.slice(0, 5) };
        } catch {
          return { project: null, projects: [], runs: [] };
        }
      },
      children: [
        {
          index: true,
          element: <NewAnalysis api={api} />,
          loader: async ({ request }) => ({
            status: await api.status(request.signal),
            settings: await api.settings.get(request.signal),
          }),
        },
        {
          path: "history",
          element: <History />,
          loader: async ({ request }) => {
            const url = new URL(request.url);
            const projects = await api.projects(request.signal);
            const projectId = url.searchParams.get("project") ?? projects[0]?.id ?? null;
            const wanted = Number(url.searchParams.get("page") ?? 1);
            const page = Number.isInteger(wanted) && wanted >= 1 ? wanted : 1;
            if (projectId === null) {
              return { projects, projectId, page: 1, runs: [], hasMore: false };
            }
            const found = await api.runs(projectId, page, request.signal);
            return { projects, projectId, page, runs: found.runs, hasMore: found.hasMore };
          },
        },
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
        {
          path: "runs/:id",
          element: <Report api={api} />,
          loader: ({ params, request }) => api.report(params["id"] ?? "", request.signal),
        },
        {
          path: "settings",
          element: <Settings api={api} />,
          loader: async ({ request }) => ({
            status: await api.status(request.signal),
            settings: await api.settings.get(request.signal),
          }),
        },
        { path: "*", Component: NotFound },
      ],
    },
  ];
}
