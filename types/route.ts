export type RouteCoordinate = {
  lng: number;
  lat: number;
};

export type RouteGeometry = {
  type: "LineString";
  coordinates: [number, number][];
};

export type RouteDistanceSource = "graphhopper" | "manual-dev";

export type RouteCalculationStatus =
  | "idle"
  | "missing-points"
  | "routing-unavailable"
  | "calculating"
  | "ready"
  | "failed";

export type RouteCalculationResult = {
  status: RouteCalculationStatus;
  distanceKm: number;
  durationSeconds?: number;
  geometry?: RouteGeometry;
  source: RouteDistanceSource;
  message?: string;
  graphFolderName?: string;
};

export type RoutingGraphDataSource = "embedded" | "downloaded" | "graphhopper";

export type RoutingGraphPrepareStatus =
  | "ready"
  | "updated"
  | "up-to-date"
  | "failed";

export type RoutingGraphPrepareResult = {
  status: RoutingGraphPrepareStatus;
  message: string;
  source: RoutingGraphDataSource;
  activeFolderName?: string;
  folderName?: string;
  version?: number;
  graphHopperVersion?: string;
  profile?: string;
  savedAt?: number;
  sha256?: string | null;
  sizeBytes?: number;
};

export type RoutingGraphRemoteMetadata = {
  enabled: boolean;
  version: number;
  dataType: "graphhopper-cache";
  graphHopperVersion: string;
  profile: string;
  source: string;
  generatedAt: string | null;
  fileName: string;
  sizeBytes: number;
  sha256: string | null;
  endpoint: string;
};