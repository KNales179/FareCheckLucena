// app/index.tsx
import { useEffect, useState } from "react";
import { router } from "expo-router";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import {
  checkAndUpdateFareMatrix,
  loadFareMatrixFast,
} from "../services/fare/fareMatrixService";
import { prepareLucenaOfflineMap } from "../services/map/lucenaMapService";

export default function Index() {
  const [title, setTitle] = useState("Preparing FareCheck Lucena");
  const [message, setMessage] = useState("Starting app...");
  const [errorMessage, setErrorMessage] = useState("");
  const [canContinue, setCanContinue] = useState(false);

  const goToNextScreen = () => {
    router.replace("/onboarding" as any);
  };

  useEffect(() => {
    let isMounted = true;

    const prepareApp = async () => {
      try {
        setErrorMessage("");
        setCanContinue(false);

        setTitle("Loading fare matrix");
        setMessage("Checking saved official fare matrix...");

        const savedResult = await loadFareMatrixFast();

        if (!isMounted) return;

        setMessage(`Fare matrix v${savedResult.fareMatrix.version} loaded.`);

        try {
          setTitle("Checking fare updates");
          setMessage("Checking latest fare matrix from server...");

          const updateResult = await checkAndUpdateFareMatrix(
            savedResult.fareMatrix
          );

          if (!isMounted) return;

          if (updateResult.status === "updated") {
            setMessage(
              `Updated to fare matrix v${updateResult.fareMatrix.version}.`
            );
          } else {
            setMessage(
              `Fare matrix v${updateResult.fareMatrix.version} is ready.`
            );
          }
        } catch {
          if (!isMounted) return;

          setMessage("Using saved fare matrix offline.");
        }

        setTitle("Preparing Lucena map");
        setMessage("Checking offline map pack...");

        try {
          const mapResult = await prepareLucenaOfflineMap((downloadMessage) => {
            if (!isMounted) return;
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

          setMessage("Map preparation failed, but saved data may still work.");
        }

        setTitle("Ready");
        setMessage("Opening FareCheck Lucena...");

        setTimeout(() => {
          if (isMounted) {
            goToNextScreen();
          }
        }, 700);
      } catch (error: any) {
        if (!isMounted) return;

        setTitle("Preparation needed");
        setMessage("");
        setErrorMessage(
          error?.message ||
            "No saved fare matrix found. Open the app once with internet."
        );
        setCanContinue(true);
      }
    };

    prepareApp();

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.logoCircle}>
        <Text style={styles.logoText}>₱</Text>
      </View>

      <Text style={styles.appName}>FareCheck Lucena</Text>
      <Text style={styles.subtitle}>
        Lucena Tricycle Fare Estimation System
      </Text>

      <View style={styles.card}>
        {!errorMessage ? (
          <>
            <ActivityIndicator size="large" color="#0F4CA8" />
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.message}>{message}</Text>
          </>
        ) : (
          <>
            <Text style={styles.errorTitle}>{title}</Text>
            <Text style={styles.errorMessage}>{errorMessage}</Text>

            {canContinue ? (
              <TouchableOpacity style={styles.button} onPress={goToNextScreen}>
                <Text style={styles.buttonText}>Continue</Text>
              </TouchableOpacity>
            ) : null}
          </>
        )}
      </View>

      <Text style={styles.footerText}>Local-first fare checking</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  logoCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: "#0F4CA8",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  logoText: {
    color: "#FFFFFF",
    fontSize: 42,
    fontWeight: "900",
  },
  appName: {
    fontSize: 26,
    fontWeight: "900",
    color: "#0F172A",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#64748B",
    textAlign: "center",
    marginTop: 6,
    marginBottom: 28,
  },
  card: {
    width: "100%",
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0F172A",
    marginTop: 18,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    fontWeight: "600",
    color: "#64748B",
    marginTop: 8,
    textAlign: "center",
    lineHeight: 20,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#991B1B",
    textAlign: "center",
  },
  errorMessage: {
    fontSize: 14,
    fontWeight: "600",
    color: "#7F1D1D",
    marginTop: 10,
    textAlign: "center",
    lineHeight: 20,
  },
  button: {
    marginTop: 18,
    backgroundColor: "#0F4CA8",
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 999,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
  },
  footerText: {
    position: "absolute",
    bottom: 34,
    fontSize: 12,
    fontWeight: "700",
    color: "#94A3B8",
  },
});