const test = require('node:test');
const assert = require('node:assert/strict');
const { PlanningWorkflow, runMockPlanningFlow } = require('../domain/planning-workflow.cjs');

test('runs a complete planning flow with mocked providers', () => {
  const result = runMockPlanningFlow({ projectId: 1, prompt: 'Plan a date night in NYC' });

  assert.equal(result.state, 'finalized');
  assert.equal(result.strategies.length, 3);
  assert.equal(result.segments.length, 2);
  assert.equal(result.drafts.length, 3);
  assert.ok(result.events.some(({ type }) => type === 'itinerary_finalized'));
});

test('resumes a workflow from a serialized snapshot', () => {
  const workflow = PlanningWorkflow.start({ projectId: 1, prompt: 'Find coffee and an activity' });
  workflow.confirmRequirements({ activities: ['coffee', 'activity'] });
  workflow.generateStrategies();

  const resumed = PlanningWorkflow.resume(JSON.parse(JSON.stringify(workflow.snapshot())));
  resumed.retrieveCandidates();
  assert.equal(resumed.snapshot().state, 'candidates_ready');
});

test('rejects invalid state transitions and selections', () => {
  const workflow = PlanningWorkflow.start({ projectId: 1, prompt: 'Plan a day' });
  assert.throws(() => workflow.generateStrategies(), /Cannot advance from clarifying/);

  workflow.confirmRequirements({ activities: ['coffee'] });
  workflow.generateStrategies();
  workflow.retrieveCandidates();
  workflow.generateDrafts();
  assert.throws(() => workflow.selectCandidate('missing', 'missing'), /does not belong/);
});
