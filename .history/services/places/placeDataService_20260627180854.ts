import AsyncStorage from "@react-native-async-storage/async-storage";

import { API_BASE_URL } from "../../constants/api";
import type {
  LucenaPlace,
  LucenaPlacesIndex,
  LucenaPlacesMetadata,
  PlacesLoadResult,
  PlacesUpdateResult,
} from "../../types/place";

const embeddedPlacesIndex =
  require("../../assets/data/embedded-lucena-places.json") as LucenaPlacesIndex;

const PLACES_STORAGE_KEY = "farecheck.lucene.places.index.v1";
const FETCH_TIMEOUT_MS = 15000;

let activePlacesIndex: LucenaPlacesIndex =
  normalizePlacesIndex(embeddedPlacesIndex);

function normalizePlacesIndex(index: LucenaPlacesIndex): LucenaPlacesIndex {
  const places = Array.isArray(index?.places) ? index.places : [];

  return {
    ...index,
    version: Number(index?.version || index?.metadata?.version || 1),
    dataType: index?.dataType || "lucena_places_search_index",
    source: index?.source || "OpenStreetMap + cleaned Lucena places",
    generatedAt: index?.generatedAt || index?.metadata?.generatedAt || "",
    metadata: {
      enabled: true,
      version: Number(index?.metadata?.version || index?.version || 1),
      dataType:
        index?.metadata?.dataType ||
        index?.dataType ||
        "lucena_places_search_index",
      source:
        index?.metadata?.source ||
        index?.source ||
        "OpenStreetMap + cleaned Lucena places",
      generatedAt: index?.metadata?.generatedAt || index?.generatedAt || null,
      updatedAt: index?.metadata?.updatedAt || null,
      count: Number(index?.metadata?.count || places.length),
      hash: index?.metadata?.hash || null,
      endpoint: index?.metadata?.endpoint || "/api/v1/places/latest",
    },
    places,
  };
}

function isValidPlace(place: LucenaPlace) {
  return (
    !!place &&
    typeof place.id === "string" &&
    place.id.trim().length > 0 &&
    typeof place.name === "string" &&
    place.name.trim().length > 0 &&
    Number.isFinite(Number(place.lat)) &&
    Number.isFinite(Number(place.lng))
  );
}

export function validatePlacesIndex(value: any): value is LucenaPlacesIndex {
  if (!value || typeof value !== "object") return false;
  if (!Array.isArray(value.places)) return false;
  if (value.places.length < 1) return false;

  const validPlaceCount = value.places.filter(isValidPlace).length;

  return validPlaceCount > 0;
}

function getPlacesIdentity(index: LucenaPlacesIndex) {
  const normalized = normalizePlacesIndex(index);

  return {
    version: Number(normalized.metadata?.version || normalized.version || 1),
    hash: normalized.metadata?.hash || null,
    generatedAt:
      normalized.metadata?.generatedAt || normalized.generatedAt || null,
    count: Number(normalized.metadata?.count || normalized.places.length || 0),
  };
}

function isDifferentFromManifest(
  currentIndex: LucenaPlacesIndex,
  manifestMetadata: LucenaPlacesMetadata
) {
  const current = getPlacesIdentity(currentIndex);
  const remoteVersion = Number(manifestMetadata.version || 1);
  const remoteHash = manifestMetadata.hash || null;
  const remoteCount = Number(manifestMetadata.count || 0);
  const remoteGeneratedAt = manifestMetadata.generatedAt || null;

  if (remoteHash && current.hash) {
    return remoteHash !== current.hash;
  }

  if (remoteVersion !== current.version) {
    return true;
  }

  if (remoteCount && remoteCount !== current.count) {
    return true;
  }

  if (remoteGeneratedAt && current.generatedAt) {
    return remoteGeneratedAt !== current.generatedAt;
  }

  return false;
}

