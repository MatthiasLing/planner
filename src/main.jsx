import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

function groupCandidatesByArea(candidates) {
  return candidates.reduce((groups, candidate) => {
    const area = candidate.place.area || "Other areas";
    groups[area] ??= [];
    groups[area].push(candidate);
    return groups;
  }, {});
}

const steps = [
  [
    "clarifying",
    "Confirm requirements",
    {
      date: "2026-12-21",
      time: "18:00",
      location: "New York City",
      activities: ["coffee", "activity"],
    },
  ],
  ["requirements_confirmed", "Generate strategies"],
  ["strategies_generated", "Retrieve candidates"],
  ["candidates_ready", "Generate drafts"],
  ["drafts_ready", "Select first candidates"],
  ["selection_pending", "Validate itinerary"],
  ["validated", "Finalize itinerary"],
];

function App() {
  const [prompt, setPrompt] = useState(
    "Plan a coffee date and activity in NYC",
  );
  const [session, setSession] = useState(null);
  const [pendingRequirements, setPendingRequirements] = useState(null);
  const [areaInput, setAreaInput] = useState("");
  const [savedSessions, setSavedSessions] = useState([]);
  const [error, setError] = useState("");
  const [loadingMessage, setLoadingMessage] = useState("");
  const [isDevMode, setIsDevMode] = useState(false);
  const [modelStatus, setModelStatus] = useState({
    state: "checking",
    message: "Checking local model…",
  });

  async function refreshSessions() {
    setSavedSessions(await window.planner.planning.list());
  }

  useEffect(() => {
    setLoadingMessage("Loading saved sessions…");
    Promise.all([
      refreshSessions(),
      window.planner.app.isDevMode().then(setIsDevMode),
    ])
      .catch((nextError) => setError(nextError.message))
      .finally(() => setLoadingMessage(""));
  }, []);

  useEffect(() => {
    let unsubscribe;
    window.planner.llm
      .getStatus()
      .then(setModelStatus)
      .catch((nextError) => setError(nextError.message));
    unsubscribe = window.planner.llm.onStatus(setModelStatus);
    return () => unsubscribe();
  }, []);

  async function deleteAllSessions() {
    if (
      !window.confirm(
        "Delete all saved planning sessions? This cannot be undone.",
      )
    )
      return;
    try {
      setError("");
      setLoadingMessage("Deleting saved sessions…");
      await window.planner.planning.deleteAll();
      setSession(null);
      await refreshSessions();
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setLoadingMessage("");
    }
  }

  async function startPlanning() {
    try {
      setError("");
      setLoadingMessage("Creating planning session…");
      setSession(await window.planner.planning.start(null, prompt));
      await refreshSessions();
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setLoadingMessage("");
    }
  }

  async function openSession(sessionId) {
    try {
      setError("");
      setLoadingMessage("Opening saved session…");
      setSession(await window.planner.planning.get(sessionId));
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setLoadingMessage("");
    }
  }

  async function advance(action, payload) {
    try {
      setError("");
      setLoadingMessage("Saving workflow step…");
      setSession(
        await window.planner.planning.advance(session.id, action, payload),
      );
      await refreshSessions();
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setLoadingMessage("");
    }
  }

  async function runStep() {
    try {
      const step = steps.find(([state]) => state === session.state);
      if (!step) return;
      if (session.state === "clarifying") {
        setError("");
        setLoadingMessage("Extracting requirements with the local model…");
        const requirements = await window.planner.planning.extractIntent(
          session.id,
        );
        setPendingRequirements(requirements);
        return;
      }
      if (session.state === "drafts_ready") {
        for (const segment of session.segments) {
          await advance("selectCandidate", [
            segment.id,
            segment.candidateSet.candidates[0].id,
          ]);
        }
        return;
      }
      const actions = {
        requirements_confirmed: "generateStrategies",
        strategies_generated: "retrieveCandidates",
        candidates_ready: "generateDrafts",
        selection_pending: "validate",
        validated: "finalize",
      };
      return advance(actions[session.state]);
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setLoadingMessage("");
    }
  }

  async function confirmGeography(geographyMode) {
    const locations = pendingRequirements.locations?.length
      ? pendingRequirements.locations
      : pendingRequirements.location
        ? [pendingRequirements.location]
        : [];
    if (geographyMode === "location_based" && !locations.length) return;
    const requirements = {
      ...pendingRequirements,
      geographyMode,
      locations,
    };
    setPendingRequirements(null);
    await advance("confirmRequirements", requirements);
  }

  async function interpretGeography() {
    if (!areaInput.trim()) return;
    try {
      setError("");
      setLoadingMessage("Interpreting geographic preference…");
      const requirements = await window.planner.planning.extractIntent(
        session.id,
        `${session.prompt}\n\nGeographic clarification: ${areaInput}`,
      );
      setPendingRequirements(requirements);
      setAreaInput("");
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setLoadingMessage("");
    }
  }

  const nextStep = session && steps.find(([state]) => state === session.state);
  const modelReady = modelStatus.state === "ready";
  const workflowReady =
    !loadingMessage &&
    !pendingRequirements &&
    (!session || session.state !== "clarifying" || modelReady);

  return (
    <main className="workflow-shell">
      <header>
        <p className="eyebrow">Phase 2 prototype</p>
        <h1>{session ? session.prompt : "Planner workflow"}</h1>
        <p>
          {session
            ? "Continue where you left off."
            : "Advance a mocked itinerary through each planning stage."}
        </p>
      </header>
      {modelStatus.state !== "ready" && (
        <div
          className={`notice ${modelStatus.state === "error" ? "error" : "loading"}`}
          role={modelStatus.state === "error" ? "alert" : "status"}
        >
          <span className="spinner" aria-hidden="true" />
          {modelStatus.message}
        </div>
      )}
      {loadingMessage && (
        <div className="notice loading" role="status">
          <span className="spinner" aria-hidden="true" />
          {loadingMessage}
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {!session ? (
        <>
          <section className="card start-card">
            <label htmlFor="prompt">Planning prompt</label>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              disabled={Boolean(loadingMessage)}
            />
            <button
              type="button"
              onClick={startPlanning}
              disabled={Boolean(loadingMessage)}
            >
              Start planning
            </button>
          </section>
          <section className="card key-card">
            <h2>Local model</h2>
            <p>
              Intent extraction uses lmstudio-community/Qwen3.5-2B-MLX-4bit
              through LM Studio at http://localhost:1235/v1/chat/completions.
            </p>
          </section>
          {savedSessions.length > 0 && (
            <section className="card saved-sessions">
              <h2>Saved sessions</h2>
              <p>Sessions are saved automatically after each step.</p>
              {savedSessions.map((savedSession) => (
                <button
                  className="saved-session"
                  type="button"
                  key={savedSession.id}
                  onClick={() => openSession(savedSession.id)}
                  disabled={Boolean(loadingMessage)}
                >
                  <span>{savedSession.prompt}</span>
                  <small>
                    {savedSession.state} · updated{" "}
                    {new Date(savedSession.updatedAt).toLocaleString()}
                  </small>
                </button>
              ))}
            </section>
          )}
          {isDevMode && (
            <section className="card dev-tools">
              <h2>Developer tools</h2>
              <p>Use this to reset local planning data while developing.</p>
              <button
                className="danger"
                type="button"
                onClick={deleteAllSessions}
                disabled={Boolean(loadingMessage)}
              >
                Delete all saved sessions
              </button>
            </section>
          )}
        </>
      ) : (
        <>
          <section className="card status-card">
            <div>
              <span className="eyebrow">Current state</span>
              <strong>{session.state}</strong>
              <small className="save-status">Saved automatically</small>
            </div>
            <div className="status-actions">
              <button
                className="secondary"
                type="button"
                onClick={() => setSession(null)}
                disabled={Boolean(loadingMessage)}
              >
                All sessions
              </button>
              <button
                type="button"
                onClick={runStep}
                disabled={!nextStep || !workflowReady}
              >
                {loadingMessage
                  ? "Working…"
                  : !modelReady && session.state === "clarifying"
                    ? "Waiting for model…"
                    : (nextStep?.[1] ?? "Complete")}
              </button>
            </div>
          </section>
          {pendingRequirements && (
            <section className="card geography-card">
              <h2>Where should Planner search?</h2>
              <p>
                Use areas to keep the itinerary geographically focused, or let
                Planner find the strongest options anywhere in NYC.
              </p>
              <p>
                {pendingRequirements.locations?.length ||
                pendingRequirements.location
                  ? `Inferred areas: ${(pendingRequirements.locations?.length ? pendingRequirements.locations : [pendingRequirements.location]).join(", ")}`
                  : "No specific area was inferred yet."}
              </p>
              <label htmlFor="areas">Add a geographic preference</label>
              <input
                id="areas"
                value={areaInput}
                onChange={(event) => setAreaInput(event.target.value)}
                placeholder="Somewhere near Williamsburg, but not too far from Manhattan"
              />
              <div className="geography-actions">
                <button
                  className="secondary"
                  type="button"
                  onClick={interpretGeography}
                  disabled={!areaInput.trim() || Boolean(loadingMessage)}
                >
                  Interpret preference
                </button>
                <button
                  type="button"
                  onClick={() => confirmGeography("location_based")}
                  disabled={
                    !(
                      pendingRequirements.locations?.length ||
                      pendingRequirements.location
                    ) || Boolean(loadingMessage)
                  }
                >
                  Search inferred areas
                </button>
                <button
                  type="button"
                  onClick={() => confirmGeography("flexible")}
                  disabled={Boolean(loadingMessage)}
                >
                  Be flexible
                </button>
              </div>
            </section>
          )}
          <section className="steps">
            {steps.map(([state, label]) => (
              <div
                className={`step ${state === session.state ? "current" : ""} ${steps.findIndex(([item]) => item === session.state) > steps.findIndex(([item]) => item === state) ? "complete" : ""}`}
                key={state}
              >
                <span>{steps.findIndex(([item]) => item === state) + 1}</span>
                <label>
                  {state === "clarifying"
                    ? "Extract and confirm requirements"
                    : label}
                </label>
              </div>
            ))}
          </section>
          <section className="card summary">
            <h2>Session summary</h2>
            <p>
              {session.strategies.length} strategies · {session.segments.length}{" "}
              segments · {session.drafts.length} drafts
            </p>
            {session.segments.map((segment) => (
              <div className="candidate-group" key={segment.id}>
                <h3>{segment.category}</h3>
                {Object.entries(
                  groupCandidatesByArea(segment.candidateSet.candidates),
                ).map(([area, candidates]) => (
                  <div className="area-group" key={area}>
                    <h4>{area}</h4>
                    {candidates.map((candidate) => (
                      <p className="candidate" key={candidate.id}>
                        <strong>{candidate.place.name}</strong> ·{" "}
                        {candidate.place.address}
                        {candidate.sourceUrl && (
                          <>
                            {" "}
                            ·{" "}
                            <a href={candidate.sourceUrl}>{candidate.source}</a>
                          </>
                        )}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            ))}
            <pre>{JSON.stringify(session.events, null, 2)}</pre>
          </section>
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
