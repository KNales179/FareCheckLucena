export type RoutingGraphDataSource = "embedded" | "downloaded" | "graphhopper";

export type RoutingGraphPrepareStatus = "ready" | "updated" | "failed";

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
};

export type RouteCoordinate = {
  lng: number;
  lat: number;
};