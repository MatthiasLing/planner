const {
  createCandidateSet,
  createDraftItinerary,
  createEvent,
  createPlanningSession,
  createSegment,
  createStrategy,
  createTripRequirements,
} = require('./model.cjs');
const { createMockPlacesProvider, createMockRoutesProvider } = require('./mock-providers.cjs');

const states = [
  'clarifying',
  'requirements_confirmed',
  'strategies_generated',
  'candidates_ready',
  'drafts_ready',
  'selection_pending',
  'validated',
  'finalized',
];

class PlanningWorkflow {
  constructor(snapshot, providers = {}) {
    this.session = snapshot;
    this.places = providers.places ?? createMockPlacesProvider();
    this.routes = providers.routes ?? createMockRoutesProvider();
  }

  static start(input) {
    return new PlanningWorkflow(createPlanningSession(input));
  }

  static resume(snapshot, providers) {
    return new PlanningWorkflow(snapshot, providers);
  }

  record(type, data = {}) {
    this.session.events.push(createEvent({ type, ...data }));
  }

  requireState(...allowed) {
    if (!allowed.includes(this.session.state)) {
      throw new Error(`Cannot advance from ${this.session.state}; expected ${allowed.join(' or ')}`);
    }
  }

  confirmRequirements(input) {
    this.requireState('clarifying');
    this.session.requirements = createTripRequirements(input);
    this.session.state = 'requirements_confirmed';
    this.record('requirements_confirmed', { requirements: this.session.requirements });
    return this.snapshot();
  }

  generateStrategies() {
    this.requireState('requirements_confirmed');
    this.session.strategies = [
      createStrategy({ name: 'Most convenient', objective: 'Minimize transit and walking', tradeoffs: ['Fewer neighborhoods'] }),
      createStrategy({ name: 'Best match', objective: 'Maximize activity fit', tradeoffs: ['Slightly longer transit'] }),
      createStrategy({ name: 'Wildcard', objective: 'Discover something unexpected', tradeoffs: ['Less predictable fit'] }),
    ];
    this.session.state = 'strategies_generated';
    this.record('strategies_generated', { strategyIds: this.session.strategies.map(({ id }) => id) });
    return this.snapshot();
  }

  retrieveCandidates() {
    this.requireState('strategies_generated');
    const categories = this.session.requirements.activities.length > 0 ? this.session.requirements.activities : ['coffee', 'activity'];
    this.session.segments = categories.map((category, index) => {
      const candidateSet = createCandidateSet({ category, targetCount: 2, candidates: this.places.search({ category }).slice(0, 2) });
      return createSegment({ order: index, category, candidateSet });
    });
    this.session.segments.forEach((segment, index) => {
      const first = segment.candidateSet.candidates[0];
      if (first) {
        segment.transitLeg = this.routes.calculate({ from: 'Union Square', to: first.place.address });
      }
    });
    this.session.state = 'candidates_ready';
    this.record('candidates_retrieved', { segmentIds: this.session.segments.map(({ id }) => id) });
    return this.snapshot();
  }

  generateDrafts() {
    this.requireState('candidates_ready');
    this.session.drafts = this.session.strategies.map((strategy) => createDraftItinerary({
      strategyId: strategy.id,
      label: strategy.name,
      confidence: 0.8,
      segments: this.session.segments.map((segment) => ({ ...segment })),
    }));
    this.session.state = 'drafts_ready';
    this.record('drafts_generated', { draftIds: this.session.drafts.map(({ id }) => id) });
    return this.snapshot();
  }

  selectCandidate(segmentId, candidateId) {
    this.requireState('drafts_ready', 'selection_pending');
    const segment = this.session.segments.find(({ id }) => id === segmentId);
    const candidate = segment?.candidateSet.candidates.find(({ id }) => id === candidateId);
    if (!candidate) throw new Error('Candidate does not belong to the selected segment');
    segment.selectedCandidateId = candidate.id;
    this.session.drafts.forEach((draft) => {
      const draftSegment = draft.segments.find(({ id }) => id === segmentId);
      if (draftSegment) draftSegment.selectedCandidateId = candidate.id;
    });
    this.session.state = 'selection_pending';
    this.record('candidate_selected', { segmentId, candidateId });
    return this.snapshot();
  }

  validate() {
    this.requireState('selection_pending', 'drafts_ready');
    const missing = this.session.segments.filter(({ selectedCandidateId }) => !selectedCandidateId).map(({ id }) => id);
    if (missing.length > 0) throw new Error(`Cannot validate; segments need selections: ${missing.join(', ')}`);
    this.session.state = 'validated';
    this.record('itinerary_validated');
    return this.snapshot();
  }

  finalize() {
    this.requireState('validated');
    this.session.state = 'finalized';
    this.record('itinerary_finalized');
    return this.snapshot();
  }

  snapshot() {
    return JSON.parse(JSON.stringify(this.session));
  }
}

function runMockPlanningFlow(input) {
  const workflow = PlanningWorkflow.start(input);
  workflow.confirmRequirements({ date: '2026-12-21', time: '18:00', location: 'New York City', activities: ['coffee', 'activity'] });
  workflow.generateStrategies();
  workflow.retrieveCandidates();
  workflow.generateDrafts();
  workflow.session.segments.forEach((segment) => workflow.selectCandidate(segment.id, segment.candidateSet.candidates[0].id));
  workflow.validate();
  workflow.finalize();
  return workflow.snapshot();
}

module.exports = { PlanningWorkflow, runMockPlanningFlow, states };
