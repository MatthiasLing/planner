import assert from "node:assert/strict";
import test from "node:test";
import { createGooglePlacesProvider } from "../domain/google-places";
import { createTripRequirements } from "../domain/model";
import { createMockPlacesProvider } from "../domain/mock-providers";
import {
  createLocalTransitProvider,
  findNearestStation,
  findStationPath,
} from "../domain/local-transit";
import {
  PlanningWorkflow,
  runMockPlanningFlow,
} from "../domain/planning-workflow";

test("runs a complete planning flow with mocked providers", async () => {
  const result = await runMockPlanningFlow({
    projectId: 1,
    prompt: "Plan a date night in NYC",
  });
  assert.equal(result.state, "finalized");
  assert.equal(result.strategies.length, 3);
  assert.equal(result.segments.length, 2);
  assert.equal(result.drafts.length, 3);
  assert.equal(result.segments[0].candidateSet.targetCount, 5);
  assert.ok(result.events.some(({ type }) => type === "itinerary_finalized"));
});

test("resumes a workflow from a serialized snapshot", async () => {
  const workflow = PlanningWorkflow.start({
    projectId: 1,
    prompt: "Find coffee and an activity",
  });
  workflow.confirmRequirements({ activities: ["coffee", "activity"] });
  workflow.generateStrategies();
  const resumed = PlanningWorkflow.resume(structuredClone(workflow.snapshot()));
  await resumed.retrieveCandidates();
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

test("rejects invalid state transitions and selections", async () => {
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
  await workflow.retrieveCandidates();
  workflow.generateDrafts();
  assert.throws(
    () => workflow.selectCandidate("missing", "missing"),
    /does not belong/,
  );
});

test("supports location-based and flexible geography modes", async () => {
  const locationWorkflow = PlanningWorkflow.start({
    projectId: 1,
    prompt: "Coffee in Chelsea or SoHo",
  });
  locationWorkflow.confirmRequirements({
    activities: ["coffee"],
    locations: ["Chelsea", "SoHo"],
    geographyMode: "location_based",
  });
  locationWorkflow.generateStrategies();
  await locationWorkflow.retrieveCandidates();
  assert.equal(
    locationWorkflow.snapshot().requirements?.geographyMode,
    "location_based",
  );
  const areas = new Set(
    locationWorkflow
      .snapshot()
      .segments[0].candidateSet.candidates.map(({ place }) => place.area),
  );
  assert.equal(areas.size, 2);

  const flexibleWorkflow = PlanningWorkflow.start({
    projectId: 1,
    prompt: "Find a museum and coffee",
  });
  flexibleWorkflow.confirmRequirements({
    activities: ["museum", "coffee"],
    geographyMode: "flexible",
  });
  flexibleWorkflow.generateStrategies();
  await flexibleWorkflow.retrieveCandidates();
  assert.equal(
    flexibleWorkflow.snapshot().requirements?.geographyMode,
    "flexible",
  );
});

test("normalizes Google Places results with attribution", async () => {
  let request: RequestInit | undefined;
  const provider = createGooglePlacesProvider({
    apiKey: "test-key",
    fetcher: async (_url, init) => {
      request = init;
      return new Response(
        JSON.stringify({
          places: [
            {
              id: "places/123",
              location: { latitude: 40.7359, longitude: -74.0036 },
              displayName: { text: "Cafe Test" },
              primaryType: "cafe",
              formattedAddress: "1 Main Street, New York, NY",
              rating: 4.5,
              priceLevel: "PRICE_LEVEL_MODERATE",
              googleMapsUri: "https://maps.google.com/?cid=123",
            },
          ],
        }),
        { status: 200 },
      );
    },
  });

  const [candidate] = await provider.search({ category: "coffee" });
  assert.equal(candidate.place.providerId, "places/123");
  assert.deepEqual(candidate.place.location, {
    latitude: 40.7359,
    longitude: -74.0036,
  });
  assert.equal(candidate.place.priceLevel, 2);
  assert.equal(candidate.source, "google-places");
  assert.equal(candidate.sourceUrl, "https://maps.google.com/?cid=123");
  assert.match(String(request?.body), /coffee New York City/);
});

test("keeps mock candidates available for a broad NYC location", async () => {
  const candidates = await createMockPlacesProvider().search({
    category: "coffee",
    area: "New York City",
  });
  assert.equal(candidates.length, 5);
});

test("finds a local subway path between anchored places", () => {
  const provider = createLocalTransitProvider();
  const from = { latitude: 40.7359, longitude: -73.9906 };
  const to = { latitude: 40.7167, longitude: -73.9625 };
  const origin = findNearestStation(from);
  const destination = findNearestStation(to);
  const leg = provider.calculate({ from, to });
  assert.equal(leg.feasible, true);
  assert.ok(origin);
  assert.ok(destination);
  assert.deepEqual(
    leg.routeStationIds,
    findStationPath(origin.station.id, destination.station.id),
  );
  assert.ok((leg.routeStationIds?.length ?? 0) > 1);
});

test("routes selected venues and rejects an infeasible connection", async () => {
  const calls: { from: unknown; to: unknown }[] = [];
  let feasible = false;
  const routes = {
    calculate: (input: {
      from: string | { latitude: number; longitude: number };
      to: string | { latitude: number; longitude: number };
    }) => {
      calls.push(input);
      return {
        id: "route",
        provider: "test",
        from: "origin",
        to: "destination",
        mode: "subway",
        durationMinutes: null,
        walkingMinutes: 0,
        transfers: null,
        feasible,
      };
    },
  };
  const workflow = PlanningWorkflow.resume(
    PlanningWorkflow.start({
      projectId: 1,
      prompt: "coffee and activity",
    }).snapshot(),
    { routes },
  );
  workflow.confirmRequirements({ activities: ["coffee", "activity"] });
  workflow.generateStrategies();
  await workflow.retrieveCandidates();
  workflow.generateDrafts();
  const [first, second] = workflow.snapshot().segments;
  workflow.selectCandidate(first.id, first.candidateSet.candidates[0].id);
  workflow.selectCandidate(second.id, second.candidateSet.candidates[0].id);
  assert.deepEqual(calls.at(-1), {
    from: first.candidateSet.candidates[0].place.location,
    to: second.candidateSet.candidates[0].place.location,
  });
  assert.throws(() => workflow.validate(), /not connected by transit/);
  feasible = true;
  workflow.selectCandidate(first.id, first.candidateSet.candidates[1].id);
  assert.deepEqual(
    calls.at(-1)?.from,
    first.candidateSet.candidates[1].place.location,
  );
  assert.equal(
    workflow.snapshot().drafts[0].segments[1].transitLeg?.feasible,
    true,
  );
  assert.equal(workflow.validate().state, "validated");
});
