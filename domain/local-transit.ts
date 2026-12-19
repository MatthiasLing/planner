import transitData from "../data/transit-network.json";
import { RoutePoint, RoutesProvider } from "./mock-providers";
import { createTransitLeg, TransitLeg } from "./model";

export interface TransitStation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  lines: string[];
}

export interface TransitNetwork {
  source?: string;
  feedVersion?: string | null;
  feedStartDate?: string | null;
  feedEndDate?: string | null;
  generatedAt?: string;
  stations: TransitStation[];
  connections: [string, string][];
}

const defaultNetwork: TransitNetwork = {
  source: transitData.source,
  feedVersion: transitData.feedVersion,
  feedStartDate: transitData.feedStartDate,
  feedEndDate: transitData.feedEndDate,
  generatedAt: transitData.generatedAt,
  stations: transitData.stations,
  connections: transitData.connections.map(
    ([from, to]) => [from, to] as [string, string],
  ),
};

interface TransitGraphCache {
  graph: Map<string, string[]>;
  paths: Map<string, string[] | null>;
}

const graphCache = new WeakMap<TransitNetwork, TransitGraphCache>();

function getTransitGraph(network: TransitNetwork): TransitGraphCache {
  const cached = graphCache.get(network);
  if (cached) return cached;

  const graph = new Map<string, string[]>();
  network.stations.forEach(({ id }) => graph.set(id, []));
  network.connections.forEach(([from, to]) => {
    graph.get(from)?.push(to);
    graph.get(to)?.push(from);
  });

  const result = { graph, paths: new Map<string, string[] | null>() };
  graphCache.set(network, result);
  return result;
}

function distanceMeters(
  left: { latitude: number; longitude: number },
  right: { latitude: number; longitude: number },
): number {
  const radians = Math.PI / 180;
  const latitude = (right.latitude - left.latitude) * radians;
  const longitude = (right.longitude - left.longitude) * radians;
  const meanLatitude = ((left.latitude + right.latitude) / 2) * radians;
  const north = latitude * 6_371_000;
  const east = longitude * 6_371_000 * Math.cos(meanLatitude);
  return Math.sqrt(north ** 2 + east ** 2);
}

export function findNearestStation(
  point: { latitude: number; longitude: number },
  network: TransitNetwork = defaultNetwork,
  maxWalkingMeters = 1_000,
): { station: TransitStation; walkingMeters: number } | null {
  const nearest = network.stations
    .map((station) => ({
      station,
      walkingMeters: distanceMeters(point, station),
    }))
    .sort((left, right) => left.walkingMeters - right.walkingMeters)[0];
  return nearest && nearest.walkingMeters <= maxWalkingMeters ? nearest : null;
}

export function findStationPath(
  fromStationId: string,
  toStationId: string,
  network: TransitNetwork = defaultNetwork,
): string[] | null {
  const cache = getTransitGraph(network);
  const cacheKey = `${fromStationId}\u0000${toStationId}`;
  if (cache.paths.has(cacheKey)) {
    const path = cache.paths.get(cacheKey);
    return path ? [...path] : null;
  }

  const queue = [fromStationId];
  const previous = new Map<string, string | null>([[fromStationId, null]]);
  while (queue.length) {
    const current = queue.shift();
    if (!current) continue;
    if (current === toStationId) {
      const path: string[] = [];
      let station: string | null = current;
      while (station) {
        path.unshift(station);
        station = previous.get(station) ?? null;
      }
      cache.paths.set(cacheKey, path);
      return [...path];
    }
    cache.graph.get(current)?.forEach((neighbor) => {
      if (!previous.has(neighbor)) {
        previous.set(neighbor, current);
        queue.push(neighbor);
      }
    });
  }
  cache.paths.set(cacheKey, null);
  return null;
}

function coordinateFor(
  point: RoutePoint,
): { latitude: number; longitude: number } | null {
  return typeof point === "string" ? null : point;
}

export function createLocalTransitProvider(
  network: TransitNetwork = defaultNetwork,
): RoutesProvider {
  return {
    calculate: ({ from, to }): TransitLeg => {
      const fromCoordinate = coordinateFor(from);
      const toCoordinate = coordinateFor(to);
      const origin = fromCoordinate
        ? findNearestStation(fromCoordinate, network)
        : null;
      const destination = toCoordinate
        ? findNearestStation(toCoordinate, network)
        : null;
      const routeStationIds =
        origin && destination
          ? findStationPath(origin.station.id, destination.station.id, network)
          : null;

      return createTransitLeg({
        provider: "local-transit",
        from: origin?.station.name ?? String(from),
        to: destination?.station.name ?? String(to),
        mode: "subway",
        durationMinutes: null,
        walkingMinutes: Math.round(
          ((origin?.walkingMeters ?? 0) + (destination?.walkingMeters ?? 0)) /
            80,
        ),
        transfers: null,
        feasible: Boolean(routeStationIds),
        routeStationIds: routeStationIds ?? undefined,
      });
    },
  };
}
