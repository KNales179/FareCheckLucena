import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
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
const READY_DELAY = 350;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function Index() {
  const { width } = useWindowDimensions();

  const logoWidth = Math.min(width * 1.04, 410);
  const logoHeight = logoWidth * 0.55;
  const progressBarWidth = Math.min(width - 64, 420);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.97)).current;
  const progressAnim = useRef(new Animated.Value(0.06)).current;

  const [status, setStatus] = useState<PrepStatus>("loading");
  const [title, setTitle] = useState("Preparing app");
  const [message, setMessage] = useState("Starting FareCheck Lucena...");
  const [errorMessage, setErrorMessage] = useState("");

  const progressFillWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, progressBarWidth],
  });

  const goToOnboarding = () => {
    router.replace("/onboarding" as any);
  };

  const animateProgress = (toValue: number) => {
    Animated.timing(progressAnim, {
      toValue,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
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

        animateProgress(0.12);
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

        animateProgress(0.32);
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

        animateProgress(0.52);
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

        animateProgress(0.72);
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

        animateProgress(0.88);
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

        animateProgress(1);
        setStatus("ready");
        setTitle("Ready");
        setMessage("Opening FareCheck Lucena...");

        await wait(READY_DELAY);

        if (isMounted) {
          goToOnboarding();
        }
      } catch (error: any) {
        if (!isMounted) return;

        animateProgress(1);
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
    <View className="flex-1 bg-white">
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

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

        <View className="mt-14 w-full items-center">
          <View
            className="h-4 overflow-hidden rounded-full bg-slate-100"
            style={{ width: progressBarWidth }}
          >
            <Animated.View
              style={{
                width: progressFillWidth,
              }}
              className="h-full overflow-hidden rounded-full"
            >
              <View
                style={{ width: progressBarWidth }}
                className="h-full flex-row"
              >
                <View className="h-full flex-[1.2] bg-blue-600" />
                <View className="h-full flex-1 bg-blue-500" />
                <View className="h-full flex-1 bg-red-500" />
                <View className="h-full flex-[0.9] bg-red-600" />
              </View>
            </Animated.View>
          </View>

          <View className="mt-6 min-h-[96px] items-center">
            <Text
              className={`text-center text-xl font-black ${
                status === "error" ? "text-red-600" : "text-slate-950"
              }`}
            >
              {title}
            </Text>

            <Text className="mt-3 text-center text-base font-semibold leading-6 text-slate-500">
              {status === "error" ? errorMessage : message}
            </Text>
          </View>
        </View>
      </Animated.View>

      <View className="pb-10">
        <Text className="text-center text-xs font-bold leading-5 text-slate-400 p-5">
          © 2026 JVA Solution. Built with React Native, NativeWind, and continuous learning.
        </Text>
      </View>
    </View>
  );
}
