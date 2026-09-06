// app/map/index.tsx
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
} from "@maplibre/maplibre-react-native";
import * as Location from "expo-location";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import {
  formatLucenaPlaceSubtitle,
  searchLucenaPlaces,
} from "../../services/places/placeSearchService";
import { FareMatrix } from "../../types/fare";
import type { LucenaPlace, LucenaPlaceSearchResult } from "../../types/place";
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

type RoutePointSource =
  | "startup-gps"
  | "live-gps"
  | "refresh-gps"
  | "map-tap"
  | "place-search";

type RoutePoint = {
  lng: number;
  lat: number;
  barangayName: string | null;
  isInsideLucena: boolean;
  source: RoutePointSource;
  label: string;
  detail: string;
};

type PointTarget = "from" | "to";

type PendingMapPoint = {
  lng: number;
  lat: number;
  barangayName: string | null;
  isInsideLucena: boolean;
};

function getPointSourceLabel(source: RoutePointSource) {
  switch (source) {
    case "startup-gps":
      return "GPS saved";
    case "live-gps":
      return "GPS live";
    case "refresh-gps":
      return "GPS refreshed";
    case "map-tap":
      return "Map selected";
    case "place-search":
      return "Search selected";
    default:
      return "Selected";
  }
}

function buildRoutePointFromCoords(
  lng: number,
  lat: number,
  source: RoutePointSource,
  fallbackLabel: string
): RoutePoint {
  const hit = findLucenaBarangayByPoint(lng, lat);
  const barangayName = hit?.barangayName || null;

  return {
    lng,
    lat,
    barangayName,
    isInsideLucena: !!hit,
    source,
    label: barangayName || fallbackLabel,
    detail: hit ? getPointSourceLabel(source) : "Outside Lucena boundary",
  };
}

function buildRoutePointFromPlace(place: LucenaPlace): RoutePoint {
  const lng = Number(place.lng);
  const lat = Number(place.lat);
  const hit = findLucenaBarangayByPoint(lng, lat);
  const barangayName = hit?.barangayName || place.barangay || null;

  return {
    lng,
    lat,
    barangayName,
    isInsideLucena: !!hit,
    source: "place-search",
    label: place.name,
    detail: place.barangay
      ? `${formatLucenaPlaceSubtitle(place)}`
      : getPointSourceLabel("place-search"),
  };
}

