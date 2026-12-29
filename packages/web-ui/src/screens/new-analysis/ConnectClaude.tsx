import { useId, useState, type FormEvent } from "react";
import { ApiError, type ApiClient } from "../../api-client.js";

type Phase = "idle" | "testing";

/**
 * The panel that asks for the key of Anthropic. It can be skipped: without a key FlawDot checks the page with its rules,
 * for free. The key is typed in a password field, sent once to the server and never shown again; the answer is only
 * whether the service accepted it.
 */
export function ConnectClaude({
  api,
  onSaved,
  onSkip,
}: {
  api: ApiClient;
  onSaved: () => void;
  onSkip: () => void;
}) {
  const [apiKey, setApiKey] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const keyId = useId();
  const hintId = useId();

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (apiKey.trim() === "") {
      setProblem("Paste your API key first.");
      return;
    }
    setPhase("testing");
    setProblem(null);
    try {
      const verdict = await api.key.set(apiKey.trim());
      if (verdict === "rejected") {
        setPhase("idle");
        setProblem("Anthropic did not accept this key. Check it and try again.");
        return;
      }
      setApiKey("");
      setPhase("idle");
      onSaved();
    } catch (error) {
      setPhase("idle");
      setProblem(error instanceof ApiError ? error.message : "The key could not be tested.");
    }
  }

  return (
    <section className="panel key-panel" aria-labelledby="connect-title">
      <h2 id="connect-title">Connect Claude</h2>
      <p id={hintId}>
        FlawDot uses your own Anthropic API key for the AI checks. It is kept in your system
        keychain and only sent to Anthropic.
      </p>
      <form onSubmit={(event) => void save(event)}>
        <label className="visually-hidden" htmlFor={keyId}>
          API key
        </label>
        <div className="row">
          <input
            id={keyId}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={apiKey}
            aria-describedby={hintId}
            onChange={(event) => {
              setApiKey(event.target.value);
            }}
          />
          <button type="submit" disabled={phase === "testing"}>
            {phase === "testing" ? "Testing…" : "Save and test"}
          </button>
        </div>
        {problem === null ? null : <p role="alert">{problem}</p>}
      </form>
      <p>
        No key yet?{" "}
        <a href="https://console.anthropic.com" target="_blank" rel="noopener noreferrer">
          Get one at console.anthropic.com
        </a>
      </p>
      <p>
        Or skip it: FlawDot still runs the accessibility rules (axe-core) for free. UI, UX and
        conversion checks need the AI.{" "}
        <button type="button" className="link" onClick={onSkip}>
          Skip, use rules only
        </button>
      </p>
    </section>
  );
}
