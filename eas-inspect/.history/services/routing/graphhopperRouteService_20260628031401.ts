import type {
  RouteCalculationResult,
  RouteCoordinate,
  RoutingGraphPrepareResult,
} from "../../types/route";
import {
  calculateNativeGraphHopperRoute,
  prepareNativeGraphHopperRoutingData,
} from "./nativeGraphHopper";

export type GraphHopperRouteInput = {
  from: RouteCoordinate;
  to: RouteCoordinate;
};

export async function prepareGraphHopperRoutingData(): Promise<RoutingGraphPrepareResult> {
  const result = await prepareNativeGraphHopperRoutingData();

  console.log("[FareCheck GraphHopper] Routing data prepare result:", result);

  return result;
}

export async function calculateGraphHopperRoute({
  from,
  to,
}: GraphHopperRouteInput): Promise<RouteCalculationResult> {
  console.log("[FareCheck GraphHopper] Routing requested:", {
    from,
    to,
  });

  return calculateNativeGraphHopperRoute(from, to);
}