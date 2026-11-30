/**
 * Calculate Great-Circle distance between two coordinates in kilometers using the Haversine formula
 */
export function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in kilometers
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Calculate Great-Circle distance in meters
 */
export function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  return haversineDistanceKm(lat1, lon1, lat2, lon2) * 1000;
}

function toRad(degrees) {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculate geographic centroid (average lat/lng) for a collection of points
 */
export function calculateCentroid(points) {
  if (!points || points.length === 0) return null;
  if (points.length === 1) {
    return {
      latitude: points[0].latitude,
      longitude: points[0].longitude
    };
  }

  let x = 0;
  let y = 0;
  let z = 0;

  for (const p of points) {
    const latRad = toRad(p.latitude);
    const lngRad = toRad(p.longitude);
    x += Math.cos(latRad) * Math.cos(lngRad);
    y += Math.cos(latRad) * Math.sin(lngRad);
    z += Math.sin(latRad);
  }

  const total = points.length;
  x = x / total;
  y = y / total;
  z = z / total;

  const centralLng = Math.atan2(y, x);
  const centralSquareRoot = Math.sqrt(x * x + y * y);
  const centralLat = Math.atan2(z, centralSquareRoot);

  return {
    latitude: (centralLat * 180) / Math.PI,
    longitude: (centralLng * 180) / Math.PI
  };
}

/**
 * Calculate compass bearing between two points in degrees
 */
export function calculateBearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  const bearing = (Math.atan2(y, x) * 180) / Math.PI;
  return (bearing + 360) % 360;
}

/**
 * Check if coordinate is within radius (in meters)
 */
export function isWithinRadius(lat1, lon1, lat2, lon2, radiusMeters) {
  return haversineDistanceMeters(lat1, lon1, lat2, lon2) <= radiusMeters;
}

/**
 * Approximate distance from a point to a line segment in meters
 */
export function pointLineDistanceMeters(pLat, pLon, aLat, aLon, bLat, bLon) {
  const pLatR = toRad(pLat);
  const pLonR = toRad(pLon);
  const aLatR = toRad(aLat);
  const aLonR = toRad(aLon);
  const bLatR = toRad(bLat);
  const bLonR = toRad(bLon);

  const dx = (bLonR - aLonR) * Math.cos((aLatR + bLatR) / 2);
  const dy = bLatR - aLatR;
  const len2 = dx * dx + dy * dy;

  if (len2 === 0) {
    return haversineDistanceMeters(pLat, pLon, aLat, aLon);
  }

  const px = (pLonR - aLonR) * Math.cos((aLatR + pLatR) / 2);
  const py = pLatR - aLatR;

  let t = (px * dx + py * dy) / len2;
  t = Math.max(0, Math.min(1, t));

  const projLat = aLat + t * (bLat - aLat);
  const projLon = aLon + t * (bLon - aLon);

  return haversineDistanceMeters(pLat, pLon, projLat, projLon);
}

/**
 * Minimum distance from a point to a full polyline (array of [lat, lng])
 */
export function distanceToPolylineMeters(lat, lng, polylineArray) {
  if (!polylineArray || polylineArray.length < 2) return Infinity;
  let minDist = Infinity;
  for (let i = 0; i < polylineArray.length - 1; i++) {
    const p1 = polylineArray[i];
    const p2 = polylineArray[i+1];
    const d = pointLineDistanceMeters(lat, lng, p1[0], p1[1], p2[0], p2[1]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/**
 * Safely parse a polyline (JSON string or array of [lat, lng] pairs).
 * Returns null if empty or invalid (< 2 points).
 */
export function parsePolyline(polyline) {
  if (!polyline) return null;
  let arr = polyline;
  if (typeof polyline === 'string') {
    const trimmed = polyline.trim();
    if (!trimmed) return null;
    try {
      arr = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const valid = arr.every(
    p => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))
  );
  return valid ? arr.map(p => [Number(p[0]), Number(p[1])]) : null;
}

/**
 * Project a coordinate onto the nearest segment of a polyline ([lat, lng][]).
 * Returns remaining distance, traveled distance, total distance (km), and off-route distance (m).
 */
export function projectPointOntoPolyline(lat, lng, polylineArray) {
  if (!polylineArray || polylineArray.length < 2) return null;

  const segLengthsKm = [];
  let totalDistanceKm = 0;
  for (let i = 0; i < polylineArray.length - 1; i++) {
    const len = haversineDistanceKm(
      polylineArray[i][0], polylineArray[i][1],
      polylineArray[i + 1][0], polylineArray[i + 1][1]
    );
    segLengthsKm.push(len);
    totalDistanceKm += len;
  }

  let bestSegIdx = 0;
  let bestT = 0;
  let minDistMeters = Infinity;

  for (let i = 0; i < polylineArray.length - 1; i++) {
    const aLat = polylineArray[i][0];
    const aLon = polylineArray[i][1];
    const bLat = polylineArray[i + 1][0];
    const bLon = polylineArray[i + 1][1];

    const aLatR = toRad(aLat);
    const aLonR = toRad(aLon);
    const bLatR = toRad(bLat);
    const bLonR = toRad(bLon);
    const pLatR = toRad(lat);
    const pLonR = toRad(lng);

    const dx = (bLonR - aLonR) * Math.cos((aLatR + bLatR) / 2);
    const dy = bLatR - aLatR;
    const len2 = dx * dx + dy * dy;

    let t = 0;
    if (len2 > 0) {
      const px = (pLonR - aLonR) * Math.cos((aLatR + pLatR) / 2);
      const py = pLatR - aLatR;
      t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
    }

    const projLat = aLat + t * (bLat - aLat);
    const projLon = aLon + t * (bLon - aLon);
    const dMeters = haversineDistanceMeters(lat, lng, projLat, projLon);

    if (dMeters < minDistMeters) {
      minDistMeters = dMeters;
      bestSegIdx = i;
      bestT = t;
    }
  }

  let traveledDistanceKm = 0;
  for (let i = 0; i < bestSegIdx; i++) {
    traveledDistanceKm += segLengthsKm[i];
  }
  traveledDistanceKm += segLengthsKm[bestSegIdx] * bestT;

  const remainingDistanceKm = Math.max(0, totalDistanceKm - traveledDistanceKm);

  return {
    segmentIndex: bestSegIdx,
    t: bestT,
    distanceToRouteMeters: minDistMeters,
    traveledDistanceKm,
    remainingDistanceKm,
    totalDistanceKm
  };
}

/**
 * Calculate remaining distance in km along a polyline from the nearest projected point to the end.
 */
export function remainingDistanceAlongPolylineKm(lat, lng, polylineArray) {
  const proj = projectPointOntoPolyline(lat, lng, polylineArray);
  return proj ? proj.remainingDistanceKm : null;
}

/**
 * Calculate progress (0-100%) along a polyline.
 */
export function progressAlongPolyline(lat, lng, polylineArray) {
  const proj = projectPointOntoPolyline(lat, lng, polylineArray);
  if (!proj || proj.totalDistanceKm <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((proj.traveledDistanceKm / proj.totalDistanceKm) * 100)));
}
