import type {
  RouteCalculationResult,
  RouteCoordinate,
} from "../../types/route";

export type GraphHopperRouteInput = {
  from: RouteCoordinate;
  to: RouteCoordinate;
};

export async function calculateGraphHopperRoute(
  input: GraphHopperRouteInput
): Promise<RouteCalculationResult> {
  console.log("[FareCheck GraphHopper] Routing requested:", input);

  return {
    status: "routing-unavailable",
    distanceKm: 0,
    source: "graphhopper",
    message:
      "Offline GraphHopper routing is not available yet. Native module setup comes next.",
  };
}