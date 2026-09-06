const LUCENA_BARANGAYS = require("../../assets/geo/lucena-barangays.json");

export type LucenaBarangayHit = {
  barangayName: string;
  cityName: string;
  provinceName: string;
};

type Position = [number, number];

function isPointInRing(point: Position, ring: Position[]) {
  const [lng, lat] = point;
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [lngI, latI] = ring[i];
    const [lngJ, latJ] = ring[j];

    const intersects =
      latI > lat !== latJ > lat &&
      lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI;

    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

function isPointInPolygon(point: Position, polygon: Position[][]) {
  if (!polygon.length) return false;

  const outerRing = polygon[0];
  const insideOuter = isPointInRing(point, outerRing);

  if (!insideOuter) return false;

  for (let i = 1; i < polygon.length; i++) {
    const hole = polygon[i];

    if (isPointInRing(point, hole)) {
      return false;
    }
  }

  return true;
}

function isPointInGeometry(point: Position, geometry: any) {
  if (!geometry) return false;

  if (geometry.type === "Polygon") {
    return isPointInPolygon(point, geometry.coordinates);
  }

  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.some((polygon: Position[][]) =>
      isPointInPolygon(point, polygon)
    );
  }

  return false;
}

export function findLucenaBarangayByPoint(
  lng: number,
  lat: number
): LucenaBarangayHit | null {
  const point: Position = [lng, lat];

  const feature = LUCENA_BARANGAYS.features.find((item: any) =>
    isPointInGeometry(point, item.geometry)
  );

  if (!feature) {
    return null;
  }

  return {
    barangayName: feature.properties?.NAME_3 || "Unknown Barangay",
    cityName: feature.properties?.NAME_2 || "Lucena City",
    provinceName: feature.properties?.PROVINCE || "Quezon",
  };
}