// app/index.tsx
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  StatusBar,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import {
  checkAndUpdateFareMatrix,
  loadFareMatrixFast,
} from "../services/fare/fareMatrixService";
import { requestAndSaveStartupLocation } from "../services/location/locationService";
import { prepareLucenaOfflineMap } from "../services/map/lucenaMapService";
import {
  checkAndUpdatePlaces,
  loadPlacesFast,
} from "../services/places/placeDataService";
import { checkAndUpdateGraphHopperRoutingData } from "../services/routing/graphhopperRouteService";

type PrepStatus = "loading" | "ready" | "error";

const MIN_LOADING_TIME = 2200;
const READY_DELAY = 700;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function Index() {
  const { width } = useWindowDimensions();

  const logoWidth = Math.min(width * 1.5, 600);
  const logoHeight = logoWidth * 0.55;

  const [status, setStatus] = useState<PrepStatus>("loading");
  const [title, setTitle] = useState("Preparing app");
  const [message, setMessage] = useState("Starting FareCheck Lucena...");
  const [errorMessage, setErrorMessage] = useState("");

  const goToOnboarding = () => {
    router.replace("/onboarding" as any);
  };

  useEffect(() => {
    let isMounted = true;

    const prepareApp = async () => {
      const startedAt = Date.now();

      try {
        setStatus("loading");
        setErrorMessage("");

        setTitle("Checking fare matrix");
        setMessage("Loading saved official fare data...");

        const savedResult = await loadFareMatrixFast();

        if (!isMounted) return;

        setMessage(`Fare matrix v${savedResult.fareMatrix.version} is ready.`);

        try {
          setTitle("Checking fare updates");
          setMessage("Checking if a newer fare matrix exists...");

          const updateResult = await checkAndUpdateFareMatrix(
            savedResult.fareMatrix
          );

          if (!isMounted) return;

          if (updateResult.status === "updated") {
            setMessage(
              `Updated to fare matrix v${updateResult.fareMatrix.version}.`
            );
          } else {
            setMessage("Fare matrix is already up to date.");
          }
        } catch {
          if (!isMounted) return;
          setMessage("Using saved fare matrix.");
        }

        setTitle("Preparing Lucena map");
        setMessage("Checking offline map data...");

        try {
          const mapResult = await prepareLucenaOfflineMap((downloadMessage) => {
            if (!isMounted) return;

            if (downloadMessage.includes("100%")) {
              setMessage("Lucena map is ready.");
              return;
            }

            setMessage(downloadMessage);
          });

          if (!isMounted) return;

          if (
            mapResult.status === "ready" ||
            mapResult.status === "already-ready"
          ) {
            setMessage("Lucena map is ready.");
          } else if (mapResult.status === "not-configured") {
            setMessage("Map style is not configured yet.");
          } else {
            setMessage("Map preparation skipped.");
          }
        } catch {
          if (!isMounted) return;
          setMessage("Map preparation skipped.");
        }

                setTitle("Preparing offline routing");
        setMessage("Checking saved Lucena route data...");

        try {
          const routingResult = await checkAndUpdateGraphHopperRoutingData();

          if (!isMounted) return;

          if (routingResult.status === "ready") {
            setMessage(
              routingResult.activeFolderName
                ? `Lucena routing data ready: ${routingResult.activeFolderName}.`
                : "Lucena routing data is ready."
            );
          } else {
            setMessage("Offline routing preparation skipped.");
          }
        } catch {
          if (!isMounted) return;
          setMessage("Offline routing preparation skipped.");
        }

        setTitle("Checking Lucena places");
        setMessage("Loading offline search data...");

        try {
          const placesResult = await loadPlacesFast();

          if (!isMounted) return;

          setMessage(
            `${placesResult.placesIndex.places.length} Lucena places ready.`
          );

          setTitle("Checking place updates");
          setMessage("Checking if newer Lucena places are available...");

          const placesUpdateResult = await checkAndUpdatePlaces(
            placesResult.placesIndex
          );

          if (!isMounted) return;

          if (placesUpdateResult.status === "updated") {
            setMessage(
              `${placesUpdateResult.placesIndex.places.length} Lucena places updated.`
            );
          } else {
            setMessage("Lucena places are ready for offline search.");
          }
        } catch {
          if (!isMounted) return;
          setMessage("Using embedded Lucena places.");
        }

        setTitle("Checking location");
        setMessage("Requesting location access...");

        const locationResult = await requestAndSaveStartupLocation();

        if (!isMounted) return;

        if (locationResult.status === "available") {
          setMessage(
            locationResult.isInsideLucena
              ? `Location ready: ${locationResult.barangayName}.`
              : "Location ready, but outside Lucena."
          );
        } else if (locationResult.status === "permission-denied") {
          setMessage("Location permission not allowed.");
        } else if (locationResult.status === "location-off") {
          setMessage("Location is turned off.");
        } else {
          setMessage("Location unavailable.");
        }

        const elapsed = Date.now() - startedAt;
        const remainingTime = Math.max(MIN_LOADING_TIME - elapsed, 0);

        if (remainingTime > 0) {
          await wait(remainingTime);
        }

        if (!isMounted) return;

        setStatus("ready");
        setTitle("Ready");
        setMessage("Opening FareCheck Lucena...");

        await wait(READY_DELAY);

        if (isMounted) {
          goToOnboarding();
        }
      } catch (error: any) {
        if (!isMounted) return;

        setStatus("error");
        setTitle("Setup needed");
        setMessage("");
        setErrorMessage(
          error?.message ||
            "No saved fare matrix found. Open the app once with internet."
        );

        await wait(1800);

        if (isMounted) {
          goToOnboarding();
        }
      }
    };

    prepareApp();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <View className="flex-1 bg-white">
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <View className="flex-1 justify-center px-8">
        <View className="items-center">
          <Image
            source={require("../assets/images/FareCheck.png")}
            resizeMode="contain"
            style={{
              width: logoWidth,
              height: logoHeight,
            }}
          />

          <Text className="mt-5 text-center text-sm font-semibold text-slate-500">
            Tricycle Fare Estimation System
          </Text>
        </View>

        <View className="mt-14">
          {status === "loading" ? (
            <>
              <View className="items-center">
                <View className="h-14 w-14 items-center justify-center rounded-full bg-blue-50">
                  <ActivityIndicator size="large" color="#0F4CA8" />
                </View>

                <Text className="mt-6 text-center text-xl font-black text-slate-950">
                  {title}
                </Text>

                <Text className="mt-3 text-center text-base font-semibold leading-6 text-slate-500">
                  {message}
                </Text>
              </View>

              <View className="mx-auto mt-8 h-1.5 w-64 overflow-hidden rounded-full bg-slate-100">
                <View className="h-full w-2/3 rounded-full bg-blue-700" />
              </View>
            </>
          ) : null}

          {status === "ready" ? (
            <View className="items-center">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-green-100">
                <Text className="text-2xl font-black text-green-700">✓</Text>
              </View>

              <Text className="mt-6 text-center text-xl font-black text-slate-950">
                {title}
              </Text>

              <Text className="mt-3 text-center text-base font-semibold leading-6 text-slate-500">
                {message}
              </Text>
            </View>
          ) : null}

          {status === "error" ? (
            <View className="items-center">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-red-100">
                <Text className="text-2xl font-black text-red-700">!</Text>
              </View>

              <Text className="mt-6 text-center text-xl font-black text-red-800">
                {title}
              </Text>

              <Text className="mt-3 text-center text-base font-semibold leading-6 text-red-700">
                {errorMessage}
              </Text>

              <Text className="mt-4 text-center text-sm font-semibold text-slate-400">
                Continuing with available app data...
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View className="pb-10">
        <Text className="text-center text-xs font-bold text-slate-400">
          Local-first fare checking
        </Text>
      </View>
    </View>
  );
}