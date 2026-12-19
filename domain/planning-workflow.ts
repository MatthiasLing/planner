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
    this.record({
      type: "intent_extracted",
      requirements: createTripRequirements(requirements),
    });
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

  async retrieveCandidates(): Promise<PlanningSession> {
    this.requireState("strategies_generated");
    const requirements = this.session.requirements ?? createTripRequirements();
    const categories = requirements.activities.length
      ? requirements.activities
      : ["coffee", "activity"];
    const anchorCategory =
      requirements.geographyMode === "flexible"
        ? selectGeographicAnchor(categories)
        : null;

    this.session.segments = categories.map((category, order) =>
      createSegment({
        order,
        category,
        candidateSet: createCandidateSet({
          category,
          targetCount: 5,
          candidates: [],
        }),
      }),
    );
    const retrievalOrder = [...this.session.segments].sort((left, right) => {
      if (left.category === anchorCategory) return -1;
      if (right.category === anchorCategory) return 1;
      return left.order - right.order;
    });
    for (const segment of retrievalOrder) {
      const areas =
        requirements.geographyMode === "location_based"
          ? requirements.locations.length
            ? requirements.locations
            : [requirements.location ?? ""]
          : segment.category === anchorCategory
            ? [""]
            : [findAnchorArea(retrievalOrder, anchorCategory)];
      const candidates = [];
      for (const area of areas.filter(Boolean)) {
        candidates.push(
          ...(await this.places.search({
            category: segment.category,
            area,
          })),
        );
      }
      if (!candidates.length) {
        candidates.push(
          ...(await this.places.search({ category: segment.category })),
        );
      }
      segment.candidateSet.candidates = takeGeographicallyDiverseCandidates(
        deduplicateCandidates(candidates),
        segment.candidateSet.targetCount,
      );
    }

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
    this.session.segments.forEach((current, index, segments) => {
      const selected = current.candidateSet.candidates.find(
        ({ id }) => id === current.selectedCandidateId,
      );
      const previous = segments[index - 1];
      const origin = previous?.candidateSet.candidates.find(
        ({ id }) => id === previous.selectedCandidateId,
      );
      current.transitLeg =
        origin && selected
          ? this.routes.calculate({
              from: origin.place.location ?? origin.place.address,
              to: selected.place.location ?? selected.place.address,
            })
          : null;
    });
    this.session.drafts.forEach((draft) => {
      draft.segments.forEach((draftSegment) => {
        const current = this.session.segments.find(
          ({ id }) => id === draftSegment.id,
        );
        if (current) {
          draftSegment.selectedCandidateId = current.selectedCandidateId;
          draftSegment.transitLeg = current.transitLeg;
        }
      });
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

    const infeasible = this.session.segments.filter(
      ({ transitLeg }) => transitLeg && !transitLeg.feasible,
    );
    if (infeasible.length) {
      throw new Error(
        "Cannot validate; selected venues are not connected by transit",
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

const anchorKeywords = [
  "trampoline",
  "museum",
  "concert",
  "theater",
  "bowling",
  "show",
  "event",
];

function selectGeographicAnchor(categories: string[]): string | null {
  return categories.reduce((best, category) => {
    if (!best) return category;
    const score = anchorKeywords.some((keyword) =>
      category.toLowerCase().includes(keyword),
    );
    return score ? category : best;
  }, "");
}

function findAnchorArea(
  segments: PlanningSession["segments"],
  anchorCategory: string | null,
): string {
  return (
    segments.find(({ category }) => category === anchorCategory)?.candidateSet
      .candidates[0]?.place.area ?? ""
  );
}

function deduplicateCandidates<
  T extends { place: { providerId?: string; name: string; address: string } },
>(candidates: T[]): T[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key =
      candidate.place.providerId ??
      `${candidate.place.name.toLowerCase()}|${candidate.place.address.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function takeGeographicallyDiverseCandidates<
  T extends { place: { area: string } },
>(candidates: T[], targetCount: number): T[] {
  const byArea = new Map<string, T[]>();
  candidates.forEach((candidate) => {
    const areaCandidates = byArea.get(candidate.place.area) ?? [];
    areaCandidates.push(candidate);
    byArea.set(candidate.place.area, areaCandidates);
  });

  const result: T[] = [];
  while (result.length < targetCount) {
    let added = false;
    for (const areaCandidates of byArea.values()) {
      const candidate = areaCandidates.shift();
      if (!candidate) continue;
      result.push(candidate);
      added = true;
      if (result.length === targetCount) break;
    }
    if (!added) break;
  }
  return result;
}

export async function runMockPlanningFlow(input: {
  projectId: number | null;
  prompt: string;
}): Promise<PlanningSession> {
  const workflow = PlanningWorkflow.start(input);
  workflow.confirmRequirements({
    date: "2026-12-21",
    time: "18:00",
    location: "New York City",
    activities: ["coffee", "activity"],
  });
  workflow.generateStrategies();
  await workflow.retrieveCandidates();
  workflow.generateDrafts();
  workflow.session.segments.forEach((segment) =>
    workflow.selectCandidate(segment.id, segment.candidateSet.candidates[0].id),
  );
  workflow.validate();
  workflow.finalize();
  return workflow.snapshot();
}
