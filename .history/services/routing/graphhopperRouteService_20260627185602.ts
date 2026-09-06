import type {
  RouteCalculationResult,
  RouteCoordinate,
} from "../../types/route";
import { calculateNativeGraphHopperRoute } from "./nativeGraphHopper";

export type GraphHopperRouteInput = {
  from: RouteCoordinate;
  to: RouteCoordinate;
};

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