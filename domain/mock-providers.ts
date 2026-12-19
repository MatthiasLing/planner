import {
  Candidate,
  createCandidate,
  createPlaceIdentity,
  createTransitLeg,
  PlaceIdentity,
  TransitLeg,
} from "./model";
import sampleData from "../sample-places.json";

const priceLevels: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

const places = sampleData.places.map((place) => ({
  providerId: place.id,
  location: place.location,
  name: place.displayName.text,
  category: place.category,
  area: place.area,
  address: place.formattedAddress,
  rating: place.rating,
  priceLevel: priceLevels[place.priceLevel] ?? 0,
  sourceUrl: place.googleMapsUri,
}));

export interface PlacesProvider {
  search(input: { category?: string; area?: string }): Promise<Candidate[]>;
}
export interface RoutesProvider {
  calculate(input: { from: RoutePoint; to: RoutePoint }): TransitLeg;
}
export type RoutePoint = string | { latitude: number; longitude: number };

export function createMockPlacesProvider(): PlacesProvider {
  return {
    search: async ({ category, area } = {}) => {
      const categoryMatches = places.filter(
        (place) => !category || place.category === category,
      );
      const areaMatches = area
        ? categoryMatches.filter(
            (place) =>
              place.area.toLowerCase().includes(area.toLowerCase()) ||
              area.toLowerCase().includes(place.area.toLowerCase()),
          )
        : categoryMatches;

      return (areaMatches.length ? areaMatches : categoryMatches).map((place) =>
        createCandidate({
          place: createPlaceIdentity({
            providerId: place.providerId,
            location: place.location,
            name: place.name,
            category: place.category,
            area: place.area,
            address: place.address,
            rating: place.rating,
            priceLevel: place.priceLevel,
          }),
          source: "mock-places",
          sourceUrl: place.sourceUrl,
        }),
      );
    },
  };
}

export function createMockRoutesProvider(): RoutesProvider {
  return {
    calculate: ({ from, to }) =>
      createTransitLeg({
        provider: "mock-routes",
        from: String(from),
        to: String(to),
        mode: "transit",
        durationMinutes: 18,
        walkingMinutes: 8,
        transfers: 0,
        feasible: true,
      }),
  };
}
