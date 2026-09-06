//services/places/placeSearchService.ts
import type {
  LucenaPlace,
  LucenaPlaceSearchResult,
  LucenaPlacesIndex,
} from "../../types/place";

const embeddedPlacesIndex =
  require("../../assets/data/embedded-lucena-places.json") as LucenaPlacesIndex;

function normalizeText(value: string) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value: string) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\w\S*/g, (text) => {
      return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
    });
}

function getCategoryBoost(place: LucenaPlace) {
  switch (place.category) {
    case "barangay":
      return 40;
    case "transport":
      return 35;
    case "government":
      return 30;
    case "health":
      return 28;
    case "education":
      return 25;
    case "shopping":
    case "market":
      return 22;
    case "landmark":
      return 20;
    case "worship":
      return 15;
    default:
      return 5;
  }
}

function scorePlace(place: LucenaPlace, rawQuery: string) {
  const query = normalizeText(rawQuery);

  if (!query) return 0;

  const name = normalizeText(place.name);
  const category = normalizeText(place.category);
  const type = normalizeText(place.type);
  const barangay = normalizeText(place.barangay || "");
  const aliases = Array.isArray(place.aliases) ? place.aliases : [];
  const searchableText = normalizeText(
    place.searchableText ||
      [
        place.name,
        place.category,
        place.type,
        place.barangay,
        ...aliases,
      ].join(" ")
  );

  const terms = query.split(" ").filter(Boolean);

  let score = 0;

  if (name === query) score += 1000;
  if (name.startsWith(query)) score += 800;
  if (name.includes(query)) score += 500;

  for (const alias of aliases) {
    const normalizedAlias = normalizeText(alias);

    if (normalizedAlias === query) score += 700;
    if (normalizedAlias.startsWith(query)) score += 450;
    if (normalizedAlias.includes(query)) score += 250;
  }

  if (barangay === query) score += 250;
  if (barangay.includes(query)) score += 130;

  if (category.includes(query)) score += 80;
  if (type.includes(query)) score += 80;

  if (terms.length > 1 && terms.every((term) => searchableText.includes(term))) {
    score += 180;
  }

  if (terms.length === 1 && searchableText.includes(query)) {
    score += 60;
  }

  if (score > 0) {
    score += getCategoryBoost(place);
  }

  return score;
}

export function getLucenaPlacesIndex() {
  return embeddedPlacesIndex;
}

export function getAllLucenaPlaces() {
  return embeddedPlacesIndex.places || [];
}

export function searchLucenaPlaces(
  query: string,
  limit = 20
): LucenaPlaceSearchResult[] {
  const normalizedQuery = normalizeText(query);

  if (normalizedQuery.length < 1) {
    return [];
  }

  return getAllLucenaPlaces()
    .map((place) => {
      return {
        ...place,
        score: scorePlace(place, normalizedQuery),
      };
    })
    .filter((place) => place.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}

export function getLucenaPlaceById(id: string) {
  return getAllLucenaPlaces().find((place) => place.id === id) || null;
}

export function formatLucenaPlaceSubtitle(place: LucenaPlace) {
  const category = titleCase(place.category || place.type || "Place");

  if (place.barangay) {
    return `${category} • ${place.barangay}`;
  }

  return category;
}