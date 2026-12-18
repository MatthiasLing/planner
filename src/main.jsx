import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const steps = [
  ['clarifying', 'Confirm requirements', { date: '2026-12-21', time: '18:00', location: 'New York City', activities: ['coffee', 'activity'] }],
  ['requirements_confirmed', 'Generate strategies'],
  ['strategies_generated', 'Retrieve candidates'],
  ['candidates_ready', 'Generate drafts'],
  ['drafts_ready', 'Select first candidates'],
  ['selection_pending', 'Validate itinerary'],
  ['validated', 'Finalize itinerary'],
];

function App() {
  const [prompt, setPrompt] = useState('Plan a coffee date and activity in NYC');
  const [session, setSession] = useState(null);
  const [savedSessions, setSavedSessions] = useState([]);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState('');

  async function refreshSessions() {
    setSavedSessions(await window.planner.planning.list());
  }

  useEffect(() => {
    Promise.all([refreshSessions(), window.planner.llm.hasKey().then(setHasApiKey)]).catch((nextError) => setError(nextError.message));
  }, []);

  async function saveApiKey() {
    try {
      setError('');
      await window.planner.llm.setKey(apiKey);
      setApiKey('');
      setHasApiKey(true);
    } catch (nextError) {
      setError(nextError.message);
    }
  }

  async function startPlanning() {
    try {
      setError('');
      setSession(await window.planner.planning.start(null, prompt));
      await refreshSessions();
    } catch (nextError) {
      setError(nextError.message);
    }
  }

  async function openSession(sessionId) {
    try {
      setError('');
      setSession(await window.planner.planning.get(sessionId));
    } catch (nextError) {
      setError(nextError.message);
    }
  }

  async function advance(action, payload) {
    try {
      setError('');
      setSession(await window.planner.planning.advance(session.id, action, payload));
      await refreshSessions();
    } catch (nextError) {
      setError(nextError.message);
    }
  }

  async function runStep() {
    try {
      const step = steps.find(([state]) => state === session.state);
      if (!step) return;
      if (session.state === 'clarifying') {
        const requirements = await window.planner.planning.extractIntent(session.id);
        return advance('confirmRequirements', requirements);
      }
      if (session.state === 'drafts_ready') {
        for (const segment of session.segments) {
          await advance('selectCandidate', [segment.id, segment.candidateSet.candidates[0].id]);
        }
        return;
      }
      const actions = {
        requirements_confirmed: 'generateStrategies',
        strategies_generated: 'retrieveCandidates',
        candidates_ready: 'generateDrafts',
        selection_pending: 'validate',
        validated: 'finalize',
      };
      return advance(actions[session.state]);
    } catch (nextError) {
      setError(nextError.message);
    }
  }

  const nextStep = session && steps.find(([state]) => state === session.state);

  return (
    <main className="workflow-shell">
      <header><p className="eyebrow">Phase 2 prototype</p><h1>{session ? session.prompt : 'Planner workflow'}</h1><p>{session ? 'Continue where you left off.' : 'Advance a mocked itinerary through each planning stage.'}</p></header>
      {!session ? (
        <>
          <section className="card start-card"><label htmlFor="prompt">Planning prompt</label><textarea id="prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} /><button type="button" onClick={startPlanning}>Start planning</button></section>
          <section className="card key-card"><h2>OpenAI connection</h2>{hasApiKey ? <><p>Your API key is stored securely on this device.</p><button className="secondary" type="button" onClick={async () => { await window.planner.llm.clearKey(); setHasApiKey(false); }}>Remove key</button></> : <><label htmlFor="api-key">API key</label><input id="api-key" type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="sk-..." /><button type="button" onClick={saveApiKey}>Save securely</button></>}</section>
          {savedSessions.length > 0 && <section className="card saved-sessions"><h2>Saved sessions</h2><p>Sessions are saved automatically after each step.</p>{savedSessions.map((savedSession) => <button className="saved-session" type="button" key={savedSession.id} onClick={() => openSession(savedSession.id)}><span>{savedSession.prompt}</span><small>{savedSession.state} · updated {new Date(savedSession.updatedAt).toLocaleString()}</small></button>)}</section>}
        </>
      ) : (
        <>
          <section className="card status-card"><div><span className="eyebrow">Current state</span><strong>{session.state}</strong><small className="save-status">Saved automatically</small></div><div className="status-actions"><button className="secondary" type="button" onClick={() => setSession(null)}>All sessions</button><button type="button" onClick={runStep} disabled={!nextStep}>{nextStep?.[1] ?? 'Complete'}</button></div></section>
          <section className="steps">{steps.map(([state, label]) => <div className={`step ${state === session.state ? 'current' : ''} ${steps.findIndex(([item]) => item === session.state) > steps.findIndex(([item]) => item === state) ? 'complete' : ''}`} key={state}><span>{steps.findIndex(([item]) => item === state) + 1}</span><label>{state === 'clarifying' ? 'Extract and confirm requirements' : label}</label></div>)}</section>
          <section className="card summary"><h2>Session summary</h2><p>{session.strategies.length} strategies · {session.segments.length} segments · {session.drafts.length} drafts</p><pre>{JSON.stringify(session.events, null, 2)}</pre></section>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
