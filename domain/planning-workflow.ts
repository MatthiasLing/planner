import {
  createCandidateSet,
  createDraftItinerary,
  createEvent,
  createPlanningSession,
  createSegment,
  createStrategy,
  createTripRequirements,
  PlanningSession,
  PlanningState,
} from "./model";
import {
  createMockPlacesProvider,
  createMockRoutesProvider,
  PlacesProvider,
  RoutesProvider,
} from "./mock-providers";

export const states: PlanningState[] = [
  "clarifying",
  "requirements_confirmed",
  "strategies_generated",
  "candidates_ready",
  "drafts_ready",
  "selection_pending",
  "validated",
  "finalized",
];

export class PlanningWorkflow {
  constructor(
    public session: PlanningSession,
    private places: PlacesProvider = createMockPlacesProvider(),
    private routes: RoutesProvider = createMockRoutesProvider(),
  ) {}

  static start(input: {
    projectId: number | null;
    prompt: string;
  }): PlanningWorkflow {
    return new PlanningWorkflow(createPlanningSession(input));
  }

  static resume(
    snapshot: PlanningSession,
    providers?: { places?: PlacesProvider; routes?: RoutesProvider },
  ): PlanningWorkflow {
    return new PlanningWorkflow(snapshot, providers?.places, providers?.routes);
  }

  private record(event: Parameters<typeof createEvent>[0]): void {
    this.session.events.push(createEvent(event));
  }

  private requireState(...allowed: PlanningState[]): void {
    if (!allowed.includes(this.session.state)) {
      throw new Error(
        `Cannot advance from ${this.session.state}; expected ${allowed.join(" or ")}`,
      );
    }
  }

  recordIntent(
    requirements: NonNullable<PlanningSession["requirements"]>,
  ): PlanningSession {
    this.requireState("clarifying");
    this.record({ type: "intent_extracted", requirements });
    return this.snapshot();
  }

  confirmRequirements(
    input: Partial<NonNullable<PlanningSession["requirements"]>> = {},
  ): PlanningSession {
    this.requireState("clarifying");
    this.session.requirements = createTripRequirements(input);
    this.session.state = "requirements_confirmed";
    this.record({
      type: "requirements_confirmed",
      requirements: this.session.requirements,
    });
    return this.snapshot();
  }

  generateStrategies(): PlanningSession {
    this.requireState("requirements_confirmed");
    this.session.strategies = [
      createStrategy({
        name: "Most convenient",
        objective: "Minimize transit and walking",
        tradeoffs: ["Fewer neighborhoods"],
      }),
      createStrategy({
        name: "Best match",
        objective: "Maximize activity fit",
        tradeoffs: ["Slightly longer transit"],
      }),
      createStrategy({
        name: "Wildcard",
        objective: "Discover something unexpected",
        tradeoffs: ["Less predictable fit"],
      }),
    ];
    this.session.state = "strategies_generated";
    this.record({
      type: "strategies_generated",
      strategyIds: this.session.strategies.map(({ id }) => id),
    });
    return this.snapshot();
  }

  retrieveCandidates(): PlanningSession {
    this.requireState("strategies_generated");
    const categories = this.session.requirements?.activities.length
      ? this.session.requirements.activities
      : ["coffee", "activity"];

    this.session.segments = categories.map((category, order) =>
      createSegment({
        order,
        category,
        candidateSet: createCandidateSet({
          category,
          targetCount: 2,
          candidates: this.places.search({ category }).slice(0, 2),
        }),
      }),
    );

    this.session.segments.forEach((segment) => {
      const first = segment.candidateSet.candidates[0];
      if (first) {
        segment.transitLeg = this.routes.calculate({
          from: "Union Square",
          to: first.place.address,
        });
      }
    });

    this.session.state = "candidates_ready";
    this.record({
      type: "candidates_retrieved",
      segmentIds: this.session.segments.map(({ id }) => id),
    });
    return this.snapshot();
  }

  generateDrafts(): PlanningSession {
    this.requireState("candidates_ready");
    this.session.drafts = this.session.strategies.map((strategy) =>
      createDraftItinerary({
        strategyId: strategy.id,
        label: strategy.name,
        confidence: 0.8,
        segments: this.session.segments.map((segment) => ({ ...segment })),
      }),
    );
    this.session.state = "drafts_ready";
    this.record({
      type: "drafts_generated",
      draftIds: this.session.drafts.map(({ id }) => id),
    });
    return this.snapshot();
  }

  selectCandidate(segmentId: string, candidateId: string): PlanningSession {
    this.requireState("drafts_ready", "selection_pending");
    const segment = this.session.segments.find(({ id }) => id === segmentId);
    const candidate = segment?.candidateSet.candidates.find(
      ({ id }) => id === candidateId,
    );

    if (!segment || !candidate) {
      throw new Error("Candidate does not belong to the selected segment");
    }

    segment.selectedCandidateId = candidate.id;
    this.session.drafts.forEach((draft) => {
      const draftSegment = draft.segments.find(({ id }) => id === segmentId);
      if (draftSegment) {
        draftSegment.selectedCandidateId = candidate.id;
      }
    });
    this.session.state = "selection_pending";
    this.record({ type: "candidate_selected", segmentId, candidateId });
    return this.snapshot();
  }

  validate(): PlanningSession {
    this.requireState("selection_pending", "drafts_ready");
    const missing = this.session.segments
      .filter(({ selectedCandidateId }) => !selectedCandidateId)
      .map(({ id }) => id);

    if (missing.length) {
      throw new Error(
        `Cannot validate; segments need selections: ${missing.join(", ")}`,
      );
    }

    this.session.state = "validated";
    this.record({ type: "itinerary_validated" });
    return this.snapshot();
  }

  finalize(): PlanningSession {
    this.requireState("validated");
    this.session.state = "finalized";
    this.record({ type: "itinerary_finalized" });
    return this.snapshot();
  }

  snapshot(): PlanningSession {
    return structuredClone(this.session);
  }
}

export function runMockPlanningFlow(input: {
  projectId: number | null;
  prompt: string;
}): PlanningSession {
  const workflow = PlanningWorkflow.start(input);
  workflow.confirmRequirements({
    date: "2026-12-21",
    time: "18:00",
    location: "New York City",
    activities: ["coffee", "activity"],
  });
  workflow.generateStrategies();
  workflow.retrieveCandidates();
  workflow.generateDrafts();
  workflow.session.segments.forEach((segment) =>
    workflow.selectCandidate(segment.id, segment.candidateSet.candidates[0].id),
  );
  workflow.validate();
  workflow.finalize();
  return workflow.snapshot();
}