function buildEndpointUrl(endpoint: string | undefined) {
  const fallbackEndpoint = "/api/v1/places/latest";
  const finalEndpoint = endpoint || fallbackEndpoint;

  if (finalEndpoint.startsWith("http://") || finalEndpoint.startsWith("https://")) {
    return finalEndpoint;
  }

  return `${API_BASE_URL}${finalEndpoint}`;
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

export function getActiveLucenaPlacesIndex() {
  return activePlacesIndex;
}

export function getEmbeddedLucenaPlacesIndex() {
  return normalizePlacesIndex(embeddedPlacesIndex);
}

export async function loadPlacesFast(): Promise<PlacesLoadResult> {
  try {
    const rawSavedPlaces = await AsyncStorage.getItem(PLACES_STORAGE_KEY);

    if (rawSavedPlaces) {
      const parsed = JSON.parse(rawSavedPlaces);

      if (validatePlacesIndex(parsed)) {
        const normalized = normalizePlacesIndex(parsed);

        activePlacesIndex = normalized;

        console.log("[FareCheck Places] Loaded saved places:", {
          version: normalized.metadata?.version,
          count: normalized.places.length,
          hash: normalized.metadata?.hash,
        });

        return {
          source: "saved",
          placesIndex: normalized,
        };
      }

      console.log("[FareCheck Places] Saved places invalid. Removing cache.");
      await AsyncStorage.removeItem(PLACES_STORAGE_KEY);
    }
  } catch (error: any) {
    console.log("[FareCheck Places] Failed to load saved places:", {
      message: error?.message,
      error,
    });
  }

  const embedded = normalizePlacesIndex(embeddedPlacesIndex);
  activePlacesIndex = embedded;

  console.log("[FareCheck Places] Using embedded places:", {
    version: embedded.metadata?.version,
    count: embedded.places.length,
  });

  return {
    source: "embedded",
    placesIndex: embedded,
  };
}

export async function savePlacesIndex(index: LucenaPlacesIndex) {
  const normalized = normalizePlacesIndex(index);

  if (!validatePlacesIndex(normalized)) {
    throw new Error("Cannot save invalid Lucena places index.");
  }

  await AsyncStorage.setItem(PLACES_STORAGE_KEY, JSON.stringify(normalized));

  activePlacesIndex = normalized;

  console.log("[FareCheck Places] Saved places index:", {
    version: normalized.metadata?.version,
    count: normalized.places.length,
    hash: normalized.metadata?.hash,
  });

  return normalized;
}

export async function checkAndUpdatePlaces(
  currentPlacesIndex?: LucenaPlacesIndex
): Promise<PlacesUpdateResult> {
  const currentIndex = currentPlacesIndex
    ? normalizePlacesIndex(currentPlacesIndex)
    : activePlacesIndex;

  try {
    const manifestResponse = await fetchJsonWithTimeout(
      `${API_BASE_URL}/api/v1/manifest`
    );

    if (!manifestResponse.ok) {
      return {
        status: "manifest-unavailable",
        placesIndex: currentIndex,
        message: "Places manifest unavailable. Using local places.",
      };
    }

    const manifestJson = await manifestResponse.json();
    const manifestPlaces = manifestJson?.data?.places as
      | LucenaPlacesMetadata
      | undefined;

    if (!manifestPlaces || manifestPlaces.enabled === false) {
      return {
        status: "disabled",
        placesIndex: currentIndex,
        message: "Places update is disabled. Using local places.",
      };
    }

    if (!isDifferentFromManifest(currentIndex, manifestPlaces)) {
      activePlacesIndex = currentIndex;

      return {
        status: "already-up-to-date",
        placesIndex: currentIndex,
        message: "Lucena places are already up to date.",
      };
    }

    const latestPlacesUrl = buildEndpointUrl(manifestPlaces.endpoint);

    console.log("[FareCheck Places] New places data available:", {
      current: getPlacesIdentity(currentIndex),
      remote: manifestPlaces,
      url: latestPlacesUrl,
    });

    const latestResponse = await fetchJsonWithTimeout(latestPlacesUrl);

    if (!latestResponse.ok) {
      return {
        status: "download-failed",
        placesIndex: currentIndex,
        message: "Unable to download new places. Using local places.",
      };
    }

    const latestJson = await latestResponse.json();
    const downloadedIndex = latestJson?.data;

    if (!validatePlacesIndex(downloadedIndex)) {
      return {
        status: "invalid-download",
        placesIndex: currentIndex,
        message: "Downloaded places are invalid. Using local places.",
      };
    }

    const normalizedDownloaded = normalizePlacesIndex(downloadedIndex);

    if (
      manifestPlaces.hash &&
      normalizedDownloaded.metadata?.hash &&
      manifestPlaces.hash !== normalizedDownloaded.metadata.hash
    ) {
      return {
        status: "invalid-download",
        placesIndex: currentIndex,
        message: "Downloaded places hash does not match manifest.",
      };
    }

    const savedIndex = await savePlacesIndex(normalizedDownloaded);

    return {
      status: "updated",
      placesIndex: savedIndex,
      message: `Updated Lucena places to v${savedIndex.metadata?.version}.`,
    };
  } catch (error: any) {
    console.log("[FareCheck Places] Update check failed:", {
      message: error?.message,
      error,
    });

    activePlacesIndex = currentIndex;

    return {
      status: "manifest-unavailable",
      placesIndex: currentIndex,
      message: "Places update check failed. Using local places.",
    };
  }
}