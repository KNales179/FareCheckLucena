import AsyncStorage from "@react-native-async-storage/async-storage";

import { API_BASE_URL } from "../../constants/api";
import { FareMatrix } from "../../types/fare";

const FARE_MATRIX_STORAGE_KEY = "farecheck_lucena_latest_fare_matrix";

export type FareMatrixLoadSource = "cache" | "online";

export type FareMatrixSyncStatus =
  | "idle"
  | "checking"
  | "up-to-date"
  | "updated"
  | "failed";

export type FareMatrixLoadResult = {
  fareMatrix: FareMatrix;
  source: FareMatrixLoadSource;
};

export type FareMatrixUpdateCheckResult = {
  fareMatrix: FareMatrix;
  status: FareMatrixSyncStatus;
  message: string;
};

function getFareMatrixVersion(fareMatrix: FareMatrix | null | undefined) {
  return Number(fareMatrix?.version || 0);
}

async function saveFareMatrixLocally(fareMatrix: FareMatrix) {
  await AsyncStorage.setItem(
    FARE_MATRIX_STORAGE_KEY,
    JSON.stringify(fareMatrix)
  );
}

export async function getCachedFareMatrix(): Promise<FareMatrix | null> {
  const cached = await AsyncStorage.getItem(FARE_MATRIX_STORAGE_KEY);

  if (!cached) {
    return null;
  }

  return JSON.parse(cached) as FareMatrix;
}

async function fetchLatestFareMatrixFromBackend(): Promise<FareMatrix> {
  const response = await fetch(`${API_BASE_URL}/api/v1/fare-matrix/latest`);
  const result = await response.json();

  if (!response.ok || !result.success || !result.data) {
    throw new Error(result.message || "Failed to fetch fare matrix");
  }

  return result.data as FareMatrix;
}

async function fetchLatestManifestVersion(): Promise<number> {
  const response = await fetch(`${API_BASE_URL}/api/v1/manifest`);
  const result = await response.json();

  if (!response.ok || !result.success || !result.data) {
    throw new Error(result.message || "Failed to fetch manifest");
  }

  const version =
    result.data.fareMatrixVersion ??
    result.data.latestFareMatrixVersion ??
    result.data.fareMatrix?.version ??
    result.data.fareMatrix?.latestVersion;

  const parsedVersion = Number(version || 0);

  if (!parsedVersion) {
    throw new Error("Manifest does not include fare matrix version");
  }

  return parsedVersion;
}

export async function loadFareMatrixFast(): Promise<FareMatrixLoadResult> {
  const cachedFareMatrix = await getCachedFareMatrix();

  if (cachedFareMatrix) {
    return {
      fareMatrix: cachedFareMatrix,
      source: "cache",
    };
  }

  const latestFareMatrix = await fetchLatestFareMatrixFromBackend();
  await saveFareMatrixLocally(latestFareMatrix);

  return {
    fareMatrix: latestFareMatrix,
    source: "online",
  };
}

export async function checkAndUpdateFareMatrix(
  currentFareMatrix: FareMatrix
): Promise<FareMatrixUpdateCheckResult> {
  try {
    const currentVersion = getFareMatrixVersion(currentFareMatrix);

    const latestVersion = await fetchLatestManifestVersion();

    // ✅ Same or older manifest version = no download, no save.
    if (latestVersion <= currentVersion) {
      return {
        fareMatrix: currentFareMatrix,
        status: "up-to-date",
        message: `Saved Matrix v${currentVersion} is up to date.`,
      };
    }

    // ✅ Only fetch latest matrix if manifest says there is a newer version.
    const latestFareMatrix = await fetchLatestFareMatrixFromBackend();
    const downloadedVersion = getFareMatrixVersion(latestFareMatrix);

    // ✅ Safety check before saving.
    // If backend returned same/older data, do not overwrite saved data.
    if (downloadedVersion <= currentVersion) {
      return {
        fareMatrix: currentFareMatrix,
        status: "up-to-date",
        message: `Saved Matrix v${currentVersion} is already the latest available data.`,
      };
    }

    await saveFareMatrixLocally(latestFareMatrix);

    return {
      fareMatrix: latestFareMatrix,
      status: "updated",
      message: `Updated to Matrix v${downloadedVersion}.`,
    };
  } catch {
    return {
      fareMatrix: currentFareMatrix,
      status: "failed",
      message: "Using saved fare matrix. Update check unavailable.",
    };
  }
}