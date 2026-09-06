import { NativeModules, Platform } from "react-native";
import type {
  RouteCalculationResult,
  RouteCoordinate,
  RoutingGraphPrepareResult,
} from "../../types/route";

type NativeGraphHopperRoutingModule = {
  prepareRoutingData: () => Promise<RoutingGraphPrepareResult>;
  calculateRoute: (
    fromLat: number,
    fromLng: number,
    toLat: number,
    toLng: number
  ) => Promise<RouteCalculationResult>;
};

const NativeGraphHopperRouting =
  NativeModules.GraphHopperRouting as
    | NativeGraphHopperRoutingModule
    | undefined;

export async function prepareNativeGraphHopperRoutingData(): Promise<RoutingGraphPrepareResult> {
  if (Platform.OS !== "android") {
    return {
      status: "failed",
      source: "graphhopper",
      message: "Offline GraphHopper routing is Android-only for this app.",
    };
  }

  if (!NativeGraphHopperRouting?.prepareRoutingData) {
    return {
      status: "failed",
      source: "graphhopper",
      message:
        "Native GraphHopper module is not linked yet. Rebuild the dev client.",
    };
  }

  return NativeGraphHopperRouting.prepareRoutingData();
}

export async function calculateNativeGraphHopperRoute(
  from: RouteCoordinate,
  to: RouteCoordinate
): Promise<RouteCalculationResult> {
  if (Platform.OS !== "android") {
    return {
      status: "routing-unavailable",
      distanceKm: 0,
      source: "graphhopper",
      message: "Offline GraphHopper routing is Android-only for this app.",
    };
  }

  if (!NativeGraphHopperRouting?.calculateRoute) {
    return {
      status: "routing-unavailable",
      distanceKm: 0,
      source: "graphhopper",
      message:
        "Native GraphHopper module is not linked yet. Rebuild the dev client.",
    };
  }

  return NativeGraphHopperRouting.calculateRoute(
    from.lat,
    from.lng,
    to.lat,
    to.lng
  );
}