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
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

import AppButton from "../../components/common/AppButton";
import FareBreakdownCard from "../../components/fare/FareBreakdownCard";
import {
  calculateFare,
  type FareCalculationResult,
} from "../../services/fare/calculateFare";
import {
  calculateGraphHopperRoute,
  checkAndUpdateGraphHopperRoutingData,
} from "../../services/routing/graphhopperRouteService";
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
import type { RouteGeometry } from "../../types/route";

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
type SheetLevel = "compact" | "middle" | "expanded";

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
      ? formatLucenaPlaceSubtitle(place)
      : getPointSourceLabel("place-search"),
  };
}

function extractLngLatFromMapEvent(event: any): [number, number] | null {
  const possibleCoordinates =
    event?.nativeEvent?.lngLat ||
    event?.lngLat ||
    event?.geometry?.coordinates ||
    event?.coordinates ||
    event?.nativeEvent?.geometry?.coordinates ||
    event?.nativeEvent?.coordinates ||
    event?.features?.[0]?.geometry?.coordinates ||
    event?.nativeEvent?.features?.[0]?.geometry?.coordinates;

  if (!Array.isArray(possibleCoordinates) || possibleCoordinates.length < 2) {
    return null;
  }

  const lng = Number(possibleCoordinates[0]);
  const lat = Number(possibleCoordinates[1]);

  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return null;
  }

  return [lng, lat];
}

