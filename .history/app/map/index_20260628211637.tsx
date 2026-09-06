import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapView,
} from "@maplibre/maplibre-react-native";
import * as Location from "expo-location";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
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
import {
  calculateGraphHopperRoute,
  checkAndUpdateGraphHopperRoutingData,
} from "../../services/routing/graphhopperRouteService";
import { FareMatrix } from "../../types/fare";
import type { LucenaPlace, LucenaPlaceSearchResult } from "../../types/place";
import type { RouteGeometry } from "../../types/route";
import { findLucenaBarangayByPoint } from "../../utils/geo/lucenaBarangayDetector";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const LUCENA_CENTER: [number, number] = [121.617, 13.931];

const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [
    {
      id: "background",
      type: "background",
      paint: {
        "background-color": "#EEF3F0",
      },
    },
  ],
} as any;

const UI = {
  primary: "#2563EB",
  from: "#2563EB",
  to: "#DC2626",
  danger: "#B91C1C",
};

const TFRO_HOTLINES = [
  {
    label: "0939 5371 681",
    tel: "09395371681",
  },
  {
    label: "0968 4470 536",
    tel: "09684470536",
  },
];

const TFRO_FACEBOOK = "facebook.com/lucenacitytfro";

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
type SheetLevel = "closed" | "middle" | "expanded";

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

