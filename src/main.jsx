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
  const [error, setError] = useState('');

  async function refreshSessions() {
    setSavedSessions(await window.planner.planning.list());
  }

  useEffect(() => {
    refreshSessions().catch((nextError) => setError(nextError.message));
  }, []);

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
    const step = steps.find(([state]) => state === session.state);
    if (!step) return;
    if (session.state === 'clarifying') return advance('confirmRequirements', step[2]);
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
  }

  const nextStep = session && steps.find(([state]) => state === session.state);

  return (
    <main className="workflow-shell">
      <header><p className="eyebrow">Phase 2 prototype</p><h1>{session ? session.prompt : 'Planner workflow'}</h1><p>{session ? 'Continue where you left off.' : 'Advance a mocked itinerary through each planning stage.'}</p></header>
      {!session ? (
        <>
          <section className="card start-card"><label htmlFor="prompt">Planning prompt</label><textarea id="prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} /><button type="button" onClick={startPlanning}>Start planning</button></section>
          {savedSessions.length > 0 && <section className="card saved-sessions"><h2>Saved sessions</h2><p>Sessions are saved automatically after each step.</p>{savedSessions.map((savedSession) => <button className="saved-session" type="button" key={savedSession.id} onClick={() => openSession(savedSession.id)}><span>{savedSession.prompt}</span><small>{savedSession.state} · updated {new Date(savedSession.updatedAt).toLocaleString()}</small></button>)}</section>}
        </>
      ) : (
        <>
          <section className="card status-card"><div><span className="eyebrow">Current state</span><strong>{session.state}</strong><small className="save-status">Saved automatically</small></div><div className="status-actions"><button className="secondary" type="button" onClick={() => setSession(null)}>All sessions</button><button type="button" onClick={runStep} disabled={!nextStep}>{nextStep?.[1] ?? 'Complete'}</button></div></section>
          <section className="steps">{steps.map(([state, label]) => <div className={`step ${state === session.state ? 'current' : ''} ${steps.findIndex(([item]) => item === session.state) > steps.findIndex(([item]) => item === state) ? 'complete' : ''}`} key={state}><span>{steps.findIndex(([item]) => item === state) + 1}</span><label>{label}</label></div>)}</section>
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
