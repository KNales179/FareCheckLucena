//app/map/index.tsx
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import AppButton from "../../components/common/AppButton";
import ScreenContainer from "../../components/common/ScreenContainer";
import {
  FareMatrixLoadSource,
  FareMatrixSyncStatus,
  checkAndUpdateFareMatrix,
  loadFareMatrixFast,
} from "../../services/fare/fareMatrixService";
import {
  LucenaMapStatus,
  prepareLucenaOfflineMap,
} from "../../services/map/lucenaMapService";
import { FareMatrix } from "../../types/fare";
import { Camera, Map } from "@maplibre/maplibre-react-native";

const LUCENA_CENTER: [number, number] = [121.623, 13.941];

const DEVELOPMENT_MAP_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm",
      type: "raster",
      source: "osm",
    },
  ],
} as any;

export default function MapScreen() {
  const [fareMatrix, setFareMatrix] = useState<FareMatrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fareMatrixSource, setFareMatrixSource] =
  useState<FareMatrixLoadSource | null>(null);

  const [syncStatus, setSyncStatus] = useState<FareMatrixSyncStatus>("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [mapStatus, setMapStatus] = useState<LucenaMapStatus>("idle");
  const [mapMessage, setMapMessage] = useState("");

  const prepareMap = async () => {
    setMapStatus("checking");
    setMapMessage("Checking Lucena offline map...");

    const result = await prepareLucenaOfflineMap((message) => {
      setMapStatus("downloading");
      setMapMessage(message);
    });

    setMapStatus(result.status);
    setMapMessage(result.message);
  };

  const loadFareMatrix = async () => {
    try {
      setErrorMessage("");
      setSyncMessage("");

      const result = await loadFareMatrixFast();

      setFareMatrix(result.fareMatrix);
      setFareMatrixSource(result.source);
      setLoading(false);
      setRefreshing(false);

      setSyncStatus("checking");
      setSyncMessage("Checking for fare matrix updates...");

      const updateResult = await checkAndUpdateFareMatrix(result.fareMatrix);

      setFareMatrix(updateResult.fareMatrix);
      setFareMatrixSource(
        updateResult.status === "updated" ? "online" : result.source
      );
      setSyncStatus(updateResult.status);
      setSyncMessage(updateResult.message);
    } catch (error: any) {
      setFareMatrix(null);
      setFareMatrixSource(null);
      setSyncStatus("failed");
      setSyncMessage("");
      setErrorMessage(
        error.message ||
          "No saved fare matrix found. Open the app once with internet."
      );
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadFareMatrix();
    prepareMap();
  }, []);

  return (
    <ScreenContainer>
      <View style={styles.statusBar}>
        <View>
          <Text style={styles.appName}>FareCheck Lucena</Text>
          <Text style={styles.status}>
            {fareMatrix
              ? fareMatrixSource === "cache"
                ? `Saved Matrix v${fareMatrix.version}`
                : `Online Mode • Matrix v${fareMatrix.version}`
              : "Checking fare matrix..."}
          </Text>
        </View>
      </View>

      <View style={styles.map}>
        <Map
          style={styles.mapLibre}
          mapStyle={DEVELOPMENT_MAP_STYLE}
          compass
          scaleBar
        >
          <Camera
            initialViewState={{
              center: LUCENA_CENTER,
              zoom: 13,
            }}
            minZoom={11}
            maxZoom={18}
          />
        </Map>

        <View style={styles.mapBadge}>
          <Text style={styles.mapBadgeText}>Lucena Map Preview</Text>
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
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadFareMatrix();
            }}
          />
        }
      >
        <Text style={styles.sheetTitle}>Calculate Fare</Text>

        {loading && (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0F4CA8" />
            <Text style={styles.loadingText}>Loading official fare matrix...</Text>
          </View>
        )}

        {!loading && syncMessage ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>{syncMessage}</Text>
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
                loadFareMatrix();
              }}
            />
          </View>
        ) : null}

        {!loading && fareMatrix ? (
          <>
            <View style={styles.matrixCard}>
              <Text style={styles.matrixTitle}>Official Fare Matrix</Text>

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

            <View style={styles.inputBox}>
              <Text style={styles.label}>Point A</Text>
              <Text style={styles.placeholder}>Route input coming next</Text>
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
  mapText: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
    textAlign: "center",
  },
  mapSubText: {
    fontSize: 14,
    color: "#475569",
    marginTop: 6,
    textAlign: "center",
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
  matrixCard: {
    borderRadius: 20,
    backgroundColor: "#F8FAFC",
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  matrixTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 4,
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

  noticeCard: {
    borderRadius: 16,
    backgroundColor: "#EFF6FF",
    padding: 14,
    borderWidth: 1,
    borderColor: "#BFDBFE",
  },
  noticeText: {
    color: "#1E3A8A",
    fontSize: 13,
    fontWeight: "700",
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
});