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

export type LucenaPlacesIndex = {
  version: number;
  dataType: string;
  source: string;
  sourceFiles?: string[];
  generatedAt: string;
  license?: Record<string, any>;
  summary?: Record<string, any>;
  places: LucenaPlace[];
};

export type LucenaPlaceSearchResult = LucenaPlace & {
  score: number;
};