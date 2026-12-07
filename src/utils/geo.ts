// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Geo helpers for activity start/finish coordinates.
 *
 * Coordinates are not fields on the activity object — they come from
 * GET /activity/{id}/map (`latlngs: [[lat,lng], ...]`, empty for indoor).
 * These helpers turn that track into endpoints and measure great-circle
 * distance for the search_similar_activities radius filter.
 */

/** Mean Earth radius (IUGG), km. */
const EARTH_RADIUS_KM = 6371.0088;

export type LatLng = [number, number];

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Great-circle distance between two points, in km.
 *
 * The antimeridian needs no special case: the formula depends on the longitude
 * delta only through sin(Δlng/2)², which is symmetric about 180°.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  // clamp guards against sqrt(a) drifting a hair above 1 for antipodal points
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** A pair is usable only if both components are finite and in range. */
function isFiniteLatLng(point: unknown): point is LatLng {
  if (!Array.isArray(point) || point.length < 2) return false;
  const [lat, lng] = point as unknown[];
  return (
    typeof lat === "number" && Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    typeof lng === "number" && Number.isFinite(lng) && lng >= -180 && lng <= 180
  );
}

/**
 * First and last usable coordinate of a track = the activity's start/finish.
 *
 * Real tracks carry interior gaps (Garmin pause) and occasionally a null head or
 * tail, so both ends are scanned inward rather than read at index 0 / length-1.
 * Returns null when there is no usable pair at all — an indoor activity, whose
 * `/map` is `latlngs: []`. A single-point track yields start === end.
 */
export function firstLastFiniteLatLng(
  latlngs: readonly unknown[] | null | undefined,
): { start: LatLng; end: LatLng } | null {
  if (!Array.isArray(latlngs) || latlngs.length === 0) return null;

  let start: LatLng | null = null;
  for (const point of latlngs) {
    if (isFiniteLatLng(point)) {
      start = [point[0], point[1]];
      break;
    }
  }
  if (start === null) return null;

  let end: LatLng = start;
  for (let i = latlngs.length - 1; i >= 0; i--) {
    const point = latlngs[i];
    if (isFiniteLatLng(point)) {
      end = [point[0], point[1]];
      break;
    }
  }

  return { start, end };
}
