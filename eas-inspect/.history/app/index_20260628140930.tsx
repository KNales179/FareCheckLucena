import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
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

const MIN_LOADING_TIME = 1800;
const READY_DELAY = 450;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function Index() {
  const { width } = useWindowDimensions();

  const logoWidth = Math.min(width * 1.1, 420);
  const logoHeight = logoWidth * 0.55;

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.96)).current;

  const [status, setStatus] = useState<PrepStatus>("loading");
  const [title, setTitle] = useState("Preparing app");
  const [message, setMessage] = useState("Starting FareCheck Lucena...");
  const [errorMessage, setErrorMessage] = useState("");

  const goToOnboarding = () => {
    router.replace("/onboarding" as any);
  };

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, scaleAnim]);

  useEffect(() => {
    let isMounted = true;

    const prepareApp = async () => {
      const startedAt = Date.now();

      try {
        setStatus("loading");
        setErrorMessage("");

        setTitle("Checking fare data");
        setMessage("Loading saved official fare matrix...");

        const savedFareResult = await loadFareMatrixFast();
        if (!isMounted) return;

        try {
          const updateResult = await checkAndUpdateFareMatrix(
            savedFareResult.fareMatrix
          );

          if (!isMounted) return;

          setMessage(
            updateResult.status === "updated"
              ? `Fare matrix v${updateResult.fareMatrix.version} is ready.`
              : `Fare matrix v${savedFareResult.fareMatrix.version} is ready.`
          );
        } catch {
          if (!isMounted) return;
          setMessage(
            `Fare matrix v${savedFareResult.fareMatrix.version} is ready.`
          );
        }

        setTitle("Preparing map");
        setMessage("Checking saved Lucena map...");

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

          setMessage(
            mapResult.status === "ready" || mapResult.status === "already-ready"
              ? "Lucena map is ready."
              : "Using available map data."
          );
        } catch {
          if (!isMounted) return;
          setMessage("Using available map data.");
        }

        setTitle("Preparing routing");
        setMessage("Checking saved route data...");

        try {
          const routingResult = await checkAndUpdateGraphHopperRoutingData();

          if (!isMounted) return;

          setMessage(
            routingResult.status === "updated"
              ? "Lucena route data updated."
              : "Lucena route data is ready."
          );
        } catch {
          if (!isMounted) return;
          setMessage("Using available route data.");
        }

        setTitle("Preparing search");
        setMessage("Loading offline Lucena places...");

        try {
          const placesResult = await loadPlacesFast();

          if (!isMounted) return;

          const placesUpdateResult = await checkAndUpdatePlaces(
            placesResult.placesIndex
          );

          if (!isMounted) return;

          setMessage(
            placesUpdateResult.status === "updated"
              ? `${placesUpdateResult.placesIndex.places.length} places updated.`
              : `${placesResult.placesIndex.places.length} places ready.`
          );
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
              : "Location ready."
          );
        } else {
          setMessage("Location can be selected manually.");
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
        setTitle("Continuing offline");
        setMessage("");
        setErrorMessage(
          error?.message || "Some app data could not be refreshed."
        );

        await wait(900);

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
    <View className="flex-1 bg-slate-50">
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      <Animated.View
        style={{
          opacity: fadeAnim,
          transform: [{ scale: scaleAnim }],
        }}
        className="flex-1 justify-center px-8"
      >
        <View className="items-center">
          <Image
            source={require("../assets/images/FareCheck.png")}
            resizeMode="contain"
            style={{
              width: logoWidth,
              height: logoHeight,
            }}
          />

          <Text className="mt-3 text-center text-xs font-black uppercase tracking-[3px] text-slate-400">
            Lucena Tricycle Fare Estimation System
          </Text>
        </View>

        <View className="mt-14 items-center">
          {status === "loading" ? (
            <View className="items-center">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-blue-600 shadow-sm">
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>

              <Text className="mt-6 text-center text-xl font-black text-slate-950">
                {title}
              </Text>

              <Text className="mt-3 text-center text-base font-semibold leading-6 text-slate-500">
                {message}
              </Text>
            </View>
          ) : null}

          {status === "ready" ? (
            <View className="items-center">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-emerald-500 shadow-sm">
                <Text className="text-2xl font-black text-white">✓</Text>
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
              <View className="h-14 w-14 items-center justify-center rounded-full bg-red-500 shadow-sm">
                <Text className="text-2xl font-black text-white">!</Text>
              </View>

              <Text className="mt-6 text-center text-xl font-black text-slate-950">
                {title}
              </Text>

              <Text className="mt-3 text-center text-base font-semibold leading-6 text-slate-500">
                {errorMessage}
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.View>

      <View className="pb-10">
        <Text className="text-center text-xs font-bold text-slate-400">
          Local-first fare checking
        </Text>
      </View>
    </View>
  );
}