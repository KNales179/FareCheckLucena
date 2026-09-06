// app/index.tsx
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  StatusBar,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import {
  checkAndUpdateFareMatrix,
  loadFareMatrixFast,
} from "../services/fare/fareMatrixService";
import { prepareLucenaOfflineMap } from "../services/map/lucenaMapService";

type PrepStatus = "loading" | "ready" | "error";

const MIN_LOADING_TIME = 2200;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function Index() {
  const [status, setStatus] = useState<PrepStatus>("loading");
  const [title, setTitle] = useState("Preparing app");
  const [message, setMessage] = useState("Starting FareCheck Lucena...");
  const [errorMessage, setErrorMessage] = useState("");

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
          setTitle("Checking updates");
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

        const elapsed = Date.now() - startedAt;
        const remainingTime = Math.max(MIN_LOADING_TIME - elapsed, 0);

        if (remainingTime > 0) {
          await wait(remainingTime);
        }

        if (!isMounted) return;

        setStatus("ready");
        setTitle("Ready");
        setMessage("NativeWind test screen is staying here for now.");
      } catch (error: any) {
        if (!isMounted) return;

        setStatus("error");
        setTitle("Setup needed");
        setMessage("");
        setErrorMessage(
          error?.message ||
            "No saved fare matrix found. Open the app once with internet."
        );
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

      <View className="flex-1 justify-center px-7">
        <View className="items-center">
          <Image
            source={require("../assets/images/FareCheck.png")}
            resizeMode="contain"
            className="mb-3"
            style={{
              width: 250,
              height: 82,
            }}
          />

          <Text className="text-center text-xs font-black uppercase tracking-[3px] text-red-500">
            Lucena
          </Text>

          <Text className="mt-2 text-center text-sm font-semibold text-slate-500">
            Tricycle Fare Estimation System
          </Text>
        </View>

        <View className="mt-10 rounded-[28px] border border-slate-200 bg-slate-50 px-5 py-5 shadow-sm">
          {status === "loading" ? (
            <>
              <View className="flex-row items-center">
                <View className="h-10 w-10 items-center justify-center rounded-full bg-blue-50">
                  <ActivityIndicator color="#0F4CA8" />
                </View>

                <View className="ml-4 flex-1">
                  <Text className="text-base font-black text-slate-900">
                    {title}
                  </Text>

                  <Text className="mt-1 text-sm font-semibold leading-5 text-slate-500">
                    {message}
                  </Text>
                </View>
              </View>

              <View className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                <View className="h-full w-2/3 rounded-full bg-blue-700" />
              </View>
            </>
          ) : null}

          {status === "ready" ? (
            <View className="items-center py-1">
              <View className="h-11 w-11 items-center justify-center rounded-full bg-green-100">
                <Text className="text-xl font-black text-green-700">✓</Text>
              </View>

              <Text className="mt-4 text-center text-lg font-black text-slate-900">
                {title}
              </Text>

              <Text className="mt-2 text-center text-sm font-semibold text-slate-500">
                {message}
              </Text>

              <TouchableOpacity
                activeOpacity={0.85}
                className="mt-5 rounded-full bg-blue-700 px-6 py-4"
                onPress={() => {}}
              >
                <Text className="text-center text-base font-black text-white">
                  Continue disabled for UI test
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {status === "error" ? (
            <View>
              <Text className="text-center text-lg font-black text-red-800">
                {title}
              </Text>

              <Text className="mt-3 text-center text-sm font-semibold leading-5 text-red-700">
                {errorMessage}
              </Text>

              <TouchableOpacity
                activeOpacity={0.85}
                className="mt-5 rounded-full bg-blue-700 px-5 py-4"
                onPress={() => {}}
              >
                <Text className="text-center text-base font-black text-white">
                  Continue disabled for UI test
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </View>

      <View className="pb-8">
        <Text className="text-center text-xs font-bold text-slate-400">
          Local-first fare checking
        </Text>
      </View>
    </View>
  );
}