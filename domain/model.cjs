const { randomUUID } = require('node:crypto');

function createTripRequirements(input = {}) {
  return {
    date: input.date ?? null,
    time: input.time ?? null,
    location: input.location ?? null,
    activities: input.activities ?? [],
    budget: input.budget ?? null,
    foodPreferences: input.foodPreferences ?? [],
    accessibility: input.accessibility ?? [],
    transitPreferences: input.transitPreferences ?? [],
    hardConstraints: input.hardConstraints ?? [],
    softPreferences: input.softPreferences ?? [],
    unknowns: input.unknowns ?? [],
  };
}

function createPlanningSession({ projectId, prompt }) {
  return {
    id: randomUUID(),
    projectId,
    prompt,
    state: 'clarifying',
    requirements: null,
    strategies: [],
    segments: [],
    drafts: [],
    events: [],
  };
}

function createStrategy(input) {
  return { id: randomUUID(), ...input };
}

function createPlaceIdentity(input) {
  return { id: randomUUID(), ...input };
}

function createCandidate(input) {
  return { id: randomUUID(), ...input };
}

function createCandidateSet(input) {
  return { id: randomUUID(), candidates: [], ...input };
}

function createTransitLeg(input) {
  return { id: randomUUID(), ...input };
}

function createSegment(input) {
  return { id: randomUUID(), candidates: null, selectedCandidateId: null, transitLeg: null, ...input };
}

function createDraftItinerary(input) {
  return { id: randomUUID(), segments: [], ...input };
}

function createPreference(input) {
  return { id: randomUUID(), ...input };
}

function createEvent(input) {
  return { id: randomUUID(), createdAt: new Date().toISOString(), ...input };
}

module.exports = {
  createCandidate,
  createCandidateSet,
  createDraftItinerary,
  createEvent,
  createPlaceIdentity,
  createPlanningSession,
  createPreference,
  createSegment,
  createStrategy,
  createTransitLeg,
  createTripRequirements,
};
