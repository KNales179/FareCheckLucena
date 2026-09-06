import AsyncStorage from "@react-native-async-storage/async-storage";
import { OfflineManager } from "@maplibre/maplibre-react-native";
import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";

import { API_BASE_URL } from "../../constants/api";

const LUCENA_MAP_STORAGE_KEY = "farecheck_lucena_offline_map";
const LUCENA_EMBEDDED_MAP_MERGED_KEY =
  "farecheck_lucena_embedded_map_merged_v1";

const embeddedLucenaOfflineDb = require("../../assets/maps/lucena-offline.db");

// Use the EXACT same style URL used when you downloaded mbgl-offline.db.
const EMBEDDED_LUCENA_STYLE_URL =
  "https://api.maptiler.com/maps/streets-v4/style.json?key=7yQg8w68otDEssrPk9wU";

export type LucenaMapStatus =
  | "idle"
  | "checking"
  | "not-configured"
  | "already-ready"
  | "downloading"
  | "ready"
  | "failed";

export type LucenaMapManifest = {
  enabled: boolean;
  version: number;
  styleUrl: string | null;
  bounds: [number, number, number, number];
  minZoom: number;
  maxZoom: number;
  packName: string;
};

export type StoredLucenaMap = {
  version: number;
  packId: string;
  packName: string;
  styleUrl: string;
  bounds: [number, number, number, number];
  minZoom: number;
  maxZoom: number;
  savedAt: string;
};

export type LucenaMapPrepareResult = {
  status: LucenaMapStatus;
  message: string;
  styleUrl: string | null;
  storedMap?: StoredLucenaMap;
};

const EMBEDDED_LUCENA_MAP: StoredLucenaMap = {
  version: 1,
  packId: "embedded-lucena-map-v1",
  packName: "farecheck-lucena-map",
  styleUrl: EMBEDDED_LUCENA_STYLE_URL,
  bounds: [121.56, 13.88, 121.67, 13.98],
  minZoom: 12,
  maxZoom: 16,
  savedAt: new Date().toISOString(),
};

function isSameBounds(
  a: [number, number, number, number],
  b: [number, number, number, number]
) {
  return (
    Number(a[0]) === Number(b[0]) &&
    Number(a[1]) === Number(b[1]) &&
    Number(a[2]) === Number(b[2]) &&
    Number(a[3]) === Number(b[3])
  );
}

function isStoredMapStillValid(
  storedMap: StoredLucenaMap | null,
  manifest: LucenaMapManifest
) {
  if (!storedMap) return false;
  if (!manifest.styleUrl) return false;

  const sameOrNewerVersion = storedMap.version >= Number(manifest.version);
  const sameStyleUrl = storedMap.styleUrl === manifest.styleUrl;
  const samePackName = storedMap.packName === manifest.packName;
  const sameBounds = isSameBounds(storedMap.bounds, manifest.bounds);
  const sameMinZoom = Number(storedMap.minZoom) === Number(manifest.minZoom);
  const sameMaxZoom = Number(storedMap.maxZoom) === Number(manifest.maxZoom);

  return (
    sameOrNewerVersion &&
    sameStyleUrl &&
    samePackName &&
    sameBounds &&
    sameMinZoom &&
    sameMaxZoom
  );
}

export async function getStoredLucenaMap(): Promise<StoredLucenaMap | null> {
  const stored = await AsyncStorage.getItem(LUCENA_MAP_STORAGE_KEY);

  if (!stored) return null;

  return JSON.parse(stored) as StoredLucenaMap;
}

async function saveStoredLucenaMap(storedMap: StoredLucenaMap) {
  await AsyncStorage.setItem(
    LUCENA_MAP_STORAGE_KEY,
    JSON.stringify(storedMap)
  );
}

async function mergeEmbeddedLucenaOfflineMapIfNeeded(
  onProgress?: (message: string) => void
) {
  if (!EMBEDDED_LUCENA_STYLE_URL.includes("style.json")) {
    throw new Error("Embedded Lucena map style URL is not configured.");
  }

  const alreadyMerged = await AsyncStorage.getItem(
    LUCENA_EMBEDDED_MAP_MERGED_KEY
  );

  if (alreadyMerged === "true") {
    return false;
  }

  onProgress?.("Loading embedded Lucena map...");

  const asset = Asset.fromModule(embeddedLucenaOfflineDb);
  await asset.downloadAsync();

  const sourceUri = asset.localUri || asset.uri;

  if (!sourceUri) {
    throw new Error("Embedded Lucena offline map DB is unavailable.");
  }

  const targetUri = `${FileSystem.documentDirectory}lucena-offline.db`;

  await FileSystem.deleteAsync(targetUri, { idempotent: true });

  await FileSystem.copyAsync({
    from: sourceUri,
    to: targetUri,
  });

  const nativePath = targetUri.replace("file://", "");

  onProgress?.("Preparing embedded Lucena map...");

  await OfflineManager.mergeOfflineRegions(nativePath);

  await AsyncStorage.setItem(LUCENA_EMBEDDED_MAP_MERGED_KEY, "true");
  await saveStoredLucenaMap({
    ...EMBEDDED_LUCENA_MAP,
    savedAt: new Date().toISOString(),
  });

  return true;
}

