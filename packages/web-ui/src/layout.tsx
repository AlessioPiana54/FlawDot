import {
  NavLink,
  Outlet,
  ScrollRestoration,
  useLoaderData,
  useMatch,
  useNavigate,
} from "react-router";
import type { Project, RunSummary } from "@flawdot/core-model";

/** What the side bar shows besides the three places: the site that was analyzed last and its latest analyses. */
export interface LayoutData {
  readonly project: Project | null;
  /** Every site that was analyzed: with more than one, the card of the site is a menu to go to another. */
  readonly projects?: readonly Project[];
  readonly runs: readonly RunSummary[];
}

const NONE: LayoutData = { project: null, runs: [] };

const PATHS = {
  new: "M12 5v14M5 12h14",
  running: "M4 12h4l3-7 3 14 3-7h3",
  report: "",
  history: "M4 5v5h5M4.6 14a8 8 0 1 0 1.4-6.2L4 10M12 8v4l3 2",
  settings: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21",
} as const;

function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      {name === "report" ? (
        <>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="2.5" />
        </>
      ) : (
        <path d={PATHS[name]} />
      )}
    </svg>
  );
}

const hostOf = (origin: string): string => {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
};

const DATE = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * The shell of every screen: a skip link, the bar on the side with the places, the site of the last analysis and the
 * latest analyses of it, and the screen in `main`. The place that the person is in is said with `aria-current`, never
 * with the color alone.
 */
export function Layout() {
  const { project, projects = [], runs } = (useLoaderData() as LayoutData | undefined) ?? NONE;
  const navigate = useNavigate();
  const live = useMatch("/runs/:id/live");
  const latest = runs[0];
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to the content
      </a>
      <header className="rail">
        <p className="brand">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="12" cy="12" r="3.2" fill="currentColor" />
          </svg>
          FlawDot
        </p>
        {project === null ? null : projects.length > 1 ? (
          <div className="project">
            <label>
              <span className="visually-hidden">Site</span>
              <select
                value={project.id}
                onChange={(event) => {
                  void navigate(`/history?project=${encodeURIComponent(event.target.value)}`);
                }}
              >
                {projects.map((one) => (
                  <option key={one.id} value={one.id}>
                    {hostOf(one.origin)}
                  </option>
                ))}
              </select>
            </label>
            <small>Local project</small>
          </div>
        ) : (
          <p className="project" aria-label="Site">
            {hostOf(project.origin)}
            <small>Local project</small>
          </p>
        )}
        <nav aria-label="Main">
          <ul className="rail-links">
            <li>
              <NavLink to="/" end className="rail-link">
                <Icon name="new" />
                New analysis
              </NavLink>
            </li>
            {live === null ? null : (
              <li>
                <NavLink to={live.pathname} className="rail-link">
                  <Icon name="running" />
                  Running
                </NavLink>
              </li>
            )}
            {latest === undefined ? null : (
              <li>
                <NavLink to={`/runs/${latest.runId}`} end className="rail-link">
                  <Icon name="report" />
                  Report
                </NavLink>
              </li>
            )}
            <li>
              <NavLink to="/history" className="rail-link">
                <Icon name="history" />
                History
              </NavLink>
            </li>
            <li>
              <NavLink to="/settings" className="rail-link">
                <Icon name="settings" />
                Settings
              </NavLink>
            </li>
          </ul>
        </nav>
        {runs.length === 0 ? null : (
          <nav className="rail-runs" aria-label="Latest analyses">
            <h2>Runs</h2>
            <ul>
              {runs.map((run) => (
                <li key={run.runId}>
                  <NavLink to={`/runs/${run.runId}`} end>
                    <span>{DATE.format(new Date(run.startedAt))}</span>
                    <span>{run.score === null ? "—" : String(run.score)}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <main id="main" className="screen" tabIndex={-1}>
        <Outlet />
      </main>
      {/* A screen opens at its top, and going back brings the place that was left. */}
      <ScrollRestoration />
    </div>
  );
}
