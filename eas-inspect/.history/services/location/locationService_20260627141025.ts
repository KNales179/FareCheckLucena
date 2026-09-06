import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Platform } from "react-native";

import { findLucenaBarangayByPoint } from "../../utils/geo/lucenaBarangayDetector";

const STARTUP_LOCATION_STORAGE_KEY = "farecheck_lucena_startup_location";

export type StartupLocationStatus =
  | "available"
  | "permission-denied"
  | "location-off"
  | "failed";

export type StartupLocation = {
  status: StartupLocationStatus;
  lng: number | null;
  lat: number | null;
  barangayName: string | null;
  isInsideLucena: boolean;
  savedAt: string;
};

async function saveStartupLocation(location: StartupLocation) {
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

export async function getSavedStartupLocation(): Promise<StartupLocation | null> {
  const saved = await AsyncStorage.getItem(STARTUP_LOCATION_STORAGE_KEY);

  if (!saved) {
    return null;
  }

  return JSON.parse(saved) as StartupLocation;
}

export async function requestAndSaveStartupLocation(): Promise<StartupLocation> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();

    if (permission.status !== "granted") {
      const result = emptyLocation("permission-denied");
      await saveStartupLocation(result);
      return result;
    }

    let servicesEnabled = await Location.hasServicesEnabledAsync();

    if (!servicesEnabled) {
      try {
        if (Platform.OS === "android") {
          await Location.enableNetworkProviderAsync();
        }
      } catch {
        const result = emptyLocation("location-off");
        await saveStartupLocation(result);
        return result;
      }

      servicesEnabled = await Location.hasServicesEnabledAsync();

      if (!servicesEnabled) {
        const result = emptyLocation("location-off");
        await saveStartupLocation(result);
        return result;
      }
    }

    const currentLocation = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    const lng = currentLocation.coords.longitude;
    const lat = currentLocation.coords.latitude;

    const barangayHit = findLucenaBarangayByPoint(lng, lat);

    const result: StartupLocation = {
      status: "available",
      lng,
      lat,
      barangayName: barangayHit?.barangayName || null,
      isInsideLucena: !!barangayHit,
      savedAt: new Date().toISOString(),
    };

    await saveStartupLocation(result);
    return result;
  } catch {
    const result = emptyLocation("failed");
    await saveStartupLocation(result);
    return result;
  }
}