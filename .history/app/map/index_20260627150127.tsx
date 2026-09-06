// app/map/index.tsx
import { Camera, GeoJSONSource, Layer, Map } from "@maplibre/maplibre-react-native";
import * as Location from "expo-location";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import AppButton from "../../components/common/AppButton";
import ScreenContainer from "../../components/common/ScreenContainer";
import {
  checkAndUpdateFareMatrix,
  loadFareMatrixFast,
} from "../../services/fare/fareMatrixService";
import {
  getSavedStartupLocation,
  saveAvailableStartupLocationFromCoords,
} from "../../services/location/locationService";
import { prepareLucenaOfflineMap } from "../../services/map/lucenaMapService";
import { FareMatrix } from "../../types/fare";
import { findLucenaBarangayByPoint } from "../../utils/geo/lucenaBarangayDetector";

const LUCENA_CENTER: [number, number] = [121.617, 13.931];

const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [
    {
      id: "background",
      type: "background",
      paint: {
        "background-color": "#DCEBDF",
      },
    },
  ],
} as any;

type RoutePoint = {
  lng: number;
  lat: number;
  barangayName: string | null;
  isInsideLucena: boolean;
  source: "startup-gps" | "live-gps" | "map-tap";
  locked: boolean;
};

export default function MapScreen() {
  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);

  const [fareMatrix, setFareMatrix] = useState<FareMatrix | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [mapMessage, setMapMessage] = useState("");
  const [mapStyleUrl, setMapStyleUrl] = useState<string | null>(null);

  const [showFareInfo, setShowFareInfo] = useState(false);
  const [pointA, setPointA] = useState<RoutePoint | null>(null);
  const [locationAvailable, setLocationAvailable] = useState(false);
  const [fareLocked, setFareLocked] = useState(false);

  const mapStyle = mapStyleUrl || EMPTY_STYLE;

  const pointAGeoJson = useMemo(() => {
    if (!pointA) return null;

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            inside: pointA.isInsideLucena,
          },
          geometry: {
            type: "Point",
            coordinates: [pointA.lng, pointA.lat],
          },
        },
      ],
    } as any;
  }, [pointA]);

  const hideMapMessageSoon = (delay = 1200) => {
    setTimeout(() => {
      setMapMessage("");
    }, delay);
  };

  const setPointAFromCoords = (
    lng: number,
    lat: number,
    source: RoutePoint["source"],
    locked = true
  ) => {
    const hit = findLucenaBarangayByPoint(lng, lat);

    console.log("[FareCheck Map GPS] Point A update:", {
      lng,
      lat,
      source,
      barangay: hit?.barangayName || null,
      insideLucena: !!hit,
    });

    setPointA({
      lng,
      lat,
      barangayName: hit?.barangayName || null,
      isInsideLucena: !!hit,
      source,
      locked,
    });

    setLocationAvailable(true);
  };

  const loadStartupLocationAsPointA = async () => {
    const savedLocation = await getSavedStartupLocation();

    console.log("[FareCheck Map] Saved startup location in map:", savedLocation);

    if (
      savedLocation?.status === "available" &&
      typeof savedLocation.lng === "number" &&
      typeof savedLocation.lat === "number"
    ) {
      setPointAFromCoords(
        savedLocation.lng,
        savedLocation.lat,
        "startup-gps",
        true
      );

      return;
    }

    setLocationAvailable(false);
  };

  const stopLiveGpsWatcher = () => {
    if (locationWatcherRef.current) {
      console.log("[FareCheck Map GPS] Stopping live GPS watcher");
      locationWatcherRef.current.remove();
      locationWatcherRef.current = null;
    }
  };

  const startLiveGpsWatcher = async () => {
    try {
      if (fareLocked) {
        console.log("[FareCheck Map GPS] Not starting watcher, fare is locked");
        return;
      }

      if (locationWatcherRef.current) {
        console.log("[FareCheck Map GPS] Watcher already running");
        return;
      }

      console.log("[FareCheck Map GPS] Starting live GPS watcher");

      const permission = await Location.getForegroundPermissionsAsync();

      console.log("[FareCheck Map GPS] Permission check:", permission);

      if (permission.status !== "granted") {
        setLocationAvailable(false);
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();

      console.log("[FareCheck Map GPS] Services enabled:", servicesEnabled);

      if (!servicesEnabled) {
        setLocationAvailable(false);
        return;
      }

      locationWatcherRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 15000,
          distanceInterval: 20,
        },
        async (location) => {
          if (fareLocked) return;

          const lng = location.coords.longitude;
          const lat = location.coords.latitude;

          console.log("[FareCheck Map GPS] Live GPS received:", {
            lng,
            lat,
            accuracy: location.coords.accuracy,
          });

          setPointAFromCoords(lng, lat, "live-gps", true);

          await saveAvailableStartupLocationFromCoords(lng, lat);
        }
      );
    } catch (error: any) {
      console.log("[FareCheck Map GPS] Failed to start watcher:", {
        message: error?.message,
        error,
      });

      setLocationAvailable(false);
    }
  };

  const handleMapPress = (event: any) => {
    if (pointA?.locked) {
      return;
    }

    const coordinates = event?.geometry?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length < 2) return;

    const [lng, lat] = coordinates;

    if (typeof lng !== "number" || typeof lat !== "number") return;

    setPointAFromCoords(lng, lat, "map-tap", false);
  };

  const handleGenerateFare = () => {
    setFareLocked(true);
    stopLiveGpsWatcher();

    console.log("[FareCheck Map GPS] Generate Fare clicked, GPS watcher stopped");
  };

  const loadFareMatrix = async () => {
    try {
      setErrorMessage("");

      const result = await loadFareMatrixFast();

      setFareMatrix(result.fareMatrix);

      const updateResult = await checkAndUpdateFareMatrix(result.fareMatrix);

      setFareMatrix(updateResult.fareMatrix);
    } catch (error: any) {
      setFareMatrix(null);
      setErrorMessage(
        error?.message ||
          "No fare matrix available from saved, embedded, or online data."
      );
    } finally {
      setLoading(false);
    }
  };

  const prepareMap = async () => {
    try {
      const result = await prepareLucenaOfflineMap((message) => {
        if (message.includes("100%")) {
          setMapMessage("Lucena map saved.");
          hideMapMessageSoon();
          return;
        }

        setMapMessage(message);
      });

      setMapStyleUrl(result.styleUrl);

      if (result.status === "ready") {
        setMapMessage("Lucena map saved.");
        hideMapMessageSoon();
        return;
      }

      if (
        result.status === "already-ready" ||
        result.status === "not-configured" ||
        result.status === "failed"
      ) {
        setMapMessage("");
      }
    } catch {
      setMapMessage("");
    }
  };

  const refreshAll = async () => {
    setRefreshing(true);

    await Promise.all([
      loadFareMatrix(),
      prepareMap(),
      loadStartupLocationAsPointA(),
    ]);

    await startLiveGpsWatcher();

    setRefreshing(false);
  };

  useEffect(() => {
    refreshAll();

    return () => {
      stopLiveGpsWatcher();
    };
  }, []);

  useEffect(() => {
    if (fareLocked) {
      stopLiveGpsWatcher();
    }
  }, [fareLocked]);

  return (
    <ScreenContainer>
      <View style={styles.statusBar}>
        <View>
          <Text style={styles.appName}>FareCheck Lucena</Text>
          <Text style={styles.status}>
            {fareMatrix
              ? `Official Matrix v${fareMatrix.version}`
              : "Checking fare matrix..."}
          </Text>
        </View>
      </View>

      <View style={styles.map}>
        <Map
          style={styles.mapLibre}
          mapStyle={mapStyle}
          compass
          scaleBar
          onPress={handleMapPress}
        >
          <Camera
            initialViewState={{
              center: LUCENA_CENTER,
              zoom: 14,
            }}
            minZoom={11}
            maxZoom={18}
          />

          {pointAGeoJson ? (
            <GeoJSONSource id="pointASource" data={pointAGeoJson}>
              <Layer
                id="pointACircle"
                type="circle"
                source="pointASource"
                paint={{
                  "circle-radius": 8,
                  "circle-color": pointA?.isInsideLucena
                    ? "#0F4CA8"
                    : "#DC2626",
                  "circle-stroke-width": 3,
                  "circle-stroke-color": "#FFFFFF",
                }}
              />
            </GeoJSONSource>
          ) : null}
        </Map>

        <View style={styles.mapBadge}>
          <Text style={styles.mapBadgeText}>Lucena Map</Text>
        </View>

        {mapMessage ? (
          <View style={styles.mapDownloadBadge}>
            <Text style={styles.mapDownloadText}>{mapMessage}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView
        style={styles.sheet}
        contentContainerStyle={styles.sheetContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refreshAll} />
        }
      >
        <Text style={styles.sheetTitle}>Calculate Fare</Text>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0F4CA8" />
            <Text style={styles.loadingText}>
              Loading official fare matrix...
            </Text>
          </View>
        ) : null}

        {!loading && errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Fare matrix unavailable</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>

            <AppButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                refreshAll();
              }}
            />
          </View>
        ) : null}

        {!loading && fareMatrix ? (
          <>
            <View style={styles.compactMatrixCard}>
              <View style={styles.compactMatrixTextBox}>
                <Text style={styles.compactMatrixTitle}>
                  Fare Matrix v{fareMatrix.version}
                </Text>
                <Text style={styles.compactMatrixSub}>
                  ₱{fareMatrix.baseFare} base • {fareMatrix.includedKm} km
                  included • ₱{fareMatrix.perKm}/km after
                </Text>
              </View>

              <TouchableOpacity
                style={styles.infoButton}
                onPress={() => setShowFareInfo(true)}
              >
                <Text style={styles.infoButtonText}>i</Text>
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.inputBox,
                pointA && !pointA.isInsideLucena && styles.inputBoxError,
              ]}
            >
              <Text style={styles.label}>Point A</Text>

              <Text
                style={[
                  styles.placeholder,
                  pointA && !pointA.isInsideLucena && styles.placeholderError,
                ]}
              >
                {pointA
                  ? pointA.isInsideLucena
                    ? `${pointA.barangayName} • ${
                        pointA.source === "live-gps"
                          ? "GPS live"
                          : pointA.source === "startup-gps"
                          ? "GPS saved"
                          : "Map selected"
                      }`
                    : "Outside Lucena boundary"
                  : locationAvailable
                  ? "Getting location..."
                  : "Location unavailable • Use location later"}
              </Text>
            </View>

            <View style={styles.inputBox}>
              <Text style={styles.label}>Point B</Text>
              <Text style={styles.placeholder}>Route input coming next</Text>
            </View>

            <View style={styles.discountRow}>
              <Text style={styles.discountText}>Discount</Text>
              <Text style={styles.discountValue}>No</Text>
            </View>

            <AppButton
              title="Generate Fare"
              onPress={handleGenerateFare}
              disabled
            />
          </>
        ) : null}
      </ScrollView>

      {fareMatrix ? (
        <Modal
          visible={showFareInfo}
          transparent
          animationType="fade"
          onRequestClose={() => setShowFareInfo(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Official Fare Matrix</Text>

                <TouchableOpacity
                  style={styles.modalClose}
                  onPress={() => setShowFareInfo(false)}
                >
                  <Text style={styles.modalCloseText}>×</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.row}>
                <Text style={styles.rowLabel}>Base Fare</Text>
                <Text style={styles.rowValue}>₱{fareMatrix.baseFare}</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.rowLabel}>Included KM</Text>
                <Text style={styles.rowValue}>{fareMatrix.includedKm} km</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.rowLabel}>Additional Fare / KM</Text>
                <Text style={styles.rowValue}>₱{fareMatrix.perKm}</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.rowLabel}>Discount</Text>
                <Text style={styles.rowValue}>
                  {fareMatrix.discountPercent}%
                </Text>
              </View>

              <Text style={styles.sourceText}>{fareMatrix.source}</Text>
            </View>
          </View>
        </Modal>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  statusBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  appName: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
  },
  status: {
    fontSize: 13,
    color: "#64748B",
    marginTop: 2,
  },

  map: {
    flex: 1,
    backgroundColor: "#DCEBDF",
    position: "relative",
    overflow: "hidden",
  },
  mapLibre: {
    flex: 1,
  },
  mapBadge: {
    position: "absolute",
    top: 14,
    left: 14,
    backgroundColor: "rgba(15, 23, 42, 0.82)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  mapBadgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  mapDownloadBadge: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 14,
    backgroundColor: "rgba(15, 23, 42, 0.86)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  mapDownloadText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },

  sheet: {
    maxHeight: 430,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  sheetContent: {
    padding: 20,
    gap: 14,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
  },

  loadingCard: {
    borderRadius: 18,
    backgroundColor: "#F8FAFC",
    padding: 18,
    alignItems: "center",
    gap: 10,
  },
  loadingText: {
    color: "#475569",
    fontWeight: "600",
  },

  errorCard: {
    borderRadius: 18,
    backgroundColor: "#FEF2F2",
    padding: 16,
    gap: 12,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#991B1B",
  },
  errorText: {
    color: "#7F1D1D",
    fontSize: 14,
    lineHeight: 20,
  },

  compactMatrixCard: {
    borderRadius: 18,
    backgroundColor: "#F8FAFC",
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  compactMatrixTextBox: {
    flex: 1,
  },
  compactMatrixTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#0F172A",
  },
  compactMatrixSub: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
    marginTop: 3,
    lineHeight: 17,
  },
  infoButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#0F4CA8",
    alignItems: "center",
    justifyContent: "center",
  },
  infoButtonText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "900",
  },

  inputBox: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 16,
    padding: 14,
  },
  inputBoxError: {
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
  },
  label: {
    fontSize: 13,
    color: "#64748B",
    marginBottom: 4,
  },
  placeholder: {
    fontSize: 16,
    color: "#0F172A",
    fontWeight: "600",
  },
  placeholderError: {
    color: "#991B1B",
  },
  discountRow: {
    height: 48,
    borderRadius: 16,
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  discountText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
  },
  discountValue: {
    fontSize: 15,
    fontWeight: "800",
    color: "#DC2626",
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0F172A",
  },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCloseText: {
    color: "#0F172A",
    fontSize: 24,
    fontWeight: "800",
    lineHeight: 26,
  },

  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  rowLabel: {
    color: "#475569",
    fontWeight: "600",
  },
  rowValue: {
    color: "#0F172A",
    fontWeight: "900",
  },
  sourceText: {
    marginTop: 8,
    color: "#64748B",
    fontSize: 12,
    fontWeight: "600",
  },
});