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
  savedAt: string;
};

export type LucenaMapPrepareResult = {
  status: LucenaMapStatus;
  message: string;
  styleUrl: string | null;
  storedMap?: StoredLucenaMap;
};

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
    } catch (error) {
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
          "No saved Lucena map found. Open once with internet after map source is configured.",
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

    if (
      storedMap &&
      storedMap.version >= manifest.version &&
      storedMap.styleUrl === manifest.styleUrl
    ) {
      return {
        status: "already-ready",
        message: `Lucena map v${storedMap.version} is ready.`,
        styleUrl: storedMap.styleUrl,
        storedMap,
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
      version: manifest.version,
      packId: String(pack.id),
      packName: manifest.packName,
      styleUrl: manifest.styleUrl,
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
      message: error.message || "Unable to prepare Lucena offline map.",
      styleUrl: null,
    };
  }
}