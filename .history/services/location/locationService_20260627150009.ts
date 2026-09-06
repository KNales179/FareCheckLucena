import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";

import { findLucenaBarangayByPoint } from "../../utils/geo/lucenaBarangayDetector";

const STARTUP_LOCATION_STORAGE_KEY = "farecheck_lucena_startup_location";
const LOCATION_TIMEOUT_MS = 12000;

export type StartupLocationStatus =
  | "available"
  | "permission-denied"
  | "location-off"
  | "timeout"
  | "failed";

export type StartupLocation = {
  status: StartupLocationStatus;
  lng: number | null;
  lat: number | null;
  barangayName: string | null;
  isInsideLucena: boolean;
  savedAt: string;
};

function logLocation(step: string, data?: any) {
  console.log(`[FareCheck Location] ${step}`, data ?? "");
}

async function saveStartupLocation(location: StartupLocation) {
  logLocation("Saving startup location", location);

  await AsyncStorage.setItem(
    STARTUP_LOCATION_STORAGE_KEY,
    JSON.stringify(location)
  );
}

function emptyLocation(status: StartupLocationStatus): StartupLocation {
  return {
    status,
    lng: null,
    lat: null,
    barangayName: null,
    isInsideLucena: false,
    savedAt: new Date().toISOString(),
  };
}

function buildAvailableLocation(lng: number, lat: number): StartupLocation {
  logLocation("Building available location", { lng, lat });

  const barangayHit = findLucenaBarangayByPoint(lng, lat);

  logLocation("Barangay detection result", barangayHit);

  return {
    status: "available",
    lng,
    lat,
    barangayName: barangayHit?.barangayName || null,
    isInsideLucena: !!barangayHit,
    savedAt: new Date().toISOString(),
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Location request timed out"));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

export async function getSavedStartupLocation(): Promise<StartupLocation | null> {
  logLocation("Reading saved startup location");

  const saved = await AsyncStorage.getItem(STARTUP_LOCATION_STORAGE_KEY);

  logLocation("Raw saved startup location", saved);

  if (!saved) {
    return null;
  }

  const parsed = JSON.parse(saved) as StartupLocation;

  logLocation("Parsed saved startup location", parsed);

  return parsed;
}

export async function saveAvailableStartupLocationFromCoords(
  lng: number,
  lat: number
): Promise<StartupLocation> {
  const result = buildAvailableLocation(lng, lat);
  await saveStartupLocation(result);
  return result;
}

async function returnPreviousGoodLocationIfAvailable(
  previousLocation: StartupLocation | null,
  failedStatus: StartupLocationStatus
): Promise<StartupLocation> {
  if (
    previousLocation?.status === "available" &&
    typeof previousLocation.lng === "number" &&
    typeof previousLocation.lat === "number"
  ) {
    logLocation(
      `GPS ${failedStatus}, keeping previous good location instead of overwriting`,
      previousLocation
    );

    return previousLocation;
  }

  const result = emptyLocation(failedStatus);
  await saveStartupLocation(result);
  return result;
}

export async function requestAndSaveStartupLocation(): Promise<StartupLocation> {
  logLocation("START requestAndSaveStartupLocation");

  const previousLocation = await getSavedStartupLocation();

  try {
    logLocation("Requesting foreground permission");

    const permission = await Location.requestForegroundPermissionsAsync();

    logLocation("Permission result", permission);

    if (permission.status !== "granted") {
      const result = emptyLocation("permission-denied");
      await saveStartupLocation(result);
      logLocation("STOP permission denied");
      return result;
    }

    logLocation("Checking if location services are enabled");

    let servicesEnabled = await Location.hasServicesEnabledAsync();

    logLocation("Location services enabled?", servicesEnabled);

    if (!servicesEnabled && Platform.OS === "android") {
      try {
        logLocation("Requesting Android enable network provider");

        await Location.enableNetworkProviderAsync();

        logLocation("Android enable network provider accepted");
      } catch (error: any) {
        logLocation("Android enable network provider failed/cancelled", {
          message: error?.message,
          error,
        });

        return await returnPreviousGoodLocationIfAvailable(
          previousLocation,
          "location-off"
        );
      }

      servicesEnabled = await Location.hasServicesEnabledAsync();

      logLocation("Location services enabled after prompt?", servicesEnabled);
    }

    if (!servicesEnabled) {
      logLocation("Location services still off");

      return await returnPreviousGoodLocationIfAvailable(
        previousLocation,
        "location-off"
      );
    }

    logLocation("Trying last known location");

    const lastKnownLocation = await Location.getLastKnownPositionAsync({
      maxAge: 1000 * 60 * 60 * 24,
      requiredAccuracy: 500,
    });

    logLocation("Last known location result", lastKnownLocation);

    if (lastKnownLocation) {
      const result = await saveAvailableStartupLocationFromCoords(
        lastKnownLocation.coords.longitude,
        lastKnownLocation.coords.latitude
      );

      logLocation("STOP using last known location", result);
      return result;
    }

    logLocation("Trying current GPS location with timeout", {
      timeoutMs: LOCATION_TIMEOUT_MS,
    });

    const currentLocation = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }),
      LOCATION_TIMEOUT_MS
    );

    logLocation("Current GPS location result", currentLocation);

    const result = await saveAvailableStartupLocationFromCoords(
      currentLocation.coords.longitude,
      currentLocation.coords.latitude
    );

    logLocation("STOP using current GPS location", result);

    return result;
  } catch (error: any) {
    logLocation("FAILED requestAndSaveStartupLocation", {
      message: error?.message,
      name: error?.name,
      error,
    });

    const failedStatus: StartupLocationStatus = error?.message
      ?.toLowerCase?.()
      .includes("timed out")
      ? "timeout"
      : "failed";

    return await returnPreviousGoodLocationIfAvailable(
      previousLocation,
      failedStatus
    );
  }
}