export async function fetchLucenaMapManifest(): Promise<LucenaMapManifest> {
  const response = await fetch(`${API_BASE_URL}/api/v1/manifest`);
  const result = await response.json();

  if (!response.ok || !result.success || !result.data?.lucenaMap) {
    throw new Error("Failed to fetch Lucena map manifest");
  }

  return result.data.lucenaMap as LucenaMapManifest;
}

export async function prepareLucenaOfflineMap(
  onProgress?: (message: string) => void
): Promise<LucenaMapPrepareResult> {
  try {
    onProgress?.("Checking Lucena offline map...");

    try {
      await mergeEmbeddedLucenaOfflineMapIfNeeded(onProgress);
    } catch (error) {
      console.log("Embedded Lucena map merge failed:", error);
    }

    const storedMap = await getStoredLucenaMap();

    let manifest: LucenaMapManifest;

    try {
      manifest = await fetchLucenaMapManifest();
    } catch {
      if (storedMap) {
        return {
          status: "already-ready",
          message: `Using saved Lucena map v${storedMap.version}.`,
          styleUrl: storedMap.styleUrl,
          storedMap,
        };
      }

      return {
        status: "failed",
        message:
          "Using embedded Lucena base map. Detailed map tiles are not saved yet.",
        styleUrl: null,
      };
    }

    if (!manifest.enabled || !manifest.styleUrl) {
      if (storedMap) {
        return {
          status: "already-ready",
          message: `Using saved Lucena map v${storedMap.version}.`,
          styleUrl: storedMap.styleUrl,
          storedMap,
        };
      }

      return {
        status: "not-configured",
        message: "Lucena map source is not configured yet.",
        styleUrl: null,
      };
    }

    if (isStoredMapStillValid(storedMap, manifest)) {
      return {
        status: "already-ready",
        message: `Lucena map v${storedMap!.version} is ready.`,
        styleUrl: storedMap!.styleUrl,
        storedMap: storedMap!,
      };
    }

    onProgress?.("Downloading Lucena map for offline use...");

    const pack = await OfflineManager.createPack(
      {
        mapStyle: manifest.styleUrl,
        bounds: manifest.bounds,
        minZoom: manifest.minZoom,
        maxZoom: manifest.maxZoom,
        metadata: {
          name: manifest.packName,
          version: manifest.version,
          styleUrl: manifest.styleUrl,
          bounds: manifest.bounds,
          minZoom: manifest.minZoom,
          maxZoom: manifest.maxZoom,
        },
      },
      (_pack, status) => {
        const percentage =
          typeof status.percentage === "number"
            ? Math.round(status.percentage)
            : null;

        onProgress?.(
          percentage !== null
            ? `Downloading Lucena map... ${percentage}%`
            : "Downloading Lucena map..."
        );
      },
      (_pack, error) => {
        console.log("Lucena offline map download error:", error);
      }
    );

    const savedMap: StoredLucenaMap = {
      version: Number(manifest.version),
      packId: String(pack.id),
      packName: manifest.packName,
      styleUrl: manifest.styleUrl,
      bounds: manifest.bounds,
      minZoom: Number(manifest.minZoom),
      maxZoom: Number(manifest.maxZoom),
      savedAt: new Date().toISOString(),
    };

    await saveStoredLucenaMap(savedMap);

    return {
      status: "ready",
      message: `Lucena map v${manifest.version} is saved for offline use.`,
      styleUrl: manifest.styleUrl,
      storedMap: savedMap,
    };
  } catch (error: any) {
    const storedMap = await getStoredLucenaMap();

    if (storedMap) {
      return {
        status: "already-ready",
        message: `Using saved Lucena map v${storedMap.version}.`,
        styleUrl: storedMap.styleUrl,
        storedMap,
      };
    }

    return {
      status: "failed",
      message:
        error?.message ||
        "Using embedded Lucena base map. Detailed map tiles are not saved yet.",
      styleUrl: null,
    };
  }
}