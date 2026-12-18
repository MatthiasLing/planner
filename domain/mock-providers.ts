import {
  Candidate,
  createCandidate,
  createPlaceIdentity,
  createTransitLeg,
  PlaceIdentity,
  TransitLeg,
} from "./model";

const places: Omit<PlaceIdentity, "id">[] = [
  {
    name: "Daily Provisions",
    category: "coffee",
    area: "West Village",
    address: "29 Bedford Street",
    rating: 4.6,
    priceLevel: 2,
  },
  {
    name: "Cafe Grumpy",
    category: "coffee",
    area: "Chelsea",
    address: "224 West 20th Street",
    rating: 4.4,
    priceLevel: 2,
  },
  {
    name: "Maman",
    category: "coffee",
    area: "SoHo",
    address: "239 Centre Street",
    rating: 4.3,
    priceLevel: 2,
  },
  {
    name: "The High Line",
    category: "activity",
    area: "Chelsea",
    address: "Gansevoort Street",
    rating: 4.8,
    priceLevel: 0,
  },
  {
    name: "Washington Square Park",
    category: "activity",
    area: "Greenwich Village",
    address: "Washington Square",
    rating: 4.7,
    priceLevel: 0,
  },
  {
    name: "Whitney Museum",
    category: "activity",
    area: "Meatpacking District",
    address: "99 Gansevoort Street",
    rating: 4.6,
    priceLevel: 3,
  },
];

export interface PlacesProvider {
  search(input: { category?: string; area?: string }): Candidate[];
}
export interface RoutesProvider {
  calculate(input: { from: string; to: string }): TransitLeg;
}

export function createMockPlacesProvider(): PlacesProvider {
  return {
    search: ({ category, area } = {}) =>
      places
        .filter(
          (place) =>
            (!category || place.category === category) &&
            (!area || place.area === area),
        )
        .map((place) =>
          createCandidate({
            place: createPlaceIdentity(place),
            source: "mock-places",
          }),
        ),
  };
}

export function createMockRoutesProvider(): RoutesProvider {
  return {
    calculate: ({ from, to }) =>
      createTransitLeg({
        provider: "mock-routes",
        from,
        to,
        mode: "transit",
        durationMinutes: 18,
        walkingMinutes: 8,
        transfers: 0,
        feasible: true,
      }),
  };
}
