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
  savedAt: string;
};

export type LucenaMapPrepareResult = {
  status: LucenaMapStatus;
  message: string;
  storedMap?: StoredLucenaMap;
};

async function getStoredLucenaMap(): Promise<StoredLucenaMap | null> {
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

    const manifest = await fetchLucenaMapManifest();
    const storedMap = await getStoredLucenaMap();

    if (!manifest.enabled || !manifest.styleUrl) {
      return {
        status: "not-configured",
        message:
          "Lucena offline map source is not configured yet. Using online preview map for now.",
      };
    }

    if (storedMap && storedMap.version >= manifest.version) {
      return {
        status: "already-ready",
        message: `Lucena offline map v${storedMap.version} is ready.`,
        storedMap,
      };
    }

    onProgress?.("Downloading Lucena offline map...");

    const pack = await OfflineManager.createPack(
      {
        mapStyle: manifest.styleUrl,
        minZoom: manifest.minZoom,
        maxZoom: manifest.maxZoom,
        bounds: manifest.bounds,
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
        console.log("Lucena map download error:", error);
      }
    );

    const newStoredMap: StoredLucenaMap = {
      version: manifest.version,
      packId: pack.id,
      packName: manifest.packName,
      savedAt: new Date().toISOString(),
    };

    await saveStoredLucenaMap(newStoredMap);

    return {
      status: "ready",
      message: `Lucena offline map v${manifest.version} is ready.`,
      storedMap: newStoredMap,
    };
  } catch (error: any) {
    return {
      status: "failed",
      message:
        error.message ||
        "Unable to prepare Lucena offline map. Online preview will be used for now.",
    };
  }
}