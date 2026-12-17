import { StrictMode, useState } from 'react';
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
  const [error, setError] = useState('');

  async function startPlanning() {
    setError('');
    setSession(await window.planner.planning.start(null, prompt));
  }

  async function advance(action, payload) {
    try {
      setError('');
      setSession(await window.planner.planning.advance(session.id, action, payload));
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
      <header><p className="eyebrow">Phase 2 prototype</p><h1>Planner workflow</h1><p>Advance a mocked itinerary through each planning stage.</p></header>
      {!session ? (
        <section className="card start-card"><label htmlFor="prompt">Planning prompt</label><textarea id="prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} /><button type="button" onClick={startPlanning}>Start planning</button></section>
      ) : (
        <>
          <section className="card status-card"><div><span className="eyebrow">Current state</span><strong>{session.state}</strong></div><button type="button" onClick={runStep} disabled={!nextStep}>{nextStep?.[1] ?? 'Complete'}</button></section>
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
