import { API_BASE_URL } from "../../constants/api";
import type {
  RouteCalculationResult,
  RouteCoordinate,
  RoutingGraphPrepareResult,
  RoutingGraphRemoteMetadata,
} from "../../types/route";
import {
  calculateNativeGraphHopperRoute,
  checkAndUpdateNativeGraphHopperRoutingData,
  prepareNativeGraphHopperRoutingData,
} from "./nativeGraphHopper";

const FETCH_TIMEOUT_MS = 15000;

export type GraphHopperRouteInput = {
  from: RouteCoordinate;
  to: RouteCoordinate;
};

function buildEndpointUrl(endpoint: string | undefined) {
  if (!endpoint) return `${API_BASE_URL}/api/v1/routing/graphhopper/latest`;

  if (endpoint.startsWith("http://") || endpoint.startsWith("https://")) {
    return endpoint;
  }

  return `${API_BASE_URL}${endpoint}`;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS) {
  return Promise.race([
    fetch(url),
    new Promise<Response>((_, reject) => {
      setTimeout(() => {
        reject(new Error("Request timeout"));
      }, timeoutMs);
    }),
  ]);
}

export async function prepareGraphHopperRoutingData(): Promise<RoutingGraphPrepareResult> {
  const result = await prepareNativeGraphHopperRoutingData();

  console.log("[FareCheck GraphHopper] Routing data prepare result:", result);

  return result;
}

export async function checkAndUpdateGraphHopperRoutingData(): Promise<RoutingGraphPrepareResult> {
  const localResult = await prepareGraphHopperRoutingData();

  try {
    const manifestResponse = await fetchJsonWithTimeout(
      `${API_BASE_URL}/api/v1/manifest`
    );

    if (!manifestResponse.ok) {
      return localResult;
    }

    const manifestJson = await manifestResponse.json();

    const routingGraph = manifestJson?.data?.routingGraph as
      | RoutingGraphRemoteMetadata
      | undefined;

    if (!routingGraph || routingGraph.enabled === false) {
      return localResult;
    }

    if (
      routingGraph.graphHopperVersion !== "5.3" ||
      routingGraph.profile !== "car"
    ) {
      return {
        ...localResult,
        status: "failed",
        message:
          "Remote routing graph is incompatible with this app version. Using local routing data.",
      };
    }

    const downloadUrl = buildEndpointUrl(routingGraph.endpoint);

    const updateResult = await checkAndUpdateNativeGraphHopperRoutingData({
      downloadUrl,
      version: Number(routingGraph.version || 1),
      sha256: routingGraph.sha256 || "",
      sizeBytes: Number(routingGraph.sizeBytes || 0),
      graphHopperVersion: routingGraph.graphHopperVersion,
      profile: routingGraph.profile,
    });

    console.log("[FareCheck GraphHopper] Routing data update result:", {
      remote: routingGraph,
      updateResult,
    });

    return updateResult;
  } catch (error: any) {
    console.log("[FareCheck GraphHopper] Update check failed:", {
      message: error?.message,
      error,
    });

    return localResult;
  }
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