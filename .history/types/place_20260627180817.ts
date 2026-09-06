export type LucenaPlaceSource = {
  provider: string;
  osmId?: string | null;
  tags?: Record<string, any>;
};

export type LucenaPlace = {
  id: string;
  name: string;
  category: string;
  type: string;
  barangay: string | null;
  lat: number;
  lng: number;
  aliases: string[];
  source?: LucenaPlaceSource;
  searchableText?: string;
};

export type LucenaPlacesMetadata = {
  enabled?: boolean;
  version: number;
  dataType?: string;
  source?: string;
  generatedAt?: string | null;
  updatedAt?: string | null;
  count?: number;
  hash?: string | null;
  endpoint?: string;
};

export type LucenaPlacesIndex = {
  version: number;
  dataType: string;
  source: string;
  sourceFiles?: string[];
  generatedAt: string;
  license?: Record<string, any>;
  summary?: Record<string, any>;
  metadata?: LucenaPlacesMetadata;
  places: LucenaPlace[];
};

export type LucenaPlaceSearchResult = LucenaPlace & {
  score: number;
};

export type PlacesLoadSource = "saved" | "embedded";

export type PlacesLoadResult = {
  source: PlacesLoadSource;
  placesIndex: LucenaPlacesIndex;
};

export type PlacesUpdateStatus =
  | "updated"
  | "already-up-to-date"
  | "disabled"
  | "manifest-unavailable"
  | "download-failed"
  | "invalid-download";

export type PlacesUpdateResult = {
  status: PlacesUpdateStatus;
  placesIndex: LucenaPlacesIndex;
  message: string;
};