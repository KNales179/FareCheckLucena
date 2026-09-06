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
};