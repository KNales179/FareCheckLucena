import AsyncStorage from "@react-native-async-storage/async-storage";
import { OfflineManager } from "@maplibre/maplibre-react-native";

import { API_BASE_URL } from "../../constants/api";

const LUCENA_MAP_STORAGE_KEY = "farecheck_lucena_offline_map";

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
  if (!storedMap) {
    return false;
  }

  if (!manifest.styleUrl) {
    return false;
  }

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

  if (!stored) {
    return null;
  }

  return JSON.parse(stored) as StoredLucenaMap;
}

async function saveStoredLucenaMap(storedMap: StoredLucenaMap) {
  await AsyncStorage.setItem(
    LUCENA_MAP_STORAGE_KEY,
    JSON.stringify(storedMap)
  );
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
          "Using embedded Lucena base map. Open once with internet to download detailed offline tiles.",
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

    // ✅ Same version/source/bounds/zoom = no download, no save.
    if (isStoredMapStillValid(storedMap, manifest)) {
      return {
        status: "already-ready",
        message: `Lucena map v${storedMap!.version} is ready.`,
        styleUrl: storedMap!.styleUrl,
        storedMap: storedMap!,
      };
    }

    // ✅ Only reaches here if there is no saved map or manifest is different/newer.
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

    // ✅ Save only after successful download of different/newer data.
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
        "Using embedded Lucena base map. Detailed map tiles are not saved yet.",
      styleUrl: null,
    };
  }
}