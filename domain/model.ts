import { randomUUID } from "node:crypto";

export interface TripRequirements {
  geographyMode: "location_based" | "flexible";
  date: string | null;
  time: string | null;
  location: string | null;
  locations: string[];
  anchors: string[];
  activities: string[];
  budget: unknown;
  foodPreferences: string[];
  accessibility: string[];
  transitPreferences: string[];
  hardConstraints: string[];
  softPreferences: string[];
  unknowns: string[];
}

export interface Strategy {
  id: string;
  name: string;
  objective: string;
  tradeoffs: string[];
}
export interface PlaceIdentity {
  id: string;
  providerId?: string;
  location?: { latitude: number; longitude: number };
  name: string;
  category: string;
  area: string;
  address: string;
  rating: number;
  priceLevel: number;
}
export interface Candidate {
  id: string;
  place: PlaceIdentity;
  source: string;
  sourceUrl?: string;
}
export interface CandidateSet {
  id: string;
  category: string;
  targetCount: number;
  candidates: Candidate[];
}
export interface TransitLeg {
  id: string;
  provider: string;
  from: string;
  to: string;
  mode: string;
  durationMinutes: number | null;
  walkingMinutes: number;
  transfers: number | null;
  feasible: boolean;
  routeStationIds?: string[];
}
export interface Segment {
  id: string;
  order: number;
  category: string;
  candidateSet: CandidateSet;
  selectedCandidateId: string | null;
  transitLeg: TransitLeg | null;
}
export interface DraftItinerary {
  id: string;
  strategyId: string;
  label: string;
  confidence: number;
  segments: Segment[];
}
export interface Preference {
  id: string;
  key: string;
  value: unknown;
  source: string;
}

export interface BaseEvent {
  id: string;
  createdAt: string;
}
export type PlanningEvent =
  | (BaseEvent & { type: "intent_extracted"; requirements: TripRequirements })
  | (BaseEvent & {
      type: "requirements_confirmed";
      requirements: TripRequirements;
    })
  | (BaseEvent & { type: "strategies_generated"; strategyIds: string[] })
  | (BaseEvent & { type: "candidates_retrieved"; segmentIds: string[] })
  | (BaseEvent & { type: "drafts_generated"; draftIds: string[] })
  | (BaseEvent & {
      type: "candidate_selected";
      segmentId: string;
      candidateId: string;
    })
  | (BaseEvent & { type: "itinerary_validated" })
  | (BaseEvent & { type: "itinerary_finalized" });

export interface PlanningSession {
  id: string;
  projectId: number | null;
  prompt: string;
  state: PlanningState;
  requirements: TripRequirements | null;
  strategies: Strategy[];
  segments: Segment[];
  drafts: DraftItinerary[];
  events: PlanningEvent[];
}

export type PlanningState =
  | "clarifying"
  | "requirements_confirmed"
  | "strategies_generated"
  | "candidates_ready"
  | "drafts_ready"
  | "selection_pending"
  | "validated"
  | "finalized";

export function createTripRequirements(
  input: Partial<TripRequirements> = {},
): TripRequirements {
  const requirements = {
    geographyMode: "flexible" as const,
    date: null,
    time: null,
    location: null,
    locations: [],
    anchors: [],
    activities: [],
    budget: null,
    foodPreferences: [],
    accessibility: [],
    transitPreferences: [],
    hardConstraints: [],
    softPreferences: [],
    unknowns: [],
    ...input,
  };
  return {
    ...requirements,
    geographyMode:
      input.geographyMode ??
      (requirements.location ||
      requirements.locations.length ||
      requirements.anchors.length
        ? "location_based"
        : "flexible"),
  };
}

export function createPlanningSession({
  projectId,
  prompt,
}: {
  projectId: number | null;
  prompt: string;
}): PlanningSession {
  return {
    id: randomUUID(),
    projectId,
    prompt,
    state: "clarifying",
    requirements: null,
    strategies: [],
    segments: [],
    drafts: [],
    events: [],
  };
}

export function createStrategy(input: Omit<Strategy, "id">): Strategy {
  return { id: randomUUID(), ...input };
}
export function createPlaceIdentity(
  input: Omit<PlaceIdentity, "id">,
): PlaceIdentity {
  return { id: randomUUID(), ...input };
}
export function createCandidate(input: Omit<Candidate, "id">): Candidate {
  return { id: randomUUID(), ...input };
}
export function createCandidateSet(
  input: Omit<CandidateSet, "id">,
): CandidateSet {
  return { id: randomUUID(), ...input };
}
export function createTransitLeg(input: Omit<TransitLeg, "id">): TransitLeg {
  return { id: randomUUID(), ...input };
}
export function createSegment(
  input: Omit<Segment, "id" | "selectedCandidateId" | "transitLeg"> &
    Partial<Pick<Segment, "selectedCandidateId" | "transitLeg">>,
): Segment {
  return {
    id: randomUUID(),
    selectedCandidateId: null,
    transitLeg: null,
    ...input,
  };
}
export function createDraftItinerary(
  input: Omit<DraftItinerary, "id">,
): DraftItinerary {
  return { id: randomUUID(), ...input };
}
export function createPreference(input: Omit<Preference, "id">): Preference {
  return { id: randomUUID(), ...input };
}

export type PlanningEventInput =
  | { type: "intent_extracted"; requirements: TripRequirements }
  | { type: "requirements_confirmed"; requirements: TripRequirements }
  | { type: "strategies_generated"; strategyIds: string[] }
  | { type: "candidates_retrieved"; segmentIds: string[] }
  | { type: "drafts_generated"; draftIds: string[] }
  | { type: "candidate_selected"; segmentId: string; candidateId: string }
  | { type: "itinerary_validated" }
  | { type: "itinerary_finalized" };
export function createEvent(input: PlanningEventInput): PlanningEvent {
  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    ...input,
  } as PlanningEvent;
}
