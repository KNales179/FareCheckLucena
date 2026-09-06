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

  /**
   * This supports common manifest shapes.
   * If your backend manifest uses a different field name, we only edit this part.
   */
  const version =
    result.data.fareMatrixVersion ??
    result.data.latestFareMatrixVersion ??
    result.data.fareMatrix?.version ??
    result.data.fareMatrix?.latestVersion;

  if (typeof version !== "number") {
    throw new Error("Manifest does not include fare matrix version");
  }

  return version;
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
    const latestVersion = await fetchLatestManifestVersion();

    if (latestVersion <= currentFareMatrix.version) {
      return {
        fareMatrix: currentFareMatrix,
        status: "up-to-date",
        message: `Saved Matrix v${currentFareMatrix.version} is up to date.`,
      };
    }

    const latestFareMatrix = await fetchLatestFareMatrixFromBackend();
    await saveFareMatrixLocally(latestFareMatrix);

    return {
      fareMatrix: latestFareMatrix,
      status: "updated",
      message: `Updated to Matrix v${latestFareMatrix.version}.`,
    };
  } catch (error) {
    return {
      fareMatrix: currentFareMatrix,
      status: "failed",
      message: "Using saved fare matrix. Update check unavailable.",
    };
  }
}