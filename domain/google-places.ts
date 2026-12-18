import { Candidate, createCandidate, createPlaceIdentity } from "./model";
import { PlacesProvider } from "./mock-providers";

type GooglePlace = {
  id: string;
  location?: { latitude: number; longitude: number };
  displayName?: { text?: string };
  primaryType?: string;
  formattedAddress?: string;
  rating?: number;
  priceLevel?: string;
  googleMapsUri?: string;
};

const priceLevels: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

export function createGooglePlacesProvider({
  apiKey,
  fetcher = fetch,
}: {
  apiKey: string;
  fetcher?: typeof fetch;
}): PlacesProvider {
  return {
    async search({ category, area } = {}): Promise<Candidate[]> {
      const query = [category, area, "New York City"].filter(Boolean).join(" ");
      const response = await fetcher(
        "https://places.googleapis.com/v1/places:searchText",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-FieldMask":
              "places.id,places.location,places.displayName,places.primaryType,places.formattedAddress,places.rating,places.priceLevel,places.googleMapsUri",
          },
          body: JSON.stringify({ textQuery: query, pageSize: 20 }),
        },
      );
      if (!response.ok)
        throw new Error(`Google Places request failed (${response.status})`);
      const data = (await response.json()) as { places?: GooglePlace[] };
      return (data.places ?? []).flatMap((place) => {
        const name = place.displayName?.text;
        const address = place.formattedAddress;
        if (!name || !address) return [];
        return createCandidate({
          place: createPlaceIdentity({
            providerId: place.id,
            location: place.location,
            name,
            category: place.primaryType ?? category ?? "place",
            area: area ?? "New York City",
            address,
            rating: place.rating ?? 0,
            priceLevel: priceLevels[place.priceLevel ?? ""] ?? 0,
          }),
          source: "google-places",
          sourceUrl: place.googleMapsUri,
        });
      });
    },
  };
}