export default function MapScreen() {
  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);

  const [fareMatrix, setFareMatrix] = useState<FareMatrix | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [mapMessage, setMapMessage] = useState("");
  const [mapStyleUrl, setMapStyleUrl] = useState<string | null>(null);

  const [showFareInfo, setShowFareInfo] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);

  const [activeSearchTarget, setActiveSearchTarget] =
    useState<PointTarget>("to");
  const [searchQuery, setSearchQuery] = useState("");

  const [fromPoint, setFromPoint] = useState<RoutePoint | null>(null);
  const [toPoint, setToPoint] = useState<RoutePoint | null>(null);

  const [gpsAvailable, setGpsAvailable] = useState(false);
  const [gpsRefreshing, setGpsRefreshing] = useState(false);

  const [fareLocked, setFareLocked] = useState(false);
  const [pendingMapPoint, setPendingMapPoint] =
    useState<PendingMapPoint | null>(null);

  const mapStyle = mapStyleUrl || EMPTY_STYLE;

  const canGenerateFare =
    !!fareMatrix &&
    !!fromPoint &&
    !!toPoint &&
    fromPoint.isInsideLucena &&
    toPoint.isInsideLucena;

  const searchResults = useMemo(() => {
    return searchLucenaPlaces(searchQuery, 25);
  }, [searchQuery]);

  const fromGeoJson = useMemo(() => {
    if (!fromPoint) return null;

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            kind: "from",
            inside: fromPoint.isInsideLucena,
          },
          geometry: {
            type: "Point",
            coordinates: [fromPoint.lng, fromPoint.lat],
          },
        },
      ],
    } as any;
  }, [fromPoint]);

  const toGeoJson = useMemo(() => {
    if (!toPoint) return null;

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            kind: "to",
            inside: toPoint.isInsideLucena,
          },
          geometry: {
            type: "Point",
            coordinates: [toPoint.lng, toPoint.lat],
          },
        },
      ],
    } as any;
  }, [toPoint]);

  const hideMapMessageSoon = (delay = 1500) => {
    setTimeout(() => {
      setMapMessage("");
    }, delay);
  };

  const showTemporaryMapMessage = (message: string, delay = 1600) => {
    setMapMessage(message);
    hideMapMessageSoon(delay);
  };

  const setFromFromCoords = (
    lng: number,
    lat: number,
    source: RoutePointSource
  ) => {
    const nextPoint = buildRoutePointFromCoords(lng, lat, source, "From");

    console.log("[FareCheck Map] From update:", {
      lng,
      lat,
      source,
      barangay: nextPoint.barangayName,
      insideLucena: nextPoint.isInsideLucena,
    });

    setFromPoint(nextPoint);

    if (
      source === "startup-gps" ||
      source === "live-gps" ||
      source === "refresh-gps"
    ) {
      setGpsAvailable(true);
    }
  };

  const setToFromCoords = (
    lng: number,
    lat: number,
    source: RoutePointSource
  ) => {
    const nextPoint = buildRoutePointFromCoords(lng, lat, source, "To");

    console.log("[FareCheck Map] To update:", {
      lng,
      lat,
      source,
      barangay: nextPoint.barangayName,
      insideLucena: nextPoint.isInsideLucena,
    });

    setToPoint(nextPoint);
  };

  const setPointFromPlace = (target: PointTarget, place: LucenaPlace) => {
    const nextPoint = buildRoutePointFromPlace(place);

    console.log("[FareCheck Map] Place selected:", {
      target,
      name: place.name,
      lng: nextPoint.lng,
      lat: nextPoint.lat,
      barangay: nextPoint.barangayName,
      insideLucena: nextPoint.isInsideLucena,
    });

    if (target === "from") {
      setFromPoint(nextPoint);
    } else {
      setToPoint(nextPoint);
    }

    setShowSearchModal(false);
    setSearchQuery("");
  };

  const openSearch = (target: PointTarget) => {
    setActiveSearchTarget(target);
    setSearchQuery("");
    setShowSearchModal(true);
  };

  const loadStartupLocationAsFrom = async () => {
    const savedLocation = await getSavedStartupLocation();

    console.log("[FareCheck Map] Saved startup location in map:", savedLocation);

    if (
      savedLocation?.status === "available" &&
      typeof savedLocation.lng === "number" &&
      typeof savedLocation.lat === "number"
    ) {
      setFromFromCoords(
        savedLocation.lng,
        savedLocation.lat,
        "startup-gps"
      );

      return;
    }

    setGpsAvailable(false);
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
        setGpsAvailable(false);
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();

      console.log("[FareCheck Map GPS] Services enabled:", servicesEnabled);

      if (!servicesEnabled) {
        setGpsAvailable(false);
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

          setGpsAvailable(true);

          setFromPoint((current) => {
            if (
              current &&
              current.source !== "startup-gps" &&
              current.source !== "live-gps" &&
              current.source !== "refresh-gps"
            ) {
              return current;
            }

            const nextPoint = buildRoutePointFromCoords(
              lng,
              lat,
              "live-gps",
              "From"
            );

            console.log("[FareCheck Map GPS] From GPS live update:", {
              lng,
              lat,
              barangay: nextPoint.barangayName,
              insideLucena: nextPoint.isInsideLucena,
            });

            return nextPoint;
          });

          await saveAvailableStartupLocationFromCoords(lng, lat);
        }
      );
    } catch (error: any) {
      console.log("[FareCheck Map GPS] Failed to start watcher:", {
        message: error?.message,
        error,
      });

      setGpsAvailable(false);
    }
  };

  const refreshGpsNow = async () => {
    try {
      setGpsRefreshing(true);
      setMapMessage("Refreshing GPS...");

      const permission = await Location.requestForegroundPermissionsAsync();

      console.log("[FareCheck Map GPS] Refresh permission:", permission);

      if (permission.status !== "granted") {
        setGpsAvailable(false);
        showTemporaryMapMessage("Location permission not granted.");
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();

      console.log("[FareCheck Map GPS] Refresh services enabled:", servicesEnabled);

      if (!servicesEnabled) {
        setGpsAvailable(false);
        showTemporaryMapMessage("Turn on location services first.");
        return;
      }

      const location = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }),
        new Promise<never>((_, reject) => {
          setTimeout(() => {
            reject(new Error("GPS timeout"));
          }, 12000);
        }),
      ]);

      const lng = location.coords.longitude;
      const lat = location.coords.latitude;

      console.log("[FareCheck Map GPS] Refresh GPS received:", {
        lng,
        lat,
        accuracy: location.coords.accuracy,
      });

      setFromFromCoords(lng, lat, "refresh-gps");
      await saveAvailableStartupLocationFromCoords(lng, lat);

      setGpsAvailable(true);
      showTemporaryMapMessage("GPS location refreshed.");
      await startLiveGpsWatcher();
    } catch (error: any) {
      console.log("[FareCheck Map GPS] Refresh failed:", {
        message: error?.message,
        error,
      });

      setGpsAvailable(false);
      showTemporaryMapMessage("GPS unavailable. Search or tap map instead.");
    } finally {
      setGpsRefreshing(false);
    }
  };

  const usePendingMapPoint = (target: PointTarget) => {
    if (!pendingMapPoint) return;

    if (target === "from") {
      setFromFromCoords(pendingMapPoint.lng, pendingMapPoint.lat, "map-tap");
    } else {
      setToFromCoords(pendingMapPoint.lng, pendingMapPoint.lat, "map-tap");
    }

    setPendingMapPoint(null);
  };

  const handleMapPress = (event: any) => {
    const coordinates = event?.geometry?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length < 2) return;

    const [lng, lat] = coordinates;

    if (typeof lng !== "number" || typeof lat !== "number") return;

    const hit = findLucenaBarangayByPoint(lng, lat);
    const tappedPoint: PendingMapPoint = {
      lng,
      lat,
      barangayName: hit?.barangayName || null,
      isInsideLucena: !!hit,
    };

    console.log("[FareCheck Map] Map tapped:", tappedPoint);

    if (gpsAvailable && fromPoint) {
      setToFromCoords(lng, lat, "map-tap");
      return;
    }

    if (!fromPoint && toPoint) {
      setFromFromCoords(lng, lat, "map-tap");
      return;
    }

    if (fromPoint && !toPoint) {
      setToFromCoords(lng, lat, "map-tap");
      return;
    }

    setPendingMapPoint(tappedPoint);
  };

  const handleGenerateFare = () => {
    if (!canGenerateFare) return;

    setFareLocked(true);
    stopLiveGpsWatcher();

    console.log("[FareCheck Map] Generate Fare clicked, GPS watcher stopped", {
      fromPoint,
      toPoint,
    });

    showTemporaryMapMessage("Route calculation comes next.");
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
      loadStartupLocationAsFrom(),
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

          {fromGeoJson ? (
            <GeoJSONSource id="fromSource" data={fromGeoJson}>
              <Layer
                id="fromCircle"
                type="circle"
                source="fromSource"
                paint={{
                  "circle-radius": 8,
                  "circle-color": fromPoint?.isInsideLucena
                    ? "#0F4CA8"
                    : "#DC2626",
                  "circle-stroke-width": 3,
                  "circle-stroke-color": "#FFFFFF",
                }}
              />
            </GeoJSONSource>
          ) : null}

          {toGeoJson ? (
            <GeoJSONSource id="toSource" data={toGeoJson}>
              <Layer
                id="toCircle"
                type="circle"
                source="toSource"
                paint={{
                  "circle-radius": 8,
                  "circle-color": toPoint?.isInsideLucena
                    ? "#16A34A"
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
          <Text style={styles.mapBadgeSub}>
            {gpsAvailable && fromPoint
              ? "Tap map to set To"
              : "Tap map to set From or To"}
          </Text>
        </View>

        {mapMessage ? (
          <View style={styles.mapDownloadBadge}>
            <Text style={styles.mapDownloadText}>{mapMessage}</Text>
          </View>
        ) : null}

        {pendingMapPoint ? (
          <View style={styles.mapTapCard}>
            <Text style={styles.mapTapTitle}>Use selected map point?</Text>
            <Text
              style={[
                styles.mapTapSub,
                !pendingMapPoint.isInsideLucena && styles.mapTapSubError,
              ]}
            >
              {pendingMapPoint.isInsideLucena
                ? pendingMapPoint.barangayName
                : "Outside Lucena boundary"}
            </Text>

            <View style={styles.mapTapActions}>
              <TouchableOpacity
                style={styles.mapTapButton}
                onPress={() => usePendingMapPoint("from")}
              >
                <Text style={styles.mapTapButtonText}>Set as From</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.mapTapButton, styles.mapTapButtonGreen]}
                onPress={() => usePendingMapPoint("to")}
              >
                <Text style={styles.mapTapButtonText}>Set as To</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.mapTapCancel}
                onPress={() => setPendingMapPoint(null)}
              >
                <Text style={styles.mapTapCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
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
                fromPoint && !fromPoint.isInsideLucena && styles.inputBoxError,
              ]}
            >
              <View style={styles.inputHeader}>
                <Text style={styles.label}>From</Text>

                <TouchableOpacity
                  style={styles.smallAction}
                  onPress={refreshGpsNow}
                  disabled={gpsRefreshing}
                >
                  <Text style={styles.smallActionText}>
                    {gpsRefreshing ? "Refreshing..." : "Refresh GPS"}
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity onPress={() => openSearch("from")}>
                <Text
                  style={[
                    styles.placeholder,
                    fromPoint &&
                      !fromPoint.isInsideLucena &&
                      styles.placeholderError,
                  ]}
                >
                  {fromPoint
                    ? fromPoint.isInsideLucena
                      ? fromPoint.label
                      : "Outside Lucena boundary"
                    : gpsAvailable
                    ? "Getting GPS location..."
                    : "Search or tap map to set origin"}
                </Text>

                <Text
                  style={[
                    styles.pointSubText,
                    fromPoint &&
                      !fromPoint.isInsideLucena &&
                      styles.placeholderError,
                  ]}
                >
                  {fromPoint
                    ? fromPoint.detail
                    : "Use GPS, search, or tap the map"}
                </Text>
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.inputBox,
                toPoint && !toPoint.isInsideLucena && styles.inputBoxError,
              ]}
            >
              <View style={styles.inputHeader}>
                <Text style={styles.label}>To</Text>

                <TouchableOpacity
                  style={styles.smallActionGreen}
                  onPress={() => openSearch("to")}
                >
                  <Text style={styles.smallActionText}>Search</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity onPress={() => openSearch("to")}>
                <Text
                  style={[
                    styles.placeholder,
                    toPoint && !toPoint.isInsideLucena && styles.placeholderError,
                  ]}
                >
                  {toPoint
                    ? toPoint.isInsideLucena
                      ? toPoint.label
                      : "Outside Lucena boundary"
                    : "Search destination or tap map"}
                </Text>

                <Text
                  style={[
                    styles.pointSubText,
                    toPoint && !toPoint.isInsideLucena && styles.placeholderError,
                  ]}
                >
                  {toPoint
                    ? toPoint.detail
                    : "Destination is always searchable"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.discountRow}>
              <Text style={styles.discountText}>Discount</Text>
              <Text style={styles.discountValue}>No</Text>
            </View>

            {!canGenerateFare ? (
              <Text style={styles.validationText}>
                Select valid From and To points inside Lucena to continue.
              </Text>
            ) : null}

            <AppButton
              title="Generate Fare"
              onPress={handleGenerateFare}
              disabled={!canGenerateFare}
            />
          </>
        ) : null}
      </ScrollView>

      <Modal
        visible={showSearchModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSearchModal(false)}
      >
        <View style={styles.searchOverlay}>
          <View style={styles.searchCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  Search {activeSearchTarget === "from" ? "From" : "To"}
                </Text>
                <Text style={styles.searchHint}>
                  Offline Lucena places and barangays
                </Text>
              </View>

              <TouchableOpacity
                style={styles.modalClose}
                onPress={() => setShowSearchModal(false)}
              >
                <Text style={styles.modalCloseText}>×</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={
                activeSearchTarget === "from"
                  ? "Search origin..."
                  : "Search destination..."
              }
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
              autoFocus
            />

            <ScrollView
              style={styles.searchResults}
              keyboardShouldPersistTaps="handled"
            >
              {searchQuery.trim().length === 0 ? (
                <Text style={styles.emptySearchText}>
                  Try “Mayao”, “Iyam”, “SM”, “City Hall”, or “Terminal”.
                </Text>
              ) : null}

              {searchQuery.trim().length > 0 && searchResults.length === 0 ? (
                <Text style={styles.emptySearchText}>
                  No offline result found. Try a barangay or known landmark.
                </Text>
              ) : null}

              {searchResults.map((place: LucenaPlaceSearchResult) => (
                <TouchableOpacity
                  key={place.id}
                  style={styles.searchResultItem}
                  onPress={() => setPointFromPlace(activeSearchTarget, place)}
                >
                  <Text style={styles.searchResultName}>{place.name}</Text>
                  <Text style={styles.searchResultSub}>
                    {formatLucenaPlaceSubtitle(place)}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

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
    borderRadius: 14,
  },
  mapBadgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  mapBadgeSub: {
    color: "#CBD5E1",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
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

  mapTapCard: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  mapTapTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#0F172A",
  },
  mapTapSub: {
    fontSize: 13,
    fontWeight: "700",
    color: "#475569",
    marginTop: 3,
  },
  mapTapSubError: {
    color: "#991B1B",
  },
  mapTapActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
  },
  mapTapButton: {
    flex: 1,
    backgroundColor: "#0F4CA8",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  mapTapButtonGreen: {
    backgroundColor: "#16A34A",
  },
  mapTapButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "900",
  },
  mapTapCancel: {
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  mapTapCancelText: {
    color: "#64748B",
    fontSize: 12,
    fontWeight: "800",
  },

  sheet: {
    maxHeight: 500,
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
  inputHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    color: "#64748B",
    fontWeight: "800",
  },
  placeholder: {
    fontSize: 16,
    color: "#0F172A",
    fontWeight: "800",
  },
  placeholderError: {
    color: "#991B1B",
  },
  pointSubText: {
    fontSize: 12,
    color: "#64748B",
    fontWeight: "600",
    marginTop: 4,
  },
  smallAction: {
    backgroundColor: "#DBEAFE",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallActionGreen: {
    backgroundColor: "#DCFCE7",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallActionText: {
    color: "#0F172A",
    fontSize: 11,
    fontWeight: "900",
  },
  validationText: {
    color: "#B45309",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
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
    gap: 12,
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

  searchOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  searchCard: {
    maxHeight: "82%",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: "#FFFFFF",
    padding: 18,
  },
  searchHint: {
    color: "#64748B",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  searchInput: {
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 14,
    color: "#0F172A",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 10,
    marginBottom: 10,
  },
  searchResults: {
    maxHeight: 430,
  },
  searchResultItem: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  searchResultName: {
    color: "#0F172A",
    fontSize: 15,
    fontWeight: "900",
  },
  searchResultSub: {
    color: "#64748B",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 3,
  },
  emptySearchText: {
    color: "#64748B",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 20,
    paddingVertical: 16,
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