export default function MapScreen() {
  const { height } = useWindowDimensions();
  const androidStatusBarHeight =
    Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0;

  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);

  const [fareMatrix, setFareMatrix] = useState<FareMatrix | null>(null);
  const [isDiscounted, setIsDiscounted] = useState(false);

  const [showFareResult, setShowFareResult] = useState(false);
  const [fareResult, setFareResult] = useState<FareCalculationResult | null>(
    null
  );
  const [routeGeometry, setRouteGeometry] = useState<RouteGeometry | null>(null);
  const [routingLoading, setRoutingLoading] = useState(false);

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

  const [sheetLevel, setSheetLevel] = useState<SheetLevel>("middle");

  const mapStyle = mapStyleUrl || EMPTY_STYLE;

  const headerHeight = androidStatusBarHeight + 76;

  const sheetHeight = useMemo(() => {
    if (sheetLevel === "compact") return Math.round(height * 0.34);
    if (sheetLevel === "expanded") return Math.round(height * 0.66);
    return Math.round(height * 0.5);
  }, [height, sheetLevel]);

  const mapHeight = Math.max(210, height - headerHeight - sheetHeight);

  const canGenerateFare =
    !!fareMatrix &&
    !!fromPoint &&
    !!toPoint &&
    fromPoint.isInsideLucena &&
    toPoint.isInsideLucena;

  const searchResults = useMemo(() => {
    return searchLucenaPlaces(searchQuery, 30);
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

  const routeGeoJson = useMemo(() => {
    if (!routeGeometry || routeGeometry.coordinates.length < 2) return null;

    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            kind: "route",
          },
          geometry: routeGeometry,
        },
      ],
    } as any;
  }, [routeGeometry]);

  const sheetPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 8,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > 45) {
            setSheetLevel((current) => {
              if (current === "expanded") return "middle";
              return "compact";
            });
            return;
          }

          if (gesture.dy < -45) {
            setSheetLevel((current) => {
              if (current === "compact") return "middle";
              return "expanded";
            });
          }
        },
      }),
    []
  );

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
      setFromFromCoords(savedLocation.lng, savedLocation.lat, "startup-gps");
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

      console.log(
        "[FareCheck Map GPS] Refresh services enabled:",
        servicesEnabled
      );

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
    const coordinates = extractLngLatFromMapEvent(event);

    console.log("[FareCheck Map] Raw map press lngLat:", event?.nativeEvent?.lngLat);

    if (!coordinates) {
      showTemporaryMapMessage("Map tapped, but coordinates were unavailable.");
      return;
    }

    const [lng, lat] = coordinates;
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
      showTemporaryMapMessage("To location selected from map.");
      return;
    }

    if (!fromPoint && toPoint) {
      setFromFromCoords(lng, lat, "map-tap");
      showTemporaryMapMessage("From location selected from map.");
      return;
    }

    if (fromPoint && !toPoint) {
      setToFromCoords(lng, lat, "map-tap");
      showTemporaryMapMessage("To location selected from map.");
      return;
    }

    setPendingMapPoint(tappedPoint);
  };

  const handleGenerateFare = async () => {
    if (!canGenerateFare || !fromPoint || !toPoint || !fareMatrix) return;

    try {
      setFareLocked(true);
      setFareResult(null);
      setRouteGeometry(null);
      setRoutingLoading(true);

      stopLiveGpsWatcher();

      console.log("[FareCheck Map] Generate Fare clicked", {
        fromPoint,
        toPoint,
        isDiscounted,
      });

      const routeResult = await calculateGraphHopperRoute({
        from: {
          lat: fromPoint.lat,
          lng: fromPoint.lng,
        },
        to: {
          lat: toPoint.lat,
          lng: toPoint.lng,
        },
      });

      console.log("[FareCheck Map] GraphHopper route result:", routeResult);

      if (
        routeResult.status !== "ready" ||
        !routeResult.geometry ||
        routeResult.distanceKm <= 0
      ) {
        showTemporaryMapMessage(
          "Unable to calculate route. Please try another location.",
          3000
        );
        return;
      }

      const nextFareResult = calculateFare({
        fareMatrix,
        distanceKm: routeResult.distanceKm,
        isDiscounted,
        roundingMode: "ceil",
      });

      setRouteGeometry(routeResult.geometry);
      setFareResult(nextFareResult);
      setShowFareResult(true);
      setSheetLevel("middle");
    } catch (error: any) {
      console.log("[FareCheck Map] GraphHopper route failed:", {
        message: error?.message,
        error,
      });

      showTemporaryMapMessage(
        error?.message || "Route calculation failed. Please try again.",
        3000
      );
    } finally {
      setRoutingLoading(false);
    }
  };

  const handleGenerateAnotherFare = async () => {
    setFareLocked(false);
    setShowFareResult(false);
    setFareResult(null);
    setRouteGeometry(null);
    setPendingMapPoint(null);

    await startLiveGpsWatcher();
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
      checkAndUpdateGraphHopperRoutingData(),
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

  useEffect(() => {
    setFareLocked(false);
    setShowFareResult(false);
    setFareResult(null);
    setRouteGeometry(null);
  }, [fromPoint, toPoint, isDiscounted]);

  const renderRouteInput = (
    target: PointTarget,
    title: string,
    point: RoutePoint | null
  ) => {
    const isFrom = target === "from";
    const hasError = !!point && !point.isInsideLucena;

    const placeholderText = isFrom
      ? gpsAvailable
        ? "Getting GPS location..."
        : "Search origin or tap map"
      : "Search destination or tap map";

    return (
      <View
        className={`rounded-3xl border bg-white px-4 py-4 ${
          hasError ? "border-red-300 bg-red-50" : "border-slate-200"
        }`}
      >
        <View className="mb-2 flex-row items-center justify-between">
          <Text className="text-xs font-black uppercase tracking-widest text-slate-400">
            {title}
          </Text>

          {isFrom ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={refreshGpsNow}
              disabled={gpsRefreshing}
              className="rounded-full bg-blue-50 px-3 py-2"
            >
              <Text className="text-xs font-black text-blue-700">
                {gpsRefreshing ? "Refreshing..." : "Refresh GPS"}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => openSearch(target)}
              className="rounded-full bg-green-50 px-3 py-2"
            >
              <Text className="text-xs font-black text-green-700">Search</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity activeOpacity={0.8} onPress={() => openSearch(target)}>
          <Text
            className={`text-base ${
              point
                ? hasError
                  ? "font-black text-red-800"
                  : "font-black text-slate-950"
                : "font-bold text-slate-400"
            }`}
          >
            {point
              ? point.isInsideLucena
                ? point.label
                : "Outside Lucena boundary"
              : placeholderText}
          </Text>

          <Text
            className={`mt-1 text-xs font-bold ${
              hasError ? "text-red-700" : "text-slate-500"
            }`}
          >
            {point
              ? point.detail
              : isFrom
              ? "Use GPS, search, or tap the map"
              : "Choose a Lucena destination"}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View className="flex-1 bg-white">
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <View
        className="bg-white px-5 pb-3"
        style={{ paddingTop: androidStatusBarHeight + 10 }}
      >
        <Text className="text-2xl font-black text-slate-950">
          FareCheck Lucena
        </Text>
        <Text className="mt-1 text-sm font-bold text-slate-500">
          {fareMatrix
            ? `Official Matrix v${fareMatrix.version}`
            : "Checking fare matrix..."}
        </Text>
      </View>

      <View style={{ height: mapHeight }} className="relative bg-slate-100">
        <Map
          style={{ flex: 1 }}
          mapStyle={mapStyle}
          compass
          scaleBar
          onPress={handleMapPress}
          onLongPress={handleMapPress}
        >
          <Camera
            initialViewState={{
              center: LUCENA_CENTER,
              zoom: 14,
            }}
            minZoom={11}
            maxZoom={18}
          />

          {routeGeoJson ? (
            <GeoJSONSource id="routeSource" data={routeGeoJson}>
              <Layer
                id="routeLine"
                type="line"
                source="routeSource"
                paint={{
                  "line-color": "#0F4CA8",
                  "line-width": 5,
                  "line-opacity": 0.9,
                }}
                layout={{
                  "line-cap": "round",
                  "line-join": "round",
                }}
              />
            </GeoJSONSource>
          ) : null}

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

        <View
          pointerEvents="none"
          className="absolute left-4 top-4 rounded-2xl bg-slate-950/85 px-4 py-3"
        >
          <Text className="text-sm font-black text-white">Lucena Map</Text>
          <Text className="mt-1 text-xs font-bold text-slate-300">
            {gpsAvailable && fromPoint
              ? "Tap map to set To"
              : "Tap map to set From or To"}
          </Text>
        </View>

        {mapMessage ? (
          <View
            pointerEvents="none"
            className="absolute bottom-4 left-4 right-4 rounded-2xl bg-slate-950/90 px-4 py-3"
          >
            <Text className="text-xs font-bold text-white">{mapMessage}</Text>
          </View>
        ) : null}

        {pendingMapPoint ? (
          <View className="absolute bottom-4 left-4 right-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-lg">
            <Text className="text-base font-black text-slate-950">
              Use selected map point?
            </Text>

            <Text
              className={`mt-1 text-sm font-bold ${
                pendingMapPoint.isInsideLucena
                  ? "text-slate-500"
                  : "text-red-700"
              }`}
            >
              {pendingMapPoint.isInsideLucena
                ? pendingMapPoint.barangayName
                : "Outside Lucena boundary"}
            </Text>

            <View className="mt-4 flex-row items-center gap-2">
              <TouchableOpacity
                activeOpacity={0.85}
                className="flex-1 rounded-2xl bg-blue-700 py-3"
                onPress={() => usePendingMapPoint("from")}
              >
                <Text className="text-center text-xs font-black text-white">
                  Set as From
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                className="flex-1 rounded-2xl bg-green-600 py-3"
                onPress={() => usePendingMapPoint("to")}
              >
                <Text className="text-center text-xs font-black text-white">
                  Set as To
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                className="rounded-2xl bg-slate-100 px-4 py-3"
                onPress={() => setPendingMapPoint(null)}
              >
                <Text className="text-xs font-black text-slate-500">
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>

      <View
        style={{ height: sheetHeight }}
        className="rounded-t-[32px] bg-white"
      >
        <View
          {...sheetPanResponder.panHandlers}
          className="items-center px-5 pt-3"
        >
          <View className="h-1.5 w-14 rounded-full bg-slate-300" />
          <Text className="mt-2 text-xs font-bold text-slate-400">
            Drag to resize
          </Text>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName="px-5 pb-8 pt-3"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refreshAll} />
          }
        >
          <Text className="text-2xl font-black text-slate-950">
            Calculate Fare
          </Text>

          {loading ? (
            <View className="mt-5 items-center rounded-3xl bg-slate-50 p-5">
              <ActivityIndicator color="#0F4CA8" />
              <Text className="mt-3 text-sm font-bold text-slate-500">
                Loading official fare matrix...
              </Text>
            </View>
          ) : null}

          {!loading && errorMessage ? (
            <View className="mt-5 rounded-3xl bg-red-50 p-5">
              <Text className="text-base font-black text-red-800">
                Fare matrix unavailable
              </Text>
              <Text className="mt-2 text-sm font-semibold leading-5 text-red-700">
                {errorMessage}
              </Text>

              <View className="mt-4">
                <AppButton
                  title="Retry"
                  onPress={() => {
                    setLoading(true);
                    refreshAll();
                  }}
                />
              </View>
            </View>
          ) : null}

          {!loading && fareMatrix ? (
            <View className="mt-5 gap-4">
              <View className="flex-row items-center rounded-3xl border border-slate-200 bg-slate-50 p-4">
                <View className="flex-1">
                  <Text className="text-base font-black text-slate-950">
                    Fare Matrix v{fareMatrix.version}
                  </Text>
                  <Text className="mt-1 text-sm font-bold text-slate-500">
                    ₱{fareMatrix.baseFare} base • {fareMatrix.includedKm} km
                    included • ₱{fareMatrix.perKm}/km after
                  </Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.85}
                  className="h-12 w-12 items-center justify-center rounded-full bg-blue-700"
                  onPress={() => setShowFareInfo(true)}
                >
                  <Text className="text-xl font-black text-white">i</Text>
                </TouchableOpacity>
              </View>

              {showFareResult && fareResult ? (
                <>
                  <FareBreakdownCard result={fareResult} />

                  <AppButton
                    title="Generate Another Fare"
                    onPress={handleGenerateAnotherFare}
                  />
                </>
              ) : (
                <>
                  {renderRouteInput("from", "From", fromPoint)}
                  {renderRouteInput("to", "To", toPoint)}

                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setIsDiscounted((current) => !current)}
                    className={`flex-row items-center justify-between rounded-3xl border px-4 py-4 ${
                      isDiscounted
                        ? "border-blue-200 bg-blue-50"
                        : "border-slate-200 bg-slate-100"
                    }`}
                  >
                    <View className="flex-1 pr-4">
                      <Text className="text-base font-black text-slate-950">
                        Discount
                      </Text>

                      <Text
                        className={`mt-1 text-xs font-bold ${
                          isDiscounted ? "text-blue-700" : "text-slate-500"
                        }`}
                      >
                        {isDiscounted
                          ? `${fareMatrix.discountPercent}% discount selected`
                          : "Regular fare"}
                      </Text>
                    </View>

                    <Switch
                      value={isDiscounted}
                      onValueChange={setIsDiscounted}
                      trackColor={{
                        false: "#CBD5E1",
                        true: "#0F4CA8",
                      }}
                      thumbColor={Platform.OS === "android" ? "#FFFFFF" : undefined}
                    />
                  </TouchableOpacity>

                  {!canGenerateFare ? (
                    <Text className="text-sm font-bold leading-5 text-amber-700">
                      Select valid From and To points inside Lucena to continue.
                    </Text>
                  ) : null}

                  <AppButton
                    title={routingLoading ? "Calculating Fare..." : "Generate Fare"}
                    onPress={handleGenerateFare}
                    disabled={!canGenerateFare || routingLoading}
                  />
                </>
              )}
            </View>
          ) : null}
        </ScrollView>
      </View>

      <Modal
        visible={showSearchModal}
        animationType="slide"
        onRequestClose={() => setShowSearchModal(false)}
      >
        <KeyboardAvoidingView
          className="flex-1 bg-white"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

          <View
            className="border-b border-slate-100 bg-white px-5 pb-4"
            style={{ paddingTop: androidStatusBarHeight + 12 }}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text className="text-xl font-black text-slate-950">
                  Search {activeSearchTarget === "from" ? "From" : "To"}
                </Text>
                <Text className="mt-1 text-xs font-bold text-slate-400">
                  Offline Lucena places and barangays
                </Text>
              </View>

              <TouchableOpacity
                activeOpacity={0.85}
                className="h-10 w-10 items-center justify-center rounded-full bg-slate-100"
                onPress={() => setShowSearchModal(false)}
              >
                <Text className="text-2xl font-black leading-7 text-slate-700">
                  ×
                </Text>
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
              className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-base font-bold text-slate-950"
              autoFocus
              returnKeyType="search"
            />
          </View>

          <ScrollView
            className="flex-1 bg-white"
            contentContainerClassName="px-5 pb-8"
            keyboardShouldPersistTaps="handled"
          >
            {searchQuery.trim().length === 0 ? (
              <View className="py-8">
                <Text className="text-center text-sm font-bold leading-6 text-slate-400">
                  Try “Mayao”, “Iyam”, “SM”, “City Hall”, or “Terminal”.
                </Text>
              </View>
            ) : null}

            {searchQuery.trim().length > 0 && searchResults.length === 0 ? (
              <View className="py-8">
                <Text className="text-center text-sm font-bold leading-6 text-slate-400">
                  No offline result found. Try a barangay or known landmark.
                </Text>
              </View>
            ) : null}

            {searchResults.map((place: LucenaPlaceSearchResult) => (
              <TouchableOpacity
                key={place.id}
                activeOpacity={0.8}
                className="border-b border-slate-100 py-4"
                onPress={() => setPointFromPlace(activeSearchTarget, place)}
              >
                <Text className="text-base font-black text-slate-950">
                  {place.name}
                </Text>
                <Text className="mt-1 text-xs font-bold text-slate-500">
                  {formatLucenaPlaceSubtitle(place)}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {fareMatrix ? (
        <Modal
          visible={showFareInfo}
          transparent
          animationType="fade"
          onRequestClose={() => setShowFareInfo(false)}
        >
          <View className="flex-1 items-center justify-center bg-slate-950/45 p-5">
            <View className="w-full rounded-3xl bg-white p-5">
              <View className="mb-4 flex-row items-center justify-between">
                <Text className="text-lg font-black text-slate-950">
                  Official Fare Matrix
                </Text>

                <TouchableOpacity
                  activeOpacity={0.85}
                  className="h-10 w-10 items-center justify-center rounded-full bg-slate-100"
                  onPress={() => setShowFareInfo(false)}
                >
                  <Text className="text-2xl font-black leading-7 text-slate-700">
                    ×
                  </Text>
                </TouchableOpacity>
              </View>

              <View className="gap-3">
                <View className="flex-row justify-between">
                  <Text className="font-bold text-slate-500">Base Fare</Text>
                  <Text className="font-black text-slate-950">
                    ₱{fareMatrix.baseFare}
                  </Text>
                </View>

                <View className="flex-row justify-between">
                  <Text className="font-bold text-slate-500">Included KM</Text>
                  <Text className="font-black text-slate-950">
                    {fareMatrix.includedKm} km
                  </Text>
                </View>

                <View className="flex-row justify-between">
                  <Text className="font-bold text-slate-500">
                    Additional Fare / KM
                  </Text>
                  <Text className="font-black text-slate-950">
                    ₱{fareMatrix.perKm}
                  </Text>
                </View>

                <View className="flex-row justify-between">
                  <Text className="font-bold text-slate-500">Discount</Text>
                  <Text className="font-black text-slate-950">
                    {fareMatrix.discountPercent}%
                  </Text>
                </View>

                <Text className="mt-2 text-xs font-bold text-slate-400">
                  {fareMatrix.source}
                </Text>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}