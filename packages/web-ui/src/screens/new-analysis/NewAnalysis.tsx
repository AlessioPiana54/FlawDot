import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useLoaderData, useNavigate } from "react-router";
import type { AiMode, ReportLanguage, Settings, ViewportName } from "@flawdot/core-model";
import {
  ApiError,
  type ApiClient,
  type Discovery,
  type DiscoveryProgress,
  type RunPlan,
  type Status,
} from "../../api-client.js";
import { MODEL_OF_TIER, captureCount, costText } from "../../cost.js";
import { ConnectClaude } from "./ConnectClaude.js";

export interface NewAnalysisData {
  readonly status: Status;
  readonly settings: Settings;
}

const VIEWPORTS: readonly { name: ViewportName; label: string }[] = [
  { name: "desktop", label: "Desktop" },
  { name: "tablet", label: "Tablet" },
  { name: "mobile", label: "Mobile" },
];

const OPTION_LABEL = {
  recommended: "Recommended",
  all: "All pages",
  single: "This page only",
} as const;

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

/** The address that a message names, such as the new origin of a site that moved: a way to try again there. */
const addressIn = (message: string): string | null =>
  /https?:\/\/[^\s"'<>]+/.exec(message)?.[0]?.replace(/[.,;]+$/, "") ?? null;

/**
 * The first screen: the key (which can be skipped), the address, what to look at, and then what FlawDot found with its time
 * and cost, before anything is spent. Every failure is the message that the server wrote; the cost line says that it is the
 * cost of Anthropic on the key of the person, or that there is none.
 */
export function NewAnalysis({ api }: { api: ApiClient }) {
  const { status, settings } = useLoaderData() as NewAnalysisData;
  const navigate = useNavigate();
  const [hasKey, setHasKey] = useState(status.hasKey);
  const [keySaved, setKeySaved] = useState(false);
  const [panelDismissed, setPanelDismissed] = useState(false);
  const [useAi, setUseAi] = useState(true);
  const [url, setUrl] = useState("");
  const [coverage, setCoverage] = useState<"page" | "site">("page");
  const [viewports, setViewports] = useState<ViewportName[]>([...settings.viewports]);
  const [language, setLanguage] = useState<ReportLanguage>(settings.defaultLanguage);
  const [respectRobots, setRespectRobots] = useState(false);
  const [phase, setPhase] = useState<"idle" | "finding" | "starting">("idle");
  const [progress, setProgress] = useState<DiscoveryProgress | null>(null);
  const [found, setFound] = useState<Discovery | null>(null);
  const [choice, setChoice] = useState<string>("recommended");
  const [problem, setProblem] = useState<string | null>(null);
  const [loginNote, setLoginNote] = useState<string | null>(null);
  const searching = useRef<AbortController | null>(null);
  const urlId = useId();
  const languageId = useId();

  const ai: AiMode =
    hasKey && useAi
      ? { kind: "byok", model: MODEL_OF_TIER[settings.aiTier], tier: settings.aiTier }
      : { kind: "none" };

  // While the search goes on, the server says where it is; a failure to ask is no failure of the search.
  useEffect(() => {
    if (phase !== "finding") {
      setProgress(null);
      return undefined;
    }
    const timer = setInterval(() => {
      void Promise.resolve()
        .then(() => api.discoveryProgress())
        .then(setProgress)
        .catch(() => undefined);
    }, 700);
    return () => {
      clearInterval(timer);
    };
  }, [phase, api]);

  async function find(robots = respectRobots): Promise<void> {
    if (url.trim() === "") {
      setProblem("Type the address of the page first, such as http://localhost:3000.");
      return;
    }
    if (viewports.length === 0) {
      setProblem("Choose at least one viewport.");
      return;
    }
    searching.current?.abort();
    const controller = new AbortController();
    searching.current = controller;
    setPhase("finding");
    setProblem(null);
    setFound(null);
    try {
      const result = await api.discover(
        { url: url.trim(), coverage, viewports, ai, ...(robots ? { respectRobots: true } : {}) },
        controller.signal,
      );
      setFound(result);
      setChoice(
        result.options.find((option) => option.isRecommended)?.id ?? result.options[0]?.id ?? "",
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(messageOf(error, "FlawDot could not look at that address."));
    } finally {
      if (searching.current === controller) setPhase("idle");
    }
  }

  async function start(): Promise<void> {
    const option = found?.options.find((candidate) => candidate.id === choice);
    if (found === null || option === undefined) return;
    const plan: RunPlan = {
      projectOrigin: found.origin,
      pages: option.pages,
      viewports,
      language,
      ai,
    };
    setPhase("starting");
    setProblem(null);
    try {
      const { runId } = await api.startRun(plan);
      await navigate(`/runs/${runId}/live`, {
        state: { pages: option.pages.map((page) => page.url), viewports },
      });
    } catch (error) {
      setPhase("idle");
      setProblem(messageOf(error, "The analysis could not start."));
    }
  }

  async function login(): Promise<void> {
    setLoginNote("A browser window is open. Log in, then close it.");
    try {
      const { saved } = await api.login(url.trim());
      setLoginNote(saved ? "Login saved for this site." : "Nothing was saved.");
    } catch (error) {
      setLoginNote(messageOf(error, "The login window could not open."));
    }
  }

  const showPanel = !hasKey && !panelDismissed;
  const robotsNote = found?.notes.find((note) => note.code === "robots_disallow");
  const moved = problem === null ? null : addressIn(problem);

  return (
    <section aria-labelledby="new-title">
      <h1 id="new-title">New analysis</h1>
      <p>
        {hasKey
          ? "Claude is connected. The AI checks are available."
          : "Free · rules only, no AI. Add a key in Settings to turn the AI checks on."}
      </p>
      {status.browserInstalled ? null : (
        <p role="alert">
          Chromium is not installed. Run <code>npx playwright-core install chromium</code>.
        </p>
      )}

      {keySaved ? <p role="status">Key saved</p> : null}

      {showPanel ? (
        <ConnectClaude
          api={api}
          onSaved={() => {
            setHasKey(true);
            setKeySaved(true);
          }}
          onSkip={() => {
            setPanelDismissed(true);
          }}
        />
      ) : null}

      <form
        className="panel"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void find();
        }}
      >
        <h2>Analyze a page</h2>
        <label htmlFor={urlId}>Address</label>
        <input
          id={urlId}
          type="url"
          inputMode="url"
          placeholder="http://localhost:3000"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
          }}
        />

        <fieldset>
          <legend>Coverage</legend>
          <label>
            <input
              type="radio"
              name="coverage"
              checked={coverage === "page"}
              onChange={() => {
                setCoverage("page");
              }}
            />
            This page only
          </label>
          <label>
            <input
              type="radio"
              name="coverage"
              checked={coverage === "site"}
              onChange={() => {
                setCoverage("site");
              }}
            />
            Whole site
          </label>
        </fieldset>

        <fieldset>
          <legend>Viewports</legend>
          {VIEWPORTS.map((viewport) => (
            <label key={viewport.name}>
              <input
                type="checkbox"
                checked={viewports.includes(viewport.name)}
                onChange={(event) => {
                  setViewports((current) =>
                    event.target.checked
                      ? [...current, viewport.name]
                      : current.filter((name) => name !== viewport.name),
                  );
                }}
              />
              {viewport.label}
            </label>
          ))}
        </fieldset>

        <label htmlFor={languageId}>Report language</label>
        <select
          id={languageId}
          value={language}
          onChange={(event) => {
            setLanguage(event.target.value as ReportLanguage);
          }}
        >
          <option value="en">English</option>
          <option value="it">Italiano</option>
        </select>

        {hasKey ? (
          <label>
            <input
              type="checkbox"
              checked={useAi}
              onChange={(event) => {
                setUseAi(event.target.checked);
              }}
            />
            Use the AI checks
          </label>
        ) : null}

        <div className="actions">
          <button type="submit" disabled={phase !== "idle"}>
            {phase === "finding" ? "Looking…" : "Find pages"}
          </button>
          <button
            type="button"
            className="quiet"
            disabled={url.trim() === ""}
            onClick={() => void login()}
          >
            Log in in a browser window
          </button>
        </div>
        {loginNote === null ? null : <p role="status">{loginNote}</p>}
        {phase === "finding" ? (
          <p role="status">
            {progress?.step === "browser"
              ? `Reading page ${String(progress.done)} of up to ${String(progress.total)} in the browser, for the links that a script builds…`
              : progress?.step === "templates"
                ? "Grouping the pages by their structure…"
                : "Looking at the address, the sitemaps and the links…"}
          </p>
        ) : null}
      </form>

      {problem === null ? null : (
        <div role="alert" className="problem">
          <p>{problem}</p>
          {moved === null ? null : (
            <button
              type="button"
              onClick={() => {
                setUrl(moved);
                setProblem(null);
              }}
            >
              Try again with {new URL(moved).origin}
            </button>
          )}
        </div>
      )}

      {found === null ? null : (
        <section className="panel" aria-labelledby="found-title">
          <h2 id="found-title">What FlawDot found</h2>
          <p>
            {found.totalFound === 1 ? "1 page" : `${String(found.totalFound)} pages`} on{" "}
            <code>{found.origin}</code>.
          </p>
          {found.notes.length === 0 ? null : (
            <ul className="notes">
              {found.notes.map((note) => (
                <li key={note.code}>{note.message}</li>
              ))}
            </ul>
          )}
          {robotsNote === undefined || respectRobots ? null : (
            <button
              type="button"
              onClick={() => {
                setRespectRobots(true);
                void find(true);
              }}
            >
              Respect robots.txt and look again
            </button>
          )}
          <fieldset>
            <legend>Choose what to analyze</legend>
            {found.options.map((option) => (
              <label key={option.id} className="option">
                <input
                  type="radio"
                  name="option"
                  checked={choice === option.id}
                  onChange={() => {
                    setChoice(option.id);
                  }}
                />
                <span>
                  <strong>{OPTION_LABEL[option.id]}</strong>
                  {option.isRecommended ? " (recommended)" : ""}: {captureCount(option.captures)},
                  about {String(option.minutes)} min
                </span>
                <span className="cost">{costText(option.costUsd)}</span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            disabled={phase !== "idle" || found.options.length === 0}
            onClick={() => void start()}
          >
            {phase === "starting" ? "Starting…" : "Start analysis"}
          </button>
        </section>
      )}
    </section>
  );
}
