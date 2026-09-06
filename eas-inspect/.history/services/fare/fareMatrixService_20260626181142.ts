import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "../../constants/api";
import { FareMatrix } from "../../types/fare";

const FARE_MATRIX_CACHE_KEY = "farecheck.latestFareMatrix";

const OFFICIAL_INITIAL_FARE_MATRIX: FareMatrix = {
  version: 1,
  baseFare: 20,
  includedKm: 2,
  perKm: 5,
  discountPercent: 20,
  isActive: true,
  source: "TFRO/City Fare Matrix",
};

export type FareMatrixMode = "online" | "offline-cache" | "offline-bundled";

export type FareMatrixLoadResult = {
  fareMatrix: FareMatrix;
  mode: FareMatrixMode;
  message?: string;
};

export async function loadFareMatrix(): Promise<FareMatrixLoadResult> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/fare-matrix/latest`);

    if (!response.ok) {
      throw new Error(`Backend returned ${response.status}`);
    }

    const json = await response.json();

    if (!json.success || !json.data) {
      throw new Error("Invalid fare matrix response");
    }

    const latest: FareMatrix = json.data;

    await AsyncStorage.setItem(
      FARE_MATRIX_CACHE_KEY,
      JSON.stringify(latest)
    );

    return {
      fareMatrix: latest,
      mode: "online",
    };
  } catch (error) {
    const cached = await AsyncStorage.getItem(FARE_MATRIX_CACHE_KEY);

    if (cached) {
      return {
        fareMatrix: JSON.parse(cached),
        mode: "offline-cache",
        message: "Using saved offline fare matrix.",
      };
    }

    await AsyncStorage.setItem(
      FARE_MATRIX_CACHE_KEY,
      JSON.stringify(OFFICIAL_INITIAL_FARE_MATRIX)
    );

    return {
      fareMatrix: OFFICIAL_INITIAL_FARE_MATRIX,
      mode: "offline-bundled",
      message: "Using bundled official fare matrix.",
    };
  }
}