function distanceMeters(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number
) {
  const earthRadiusMeters = 6371000;
  const toRadians = (value: number) => (value * Math.PI) / 180;

  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(fromLat)) *
      Math.cos(toRadians(toLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearestKnownPlace(
  lng: number,
  lat: number,
  barangayName: string | null,
  maxDistanceMeters = 180
): LucenaPlaceSearchResult | null {
  const searchTerms = [
    barangayName,
    barangayName?.replace(/^Barangay\s+/i, ""),
    "Lucena",
  ].filter(Boolean) as string[];

  const candidates = searchTerms.flatMap((term) => searchLucenaPlaces(term, 80));
  const uniqueCandidates = new globalThis.Map<string, LucenaPlaceSearchResult>();

  candidates.forEach((place) => {
    if (place?.id) uniqueCandidates.set(String(place.id), place);
  });

  let nearestPlace: LucenaPlaceSearchResult | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  uniqueCandidates.forEach((place) => {
    const placeLng = Number(place.lng);
    const placeLat = Number(place.lat);

    if (!Number.isFinite(placeLng) || !Number.isFinite(placeLat)) return;

    const distance = distanceMeters(lng, lat, placeLng, placeLat);

    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestPlace = place;
    }
  });

  return nearestPlace && nearestDistance <= maxDistanceMeters
    ? nearestPlace
    : null;
}

function buildRoutePointFromCoords(
  lng: number,
  lat: number,
  source: RoutePointSource,
  fallbackLabel: string
): RoutePoint {
  const hit = findLucenaBarangayByPoint(lng, lat);
  const barangayName = hit?.barangayName || null;
  const nearestPlace = hit
    ? findNearestKnownPlace(lng, lat, barangayName)
    : null;

  return {
    lng,
    lat,
    barangayName,
    isInsideLucena: !!hit,
    source,
    label: nearestPlace?.name || barangayName || fallbackLabel,
    detail: nearestPlace
      ? `${formatLucenaPlaceSubtitle(nearestPlace)} • ${getPointSourceLabel(
          source
        )}`
      : hit
      ? getPointSourceLabel(source)
      : "Outside Lucena boundary",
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

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getNearestSheetLevel(
  value: number,
  snapPoints: Record<SheetLevel, number>
): SheetLevel {
  const levels: SheetLevel[] = ["expanded", "middle", "closed"];

  return levels.reduce((nearest, level) => {
    const currentDistance = Math.abs(value - snapPoints[level]);
    const nearestDistance = Math.abs(value - snapPoints[nearest]);

    return currentDistance < nearestDistance ? level : nearest;
  }, "middle" as SheetLevel);
}

export default function MapScreen() {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const androidStatusBarHeight =
    Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0;

  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);
  const contentFadeAnim = useRef(new Animated.Value(1)).current;
  const sheetTranslateY = useRef(new Animated.Value(0)).current;
  const sheetStartYRef = useRef(0);
  const sheetCurrentYRef = useRef(0);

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

  const headerHeight = androidStatusBarHeight + 84;
  const bottomInset = Math.max(insets.bottom, Platform.OS === "android" ? 18 : 0);
  const bodyHeight = Math.max(360, height - headerHeight);
  const expandedSheetHeight = Math.max(380, bodyHeight - 12);
  const closedVisibleHeight = bottomInset + 86;
  const middleVisibleHeight = Math.min(
    showFareResult ? height * 0.58 : height * 0.52,
    bodyHeight - 24
  );

  const snapPoints = useMemo(
    () => ({
      expanded: 0,
      middle: Math.max(0, expandedSheetHeight - middleVisibleHeight),
      closed: Math.max(0, expandedSheetHeight - closedVisibleHeight),
    }),
    [expandedSheetHeight, middleVisibleHeight, closedVisibleHeight]
  );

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

  const animateSheetTo = (level: SheetLevel) => {
    const toValue = snapPoints[level];

    setSheetLevel(level);
    sheetCurrentYRef.current = toValue;

    Animated.spring(sheetTranslateY, {
      toValue,
      damping: 22,
      stiffness: 180,
      mass: 0.9,
      useNativeDriver: true,
    }).start(() => {
      sheetCurrentYRef.current = toValue;
    });
  };

  useEffect(() => {
    const nextY = snapPoints[sheetLevel];

    sheetTranslateY.setValue(nextY);
    sheetCurrentYRef.current = nextY;
  }, [snapPoints]);

  const sheetPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          sheetTranslateY.stopAnimation((value) => {
            sheetStartYRef.current = value;
            sheetCurrentYRef.current = value;
          });
        },
        onPanResponderMove: (_, gesture) => {
          const nextY = clamp(
            sheetStartYRef.current + gesture.dy,
            snapPoints.expanded,
            snapPoints.closed
          );

          sheetCurrentYRef.current = nextY;
          sheetTranslateY.setValue(nextY);
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.vy > 0.85) {
            animateSheetTo("closed");
            return;
          }

          if (gesture.vy < -0.85) {
            animateSheetTo("expanded");
            return;
          }

          const projectedY = clamp(
            sheetCurrentYRef.current + gesture.dy * 0.18,
            snapPoints.expanded,
            snapPoints.closed
          );

          animateSheetTo(getNearestSheetLevel(projectedY, snapPoints));
        },
      }),
    [snapPoints, sheetTranslateY]
  );

  const animateContent = () => {
    contentFadeAnim.setValue(0);

    Animated.timing(contentFadeAnim, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  };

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
    setToPoint(nextPoint);
  };

  const setPointFromPlace = (target: PointTarget, place: LucenaPlace) => {
    const nextPoint = buildRoutePointFromPlace(place);

    if (target === "from") {
      setFromPoint(nextPoint);
    } else {
      setToPoint(nextPoint);
    }

    setShowSearchModal(false);
    setSearchQuery("");
  };

  const openSearch = (target: PointTarget) => {
    if (fareLocked) return;

    setActiveSearchTarget(target);
    setSearchQuery("");
    setShowSearchModal(true);
  };

  const loadStartupLocationAsFrom = async () => {
    const savedLocation = await getSavedStartupLocation();

    if (
      savedLocation?.status === "available" &&
      typeof savedLocation.lng === "number" &&
      typeof savedLocation.lat === "number"
    ) {
      setFromFromCoords(savedLocation.lng, savedLocation.lat, "startup-gps");
      return;
    }

    try {
      const permission = await Location.requestForegroundPermissionsAsync();

      setMapMessage("Getting GPS location...");

      if (permission.status !== "granted") {
        setGpsAvailable(false);
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();

      if (!servicesEnabled) {
        setGpsAvailable(false);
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

      setFromFromCoords(lng, lat, "startup-gps");
      await saveAvailableStartupLocationFromCoords(lng, lat);
      setGpsAvailable(true);
    } catch {
      setGpsAvailable(false);
      showTemporaryMapMessage("GPS unavailable. Search or tap map instead.", 3000);
    }
  };

  const stopLiveGpsWatcher = () => {
    if (locationWatcherRef.current) {
      locationWatcherRef.current.remove();
      locationWatcherRef.current = null;
    }
  };

  const startLiveGpsWatcher = async () => {
    try {
      if (fareLocked || locationWatcherRef.current) return;

      let permission = await Location.getForegroundPermissionsAsync();

      if (permission.status !== "granted") {
        permission = await Location.requestForegroundPermissionsAsync();
      }

      if (permission.status !== "granted") {
        setGpsAvailable(false);
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();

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

            return buildRoutePointFromCoords(lng, lat, "live-gps", "From");
          });

          await saveAvailableStartupLocationFromCoords(lng, lat);
        }
      );
    } catch {
      setGpsAvailable(false);
    }
  };

  const refreshGpsNow = async () => {
    try {
      setGpsRefreshing(true);
      setMapMessage("Refreshing GPS...");

      const permission = await Location.requestForegroundPermissionsAsync();

      if (permission.status !== "granted") {
        setGpsAvailable(false);
        showTemporaryMapMessage("Location permission not granted.");
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();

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

      setFromFromCoords(lng, lat, "refresh-gps");
      await saveAvailableStartupLocationFromCoords(lng, lat);

      setGpsAvailable(true);
      showTemporaryMapMessage("GPS location refreshed.");
      await startLiveGpsWatcher();
    } catch {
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
    if (fareLocked) return;

    const coordinates = extractLngLatFromMapEvent(event);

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

    if (gpsAvailable && fromPoint) {
      setToFromCoords(lng, lat, "map-tap");
      showTemporaryMapMessage("Destination selected.");
      return;
    }

    if (!fromPoint && toPoint) {
      setFromFromCoords(lng, lat, "map-tap");
      showTemporaryMapMessage("Origin selected.");
      return;
    }

    if (fromPoint && !toPoint) {
      setToFromCoords(lng, lat, "map-tap");
      showTemporaryMapMessage("Destination selected.");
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
      animateSheetTo("middle");
      animateContent();
    } catch {
      showTemporaryMapMessage("Route calculation failed. Please try again.", 3000);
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
    animateSheetTo("middle");
    animateContent();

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

      if (
        result.status === "ready" ||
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
    if (!fareLocked) {
      setShowFareResult(false);
      setFareResult(null);
      setRouteGeometry(null);
    }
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
        ? "Using current location"
        : "Search origin or tap map"
      : "Search destination or tap map";

    return (
      <View
        className={`rounded-[24px] border px-4 py-4 ${
          hasError
            ? "border-red-200 bg-red-50"
            : point
            ? isFrom
              ? "border-blue-200 bg-blue-50"
              : "border-red-200 bg-red-50"
            : "border-slate-100 bg-white"
        }`}
      >
        <View className="mb-2 flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <View
              className={`h-2.5 w-2.5 rounded-full ${
                hasError
                  ? "bg-red-700"
                  : isFrom
                  ? "bg-blue-600"
                  : "bg-red-500"
              }`}
            />

            <Text className="text-xs font-black uppercase tracking-[2px] text-slate-400">
              {title}
            </Text>
          </View>

          {isFrom ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={refreshGpsNow}
              disabled={gpsRefreshing}
              className="rounded-full bg-blue-50 px-3 py-2"
            >
              <Text className="text-xs font-black text-blue-700">
                {gpsRefreshing ? "Refreshing" : "GPS"}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => openSearch(target)}
              className="rounded-full bg-red-50 px-3 py-2"
            >
              <Text className="text-xs font-black text-red-700">Search</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity activeOpacity={0.8} onPress={() => openSearch(target)}>
          <Text
            numberOfLines={1}
            className={`text-base ${
              point
                ? hasError
                  ? "font-black text-red-800"
                  : isFrom
                  ? "font-black text-blue-900"
                  : "font-black text-red-900"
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
            numberOfLines={1}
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
    <View className="flex-1 bg-slate-50">
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <View
        className="border-b border-slate-100 bg-white px-5 pb-4"
        style={{ paddingTop: androidStatusBarHeight + 12 }}
      >
        <View className="flex-row items-start justify-between">
          <View className="flex-1 pr-4">
            <Text className="text-3xl font-black tracking-tight text-slate-950">
              FareCheck
            </Text>
            <Text className="mt-1 text-sm font-bold text-slate-500">
              {fareMatrix
                ? `Lucena • Matrix v${fareMatrix.version}`
                : "Preparing fare matrix"}
            </Text>
          </View>

          <Pressable
            onPress={() => setShowFareInfo(true)}
            className="h-12 w-12 items-center justify-center rounded-full border border-blue-100 bg-blue-50"
          >
            <Text className="text-lg font-black text-blue-700">i</Text>
          </Pressable>
        </View>
      </View>

      <View className="relative flex-1 bg-slate-100">
        <MapView
          style={{ flex: 1 }}
          mapStyle={mapStyle}
          compass={false}
          scaleBar={false}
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
                  "line-color": UI.primary,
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
                    ? UI.from
                    : UI.danger,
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
                  "circle-color": toPoint?.isInsideLucena ? UI.to : UI.danger,
                  "circle-stroke-width": 3,
                  "circle-stroke-color": "#FFFFFF",
                }}
              />
            </GeoJSONSource>
          ) : null}
        </MapView>

        <View
          pointerEvents="none"
          className="absolute left-4 top-4 rounded-[22px] border border-slate-100 bg-white/95 px-4 py-3 shadow-sm"
        >
          <Text className="text-sm font-black text-slate-900">Lucena Map</Text>
          <Text className="mt-1 text-xs font-bold text-slate-500">
            {fareLocked
              ? "Route locked"
              : gpsAvailable && fromPoint
              ? "Tap map to set destination"
              : "Tap map to choose points"}
          </Text>
        </View>

        {mapMessage ? (
          <View
            pointerEvents="none"
            className="absolute bottom-4 left-4 right-4 rounded-[22px] border border-blue-100 bg-blue-600 px-4 py-3 shadow-sm"
          >
            <Text className="text-center text-xs font-bold text-white">
              {mapMessage}
            </Text>
          </View>
        ) : null}


      <Animated.View
        style={{
          height: expandedSheetHeight,
          paddingBottom: bottomInset,
          transform: [{ translateY: sheetTranslateY }],
        }}
        className="absolute bottom-0 left-0 right-0 overflow-hidden rounded-t-[34px] border-t border-slate-100 bg-white shadow-sm"
      >
        <View {...sheetPanResponder.panHandlers} className="px-5 pb-2 pt-3">
          <View className="items-center">
            <View className="h-1.5 w-14 rounded-full bg-slate-200" />
          </View>

          <View className="mt-3 flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-xl font-black tracking-tight text-slate-950">
                {showFareResult ? "Fare Result" : "Calculate Fare"}
              </Text>
              <Text className="mt-0.5 text-xs font-bold text-slate-400">
                {showFareResult
                  ? "Estimated using route distance"
                  : "Drag up to expand, drag down to close"}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() =>
                animateSheetTo(sheetLevel === "closed" ? "middle" : "closed")
              }
              className="rounded-full bg-blue-50 px-4 py-2"
            >
              <Text className="text-xs font-black text-blue-700">
                {sheetLevel === "closed" ? "Open" : "Close"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName="px-5 pt-2"
          contentContainerStyle={{ paddingBottom: bottomInset + 28 }}
          scrollEnabled={sheetLevel !== "closed"}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refreshAll} />
          }
        >
          <Animated.View style={{ opacity: contentFadeAnim }}>
            {loading ? (
              <View className="mt-3 items-center rounded-[28px] bg-slate-50 p-5">
                <ActivityIndicator color={UI.primary} />
                <Text className="mt-3 text-sm font-bold text-slate-500">
                  Loading fare matrix...
                </Text>
              </View>
            ) : null}

            {!loading && errorMessage ? (
              <View className="mt-3 rounded-[28px] bg-red-50 p-5">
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
              <View className="gap-4">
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
                      className={`flex-row items-center justify-between rounded-[24px] border px-4 py-4 ${
                        isDiscounted
                          ? "border-blue-200 bg-blue-50"
                          : "border-slate-100 bg-white"
                      }`}
                    >
                      <View className="flex-1 pr-4">
                        <Text
                          className={`text-base font-black ${
                            isDiscounted ? "text-blue-800" : "text-slate-950"
                          }`}
                        >
                          Discount
                        </Text>

                        <Text
                          className={`mt-1 text-xs font-bold ${
                            isDiscounted ? "text-blue-600" : "text-slate-500"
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
                          true: UI.primary,
                        }}
                        thumbColor={
                          Platform.OS === "android" ? "#FFFFFF" : undefined
                        }
                      />
                    </TouchableOpacity>

                    {!canGenerateFare ? (
                      <Text className="text-sm font-bold leading-5 text-slate-400">
                        Select valid From and To points inside Lucena to continue.
                      </Text>
                    ) : null}

                    <AppButton
                      title={
                        routingLoading ? "Calculating Fare..." : "Generate Fare"
                      }
                      onPress={handleGenerateFare}
                      disabled={!canGenerateFare || routingLoading}
                    />
                  </>
                )}
              </View>
            ) : null}
          </Animated.View>
        </ScrollView>
      </Animated.View>
      </View>

      {pendingMapPoint ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setPendingMapPoint(null)}
        >
          <View
            className="flex-1 justify-end bg-slate-950/35 px-4"
            style={{ paddingBottom: bottomInset + 18 }}
          >
            <View className="rounded-[28px] border border-slate-100 bg-white p-4 shadow-lg">
              <Text className="text-base font-black text-slate-950">
                Use selected point?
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
                  className="flex-1 rounded-2xl bg-blue-600 py-3"
                  onPress={() => usePendingMapPoint("from")}
                >
                  <Text className="text-center text-xs font-black text-white">
                    From
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.85}
                  className="flex-1 rounded-2xl bg-red-500 py-3"
                  onPress={() => usePendingMapPoint("to")}
                >
                  <Text className="text-center text-xs font-black text-white">
                    To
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
          </View>
        </Modal>
      ) : null}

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
                <Text className="text-2xl font-black tracking-tight text-slate-950">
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
              className="mt-4 rounded-[24px] border border-slate-100 bg-slate-50 px-4 py-4 text-base font-bold text-slate-950"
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
          <View className="flex-1 items-center justify-center bg-slate-950/50 p-5">
            <View className="w-full rounded-[32px] bg-white p-5">
              <View className="mb-4 flex-row items-center justify-between">
                <View>
                  <Text className="text-lg font-black text-slate-950">
                    Fare Matrix
                  </Text>
                  <Text className="mt-1 text-xs font-bold text-slate-400">
                    Version {fareMatrix.version}
                  </Text>
                </View>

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
                  <Text className="font-bold text-slate-500">Base fare</Text>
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
                    Additional / KM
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

                <View className="mt-4 rounded-[24px] border border-blue-100 bg-blue-50 p-4">
                  <Text className="text-sm font-black uppercase tracking-[2px] text-blue-700">
                    TFRO Hotline
                  </Text>

                  <Text className="mt-1 text-xs font-bold leading-5 text-slate-500">
                    For fare concerns, complaints, and other information.
                  </Text>

                  <View className="mt-3 gap-2">
                    {TFRO_HOTLINES.map((hotline) => (
                      <TouchableOpacity
                        key={hotline.tel}
                        activeOpacity={0.85}
                        onPress={() => Linking.openURL(`tel:${hotline.tel}`)}
                        className="rounded-2xl bg-white px-4 py-3"
                      >
                        <Text className="text-sm font-black text-blue-800">
                          Call {hotline.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text className="mt-3 text-xs font-bold text-slate-500">
                    Facebook: {TFRO_FACEBOOK}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
