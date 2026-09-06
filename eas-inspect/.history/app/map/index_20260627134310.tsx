// app/map/index.tsx
import { Camera, GeoJSONSource, Layer, Map } from "@maplibre/maplibre-react-native";
import * as Location from "expo-location";
import { useEffect, useMemo, useState } from "react";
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

type SelectedPoint = {
  lng: number;
  lat: number;
  barangayName: string | null;
  isInsideLucena: boolean;
  source: "map-tap" | "gps";
};

export default function MapScreen() {
  const [fareMatrix, setFareMatrix] = useState<FareMatrix | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [mapMessage, setMapMessage] = useState("");
  const [mapStyleUrl, setMapStyleUrl] = useState<string | null>(null);

  const [showFareInfo, setShowFareInfo] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<SelectedPoint | null>(
    null
  );
  const [gpsLoading, setGpsLoading] = useState(false);

  const mapStyle = mapStyleUrl || EMPTY_STYLE;

  const selectedPointGeoJson = useMemo(() => {
    if (!selectedPoint) return null;

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            inside: selectedPoint.isInsideLucena,
          },
          geometry: {
            type: "Point",
            coordinates: [selectedPoint.lng, selectedPoint.lat],
          },
        },
      ],
    } as any;
  }, [selectedPoint]);

  const hideMapMessageSoon = (delay = 1200) => {
    setTimeout(() => {
      setMapMessage("");
    }, delay);
  };

  const resolveBarangay = (
    lng: number,
    lat: number,
    source: "map-tap" | "gps"
  ) => {
    const hit = findLucenaBarangayByPoint(lng, lat);

    setSelectedPoint({
      lng,
      lat,
      barangayName: hit?.barangayName || null,
      isInsideLucena: !!hit,
      source,
    });
  };

  const handleMapPress = (event: any) => {
    const coordinates = event?.geometry?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length < 2) return;

    const [lng, lat] = coordinates;

    if (typeof lng !== "number" || typeof lat !== "number") return;

    resolveBarangay(lng, lat, "map-tap");
  };

  const useCurrentGpsLocation = async () => {
    try {
      setGpsLoading(true);

      const permission = await Location.requestForegroundPermissionsAsync();

      if (permission.status !== "granted") {
        setSelectedPoint({
          lng: 0,
          lat: 0,
          barangayName: null,
          isInsideLucena: false,
          source: "gps",
        });
        return;
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      resolveBarangay(location.coords.longitude, location.coords.latitude, "gps");
    } catch {
      setSelectedPoint({
        lng: 0,
        lat: 0,
        barangayName: null,
        isInsideLucena: false,
        source: "gps",
      });
    } finally {
      setGpsLoading(false);
    }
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

    await Promise.all([loadFareMatrix(), prepareMap()]);

    setRefreshing(false);
  };

  useEffect(() => {
    refreshAll();
  }, []);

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

          {selectedPointGeoJson ? (
            <GeoJSONSource id="selectedPointSource" data={selectedPointGeoJson}>
              <Layer
                id="selectedPointCircle"
                type="circle"
                source="selectedPointSource"
                paint={{
                  "circle-radius": 8,
                  "circle-color": selectedPoint?.isInsideLucena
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

        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.gpsButton}
          onPress={useCurrentGpsLocation}
          disabled={gpsLoading}
        >
          <Text style={styles.gpsButtonText}>{gpsLoading ? "..." : "GPS"}</Text>
        </TouchableOpacity>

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

        {selectedPoint ? (
          <View
            style={[
              styles.locationCard,
              selectedPoint.isInsideLucena
                ? styles.locationCardInside
                : styles.locationCardOutside,
            ]}
          >
            <Text style={styles.locationLabel}>
              {selectedPoint.source === "gps"
                ? "Current GPS Location"
                : "Selected Map Location"}
            </Text>

            <Text
              style={[
                styles.locationValue,
                !selectedPoint.isInsideLucena && styles.locationValueError,
              ]}
            >
              {selectedPoint.isInsideLucena
                ? selectedPoint.barangayName
                : "Outside Lucena boundary"}
            </Text>
          </View>
        ) : null}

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

            <View style={styles.inputBox}>
              <Text style={styles.label}>Point A</Text>
              <Text style={styles.placeholder}>Tap map or use GPS</Text>
            </View>

            <View style={styles.inputBox}>
              <Text style={styles.label}>Point B</Text>
              <Text style={styles.placeholder}>Route input coming next</Text>
            </View>

            <View style={styles.discountRow}>
              <Text style={styles.discountText}>Discount</Text>
              <Text style={styles.discountValue}>No</Text>
            </View>

            <AppButton title="Generate Fare" onPress={() => {}} disabled />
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
  gpsButton: {
    position: "absolute",
    top: 14,
    right: 14,
    backgroundColor: "rgba(15, 76, 168, 0.92)",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  gpsButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "900",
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

  locationCard: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
  },
  locationCardInside: {
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
  },
  locationCardOutside: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },
  locationLabel: {
    fontSize: 12,
    color: "#64748B",
    fontWeight: "700",
  },
  locationValue: {
    marginTop: 3,
    fontSize: 15,
    color: "#0F172A",
    fontWeight: "900",
  },
  locationValueError: {
    color: "#991B1B",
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