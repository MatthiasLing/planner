import assert from "node:assert/strict";
import test from "node:test";
import { createTripRequirements } from "../domain/model";
import {
  PlanningWorkflow,
  runMockPlanningFlow,
} from "../domain/planning-workflow";

test("runs a complete planning flow with mocked providers", () => {
  const result = runMockPlanningFlow({
    projectId: 1,
    prompt: "Plan a date night in NYC",
  });
  assert.equal(result.state, "finalized");
  assert.equal(result.strategies.length, 3);
  assert.equal(result.segments.length, 2);
  assert.equal(result.drafts.length, 3);
  assert.ok(result.events.some(({ type }) => type === "itinerary_finalized"));
});

test("resumes a workflow from a serialized snapshot", () => {
  const workflow = PlanningWorkflow.start({
    projectId: 1,
    prompt: "Find coffee and an activity",
  });
  workflow.confirmRequirements({ activities: ["coffee", "activity"] });
  workflow.generateStrategies();
  const resumed = PlanningWorkflow.resume(structuredClone(workflow.snapshot()));
  resumed.retrieveCandidates();
  assert.equal(resumed.snapshot().state, "candidates_ready");
});

test("records extracted requirements before confirmation", () => {
  const workflow = PlanningWorkflow.start({
    projectId: 1,
    prompt: "Find coffee in NYC",
  });
  const requirements = createTripRequirements({ activities: ["coffee"] });
  workflow.recordIntent(requirements);
  const [event] = workflow.snapshot().events;
  assert.equal(event.type, "intent_extracted");
  if (event.type === "intent_extracted")
    assert.deepEqual(event.requirements, requirements);
});

test("rejects invalid state transitions and selections", () => {
  const workflow = PlanningWorkflow.start({
    projectId: 1,
    prompt: "Plan a day",
  });
  assert.throws(
    () => workflow.generateStrategies(),
    /Cannot advance from clarifying/,
  );
  workflow.confirmRequirements({ activities: ["coffee"] });
  workflow.generateStrategies();
  workflow.retrieveCandidates();
  workflow.generateDrafts();
  assert.throws(
    () => workflow.selectCandidate("missing", "missing"),
    /does not belong/,
  );
});
