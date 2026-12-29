import { useId, useState, type FormEvent } from "react";
import { useLoaderData, useRevalidator } from "react-router";
import {
  CATEGORIES,
  REPORT_LANGUAGES,
  VIEWPORT_NAMES,
  settingsSchema,
  type Category,
  type Settings as SettingsData,
  type ViewportName,
} from "@flawdot/core-model";
import { ApiError, type ApiClient, type Status } from "../../api-client.js";
import { ConnectClaude } from "../new-analysis/ConnectClaude.js";

export interface SettingsLoad {
  status: Status;
  settings: SettingsData;
}

const CATEGORY_LABEL: Readonly<Record<Category, string>> = {
  ui: "UI",
  ux: "UX",
  accessibility: "Accessibility",
  conversion: "Conversion",
};

/**
 * What FlawDot keeps for all sites: the AI key (said to be there, never shown), the language and the level of the AI, the
 * viewports, the weights of the four categories (a change counts for the past analyses too: their scores are worked out
 * again when they are read) and how much of a page is captured.
 */
export function Settings({ api }: { api: ApiClient }) {
  const { status, settings } = useLoaderData() as SettingsLoad;
  const revalidator = useRevalidator();
  const [language, setLanguage] = useState(settings.defaultLanguage);
  const [tier, setTier] = useState(settings.aiTier);
  const [viewports, setViewports] = useState<readonly ViewportName[]>(settings.viewports);
  const [weights, setWeights] = useState<Record<Category, string>>(
    Object.fromEntries(
      CATEGORIES.map((name) => [name, String(Math.round(settings.weights[name] * 100))]),
    ) as Record<Category, string>,
  );
  const [maxElements, setMaxElements] = useState(String(settings.captureLimits.maxElements));
  const [maxHeight, setMaxHeight] = useState(String(settings.captureLimits.maxHeight));
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [changingKey, setChangingKey] = useState(false);
  const ids = { language: useId(), tier: useId(), elements: useId(), height: useId() };

  const total = CATEGORIES.reduce((sum, name) => sum + (Number(weights[name]) || 0), 0);

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    setNote(null);
    setProblem(null);
    if (total !== 100) {
      setProblem(`The weights add up to ${String(total)}%. They must add up to 100%.`);
      return;
    }
    const candidate = settingsSchema.safeParse({
      weights: Object.fromEntries(CATEGORIES.map((name) => [name, Number(weights[name]) / 100])),
      defaultLanguage: language,
      aiTier: tier,
      viewports,
      captureLimits: { maxElements: Number(maxElements), maxHeight: Number(maxHeight) },
    });
    if (!candidate.success) {
      setProblem(
        viewports.length === 0
          ? "Choose at least one viewport."
          : "Some value is out of range: 20 to 1000 elements, and 1000 to 50000 pixels of height.",
      );
      return;
    }
    try {
      await api.settings.update(candidate.data);
      setNote("Settings saved. The scores of past analyses use the new weights.");
      await revalidator.revalidate();
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "The settings could not be saved.");
    }
  }

  async function removeKey(): Promise<void> {
    setNote(null);
    setProblem(null);
    try {
      await api.key.clear();
      setNote("The key was removed.");
      await revalidator.revalidate();
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "The key could not be removed.");
    }
  }

  return (
    <section aria-labelledby="settings-title">
      <h1 id="settings-title">Settings</h1>
      {note === null ? null : <p role="status">{note}</p>}
      {problem === null ? null : <p role="alert">{problem}</p>}

      <section className="panel" aria-labelledby="key-title">
        <h2 id="key-title">AI key</h2>
        {status.hasKey ? (
          <>
            <p>A key is saved. FlawDot never shows it again.</p>
            {status.keyBackend === undefined ? null : (
              <p className="meta">
                {status.keyBackend === "keyring"
                  ? "It is kept in the keychain of your system."
                  : "It is kept in a file that only you can read, in the folder of FlawDot, because the keychain of this system could not be used."}
              </p>
            )}
            <div className="actions">
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  setChangingKey(!changingKey);
                }}
              >
                Change the key
              </button>
              <button type="button" className="quiet" onClick={() => void removeKey()}>
                Remove the key
              </button>
            </div>
          </>
        ) : (
          <p>No key is saved: FlawDot checks pages with its rules only, for free.</p>
        )}
        {status.hasKey && !changingKey ? null : (
          <ConnectClaude
            api={api}
            onSaved={() => {
              setChangingKey(false);
              setNote("The key was saved.");
              void revalidator.revalidate();
            }}
            onSkip={() => {
              setChangingKey(false);
            }}
          />
        )}
      </section>

      <form
        className="settings-form"
        noValidate
        onSubmit={(event) => void save(event)}
        aria-label="Settings of the analyses"
      >
        <h2>Analyses</h2>
        <p className="meta">
          What every new analysis starts from. You can change it for one analysis on the first
          screen.
        </p>

        <fieldset className="setting">
          <legend>General</legend>
          <div className="setting-grid">
            <div className="field">
              <label htmlFor={ids.language}>Language of the report</label>
              <select
                id={ids.language}
                value={language}
                onChange={(event) => {
                  setLanguage(event.target.value as typeof language);
                }}
              >
                {REPORT_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {code === "it" ? "Italian" : "English"}
                  </option>
                ))}
              </select>
              <p className="hint">The texts of the problems and of the files that you save.</p>
            </div>
            <div className="field">
              <label htmlFor={ids.tier}>AI level</label>
              <select
                id={ids.tier}
                value={tier}
                onChange={(event) => {
                  setTier(event.target.value as typeof tier);
                }}
              >
                <option value="accurate">Accurate</option>
                <option value="economy">Economy (cheaper, less careful)</option>
              </select>
              <p className="hint">
                Accurate asks Claude Sonnet 5.5, Economy asks Claude Haiku 5.5. It counts only with
                a key.
              </p>
            </div>
          </div>
        </fieldset>

        <fieldset className="setting">
          <legend>Viewports</legend>
          <p className="hint">
            Saved: <span>{settings.viewports.join(", ")}</span>
          </p>
          <div className="chips">
            {VIEWPORT_NAMES.map((name) => (
              <label key={name} className="chip">
                <input
                  type="checkbox"
                  checked={viewports.includes(name)}
                  onChange={(event) => {
                    setViewports(
                      event.target.checked
                        ? VIEWPORT_NAMES.filter((one) => one === name || viewports.includes(one))
                        : viewports.filter((one) => one !== name),
                    );
                  }}
                />
                {name[0]?.toUpperCase()}
                {name.slice(1)}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="setting">
          <legend>Weight of each category in the total score (%)</legend>
          <p className="hint">
            A change counts for the past analyses too: their scores are worked out again.
          </p>
          <ul className="weights">
            {CATEGORIES.map((name) => (
              <li key={name}>
                <label>
                  {CATEGORY_LABEL[name]}
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={weights[name]}
                    onChange={(event) => {
                      setWeights({ ...weights, [name]: event.target.value });
                    }}
                  />
                </label>
                <span className="unit" aria-hidden="true">
                  %
                </span>
                <span className="share" aria-hidden="true">
                  <i
                    style={{
                      width: `${String(Math.min(100, Math.max(0, Number(weights[name]) || 0)))}%`,
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
          <p className={total === 100 ? "total" : "total off"}>Total: {String(total)}%</p>
        </fieldset>

        <fieldset className="setting">
          <legend>How much of a page is captured</legend>
          <div className="setting-grid">
            <div className="field">
              <label htmlFor={ids.elements}>Elements per page (20 to 1000)</label>
              <input
                id={ids.elements}
                type="number"
                min={20}
                max={1000}
                value={maxElements}
                onChange={(event) => {
                  setMaxElements(event.target.value);
                }}
              />
              <p className="hint">The elements that get a circle. A longer page has more.</p>
            </div>
            <div className="field">
              <label htmlFor={ids.height}>Height in pixels (1000 to 50000)</label>
              <input
                id={ids.height}
                type="number"
                min={1000}
                max={50000}
                value={maxHeight}
                onChange={(event) => {
                  setMaxHeight(event.target.value);
                }}
              />
              <p className="hint">What is below this height is not captured.</p>
            </div>
          </div>
        </fieldset>

        <div className="form-foot">
          <button type="submit">Save the settings</button>
        </div>
      </form>
    </section>
  );
}
