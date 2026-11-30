import {
  haversineDistanceKm,
  parsePolyline,
  remainingDistanceAlongPolylineKm
} from '../utils/geo.js';

const geocodeCache = new Map();
const poiCache = new Map();
const routeCache = new Map();
const ROUTE_CACHE_TTL_MS = 30 * 60 * 1000;
const ROUTE_CACHE_MAX_SIZE = 200;

function getCachedRoute(key) {
  const entry = routeCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > ROUTE_CACHE_TTL_MS) {
    routeCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedRoute(key, value) {
  if (routeCache.size >= ROUTE_CACHE_MAX_SIZE) {
    const oldestKey = routeCache.keys().next().value;
    if (oldestKey) routeCache.delete(oldestKey);
  }
  routeCache.set(key, { value, cachedAt: Date.now() });
}
const isDemoModeEnabled = () => process.env.DEMO_MODE === 'true';

// Known waypoint database for instant and realistic offline reverse geocoding
const knownWaypoints = [
  { name: 'Connaught Place, New Delhi', lat: 28.6315, lng: 77.2167, radiusKm: 8 },
  { name: 'Mukarba Chowk, Delhi', lat: 28.7365, lng: 77.1510, radiusKm: 6 },
  { name: 'Murthal (Sukhdev Dhaba), Haryana', lat: 29.0264, lng: 77.0700, radiusKm: 5 },
  { name: 'Samalkha, Haryana', lat: 29.2330, lng: 77.0120, radiusKm: 6 },
  { name: 'Panipat Toll Plaza, Haryana', lat: 29.3909, lng: 76.9635, radiusKm: 8 },
  { name: 'Karnal Oasis Resort, Haryana', lat: 29.6857, lng: 76.9905, radiusKm: 8 },
  { name: 'Kurukshetra, Haryana', lat: 29.9695, lng: 76.8783, radiusKm: 8 },
  { name: 'Ambala Cantt Highway, Haryana', lat: 30.3782, lng: 76.7767, radiusKm: 10 },
  { name: 'Zirakpur Junction, Punjab', lat: 30.6425, lng: 76.8173, radiusKm: 7 },
  { name: 'Chandigarh Bypass', lat: 30.7333, lng: 76.7794, radiusKm: 10 },
  { name: 'Rupnagar (Ropar), Punjab', lat: 30.9664, lng: 76.5331, radiusKm: 8 },
  { name: 'Kiratpur Sahib, Punjab', lat: 31.1812, lng: 76.5684, radiusKm: 7 },
  { name: 'Swarghat, Himachal Pradesh', lat: 31.2333, lng: 76.7167, radiusKm: 7 },
  { name: 'Bilaspur Lake View, Himachal Pradesh', lat: 31.3400, lng: 76.7600, radiusKm: 8 },
  { name: 'Sundernagar, Himachal Pradesh', lat: 31.5333, lng: 76.9000, radiusKm: 8 },
  { name: 'Mandi Town, Himachal Pradesh', lat: 31.7087, lng: 76.9320, radiusKm: 8 },
  { name: 'Pandoh Dam, Himachal Pradesh', lat: 31.6700, lng: 77.0500, radiusKm: 6 },
  { name: 'Aut Tunnel, Himachal Pradesh', lat: 31.7333, lng: 77.2000, radiusKm: 6 },
  { name: 'Bhuntar Airport Area, Kullu', lat: 31.8764, lng: 77.1541, radiusKm: 6 },
  { name: 'Kullu Valley, Himachal Pradesh', lat: 31.9579, lng: 77.1095, radiusKm: 8 },
  { name: 'Naggar Castle Highway, Himachal', lat: 32.1158, lng: 77.1700, radiusKm: 6 },
  { name: 'Mall Road, Manali, Himachal Pradesh', lat: 32.2396, lng: 77.1887, radiusKm: 6 },
  { name: 'Old Manali, Himachal Pradesh', lat: 32.2548, lng: 77.1751, radiusKm: 5 },
  { name: 'Solang Valley, Manali', lat: 32.3166, lng: 77.1575, radiusKm: 6 }
];

function getApiKey() {
  return process.env.GEOAPIFY_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
}

function isValidCoordinate(lat, lng) {
  return typeof lat === 'number' && typeof lng === 'number' &&
    !isNaN(lat) && !isNaN(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180;
}

export const mapService = {
  /**
   * Forward Geocoding: Converts an address/city text query into coordinates via Geoapify
   */
  async geocode(address) {
    if (!address || typeof address !== 'string' || address.trim().length === 0) {
      return null;
    }

    const cleanAddress = address.trim();
    const cacheKey = `geo:${cleanAddress.toLowerCase()}`;
    if (geocodeCache.has(cacheKey)) {
      return geocodeCache.get(cacheKey);
    }

    const apiKey = getApiKey();
    if (apiKey) {
      try {
        const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(cleanAddress)}&apiKey=${apiKey}`;
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (response.ok) {
          const data = await response.json();
          if (data.features && data.features.length > 0) {
            const first = data.features[0];
            const result = {
              latitude: first.properties.lat || first.geometry.coordinates[1],
              longitude: first.properties.lon || first.geometry.coordinates[0],
              formattedAddress: first.properties.formatted || cleanAddress,
              city: first.properties.city || first.properties.county || '',
              country: first.properties.country || ''
            };
            geocodeCache.set(cacheKey, result);
            return result;
          }
        }
      } catch (err) {
        console.warn('[MapService] Geoapify Geocoding API call failed:', err.message);
      }
    }

    // Fixed coordinates are available only for the explicitly enabled demo route.
    const matched = isDemoModeEnabled() && knownWaypoints.find(w => w.name.toLowerCase().includes(cleanAddress.toLowerCase()));
    if (matched) {
      const result = {
        latitude: matched.lat,
        longitude: matched.lng,
        formattedAddress: matched.name,
        city: '',
        country: 'India'
      };
      geocodeCache.set(cacheKey, result);
      return result;
    }

    return null;
  },

  /**
   * Reverse Geocode Lat/Lng into human-readable location name via Geoapify
   */
  async reverseGeocode(latitude, longitude) {
    if (!isValidCoordinate(latitude, longitude)) {
      return 'Location coordinates invalid';
    }

    const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    if (geocodeCache.has(cacheKey)) {
      return geocodeCache.get(cacheKey);
    }

    const apiKey = getApiKey();

    if (apiKey) {
      try {
        const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${latitude}&lon=${longitude}&apiKey=${apiKey}`;
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });

        if (response.ok) {
          const data = await response.json();
          if (data.features && data.features.length > 0) {
            const result = data.features[0];
            let placeName = result.properties.formatted;

            // Extract concise locality / landmark name
            if (result.properties.name) {
              const city = result.properties.city || result.properties.county || result.properties.state || '';
              placeName = city ? `${result.properties.name}, ${city}` : result.properties.name;
            } else if (result.properties.street) {
              const city = result.properties.city || result.properties.county || '';
              placeName = city ? `${result.properties.street}, ${city}` : result.properties.street;
            }

            geocodeCache.set(cacheKey, placeName);
            return placeName;
          }
        }
      } catch (err) {
        console.warn('[MapService] Geoapify Reverse Geocoding API call failed:', err.message);
      }
    }

    if (!isDemoModeEnabled()) {
      return 'Location unavailable';
    }

    // Demo-only match against known route points.
    let closest = null;
    let minDistance = Infinity;

    for (const wp of knownWaypoints) {
      const dist = haversineDistanceKm(latitude, longitude, wp.lat, wp.lng);
      if (dist < minDistance && dist <= wp.radiusKm) {
        minDistance = dist;
        closest = wp.name;
      }
    }

    if (closest) {
      geocodeCache.set(cacheKey, closest);
      return closest;
    }

    // Demo-only descriptive fallback
    const fallback = `Highway Point (${latitude.toFixed(3)}°N, ${longitude.toFixed(3)}°E)`;
    geocodeCache.set(cacheKey, fallback);
    return fallback;
  },

  /**
   * Calculate Route Polyline & details between Origin and Destination via Geoapify or OSRM fallback
   */
  async calculateRoute(origin, destination) {
    const originLat = typeof origin === 'object' ? Number(origin.lat) : null;
    const originLng = typeof origin === 'object' ? Number(origin.lng) : null;
    const destLat = typeof destination === 'object' ? Number(destination.lat) : null;
    const destLng = typeof destination === 'object' ? Number(destination.lng) : null;

    if (!isValidCoordinate(originLat, originLng) || !isValidCoordinate(destLat, destLng)) {
      return null;
    }

    const routeCacheKey = `${originLat.toFixed(4)},${originLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}`;
    const cachedRoute = getCachedRoute(routeCacheKey);
    if (cachedRoute) {
      return cachedRoute;
    }

    const apiKey = getApiKey();

    if (apiKey) {
      try {
        const url = `https://api.geoapify.com/v1/routing?waypoints=${originLat},${originLng}|${destLat},${destLng}&mode=drive&apiKey=${apiKey}`;
        const response = await fetch(url, { signal: AbortSignal.timeout(4000) });

        if (response.ok) {
          const data = await response.json();
          if (data.features && data.features.length > 0) {
            const feature = data.features[0];
            const routeProps = feature.properties;
            const distKm = Math.round(routeProps.distance / 1000);
            const timeSec = routeProps.time;
            const hours = Math.floor(timeSec / 3600);
            const mins = Math.round((timeSec % 3600) / 60);

            let coords = [];
            const geom = feature.geometry;
            if (geom?.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
              coords = geom.coordinates.flat().map(([lng, lat]) => [lat, lng]);
            } else if (geom?.type === 'LineString' && Array.isArray(geom.coordinates)) {
              coords = geom.coordinates.map(([lng, lat]) => [lat, lng]);
            }

            const result = {
              polyline: coords.length >= 2 ? JSON.stringify(coords) : '',
              distance: `${distKm} km`,
              duration: hours > 0 ? `${hours} hours ${mins} mins` : `${mins} mins`,
              start_address: typeof origin === 'string' ? origin : 'Origin Point',
              end_address: typeof destination === 'string' ? destination : 'Destination Point',
              start_location: { lat: originLat, lng: originLng },
              end_location: { lat: destLat, lng: destLng }
            };
            setCachedRoute(routeCacheKey, result);
            return result;
          }
        }
      } catch (err) {
        console.warn('[MapService] Geoapify Routing API failed:', err.message);
      }
    }

    // OSRM fallback (real road route without API key)
    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson`;
      const response = await fetch(osrmUrl, { signal: AbortSignal.timeout(4000) });
      if (response.ok) {
        const data = await response.json();
        if (data.code === 'Ok' && data.routes?.[0]?.geometry?.coordinates?.length >= 2) {
          const route = data.routes[0];
          const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
          const distKm = Math.round((route.distance || 0) / 1000);
          const timeSec = route.duration || 0;
          const hours = Math.floor(timeSec / 3600);
          const mins = Math.round((timeSec % 3600) / 60);

          const result = {
            polyline: JSON.stringify(coords),
            distance: `${distKm} km`,
            duration: hours > 0 ? `${hours} hours ${mins} mins` : `${mins} mins`,
            start_address: typeof origin === 'string' ? origin : 'Origin Point',
            end_address: typeof destination === 'string' ? destination : 'Destination Point',
            start_location: { lat: originLat, lng: originLng },
            end_location: { lat: destLat, lng: destLng }
          };
          setCachedRoute(routeCacheKey, result);
          return result;
        }
      }
    } catch (err) {
      console.warn('[MapService] OSRM Routing API failed:', err.message);
    }

    if (!isDemoModeEnabled()) {
      return null;
    }

    // Demo-only approximate route metrics when offline/unreachable.
    const distanceKm = Math.round(haversineDistanceKm(originLat, originLng, destLat, destLng));
    const estimatedHours = Math.max(1, Math.round(distanceKm / 45));

    return {
      polyline: '',
      distance: `${distanceKm} km`,
      duration: `${estimatedHours} hours`,
      start_address: typeof origin === 'string' ? origin : 'Demo origin',
      end_address: typeof destination === 'string' ? destination : 'Demo destination',
      start_location: { lat: originLat, lng: originLng },
      end_location: { lat: destLat, lng: destLng },
      waypoints: knownWaypoints.map(w => ({ lat: w.lat, lng: w.lng, name: w.name }))
    };
  },

  /**
   * Parse baseline average speed (km/h) from saved route distance & duration strings,
   * clamped to [20, 90] km/h (falls back to 45 km/h if duration is missing).
   */
  getRouteBaselineSpeedKmh(distanceStr, durationStr) {
    const distMatch = typeof distanceStr === 'string' ? distanceStr.match(/(\d+(?:\.\d+)?)/) : null;
    const distKm = typeof distanceStr === 'number' ? distanceStr : (distMatch ? parseFloat(distMatch[1]) : 0);

    let durationHours = 0;
    if (typeof durationStr === 'number' && durationStr > 0) {
      durationHours = durationStr / 3600;
    } else if (typeof durationStr === 'string' && durationStr.trim()) {
      const hrMatch = durationStr.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)/i);
      const minMatch = durationStr.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)/i);
      const h = hrMatch ? parseFloat(hrMatch[1]) : 0;
      const m = minMatch ? parseFloat(minMatch[1]) : 0;
      durationHours = h + m / 60;
    }

    if (distKm > 0 && durationHours > 0) {
      return Math.min(90, Math.max(20, distKm / durationHours));
    }
    return 45;
  },

  /**
   * Compute rolling smoothed speed in km/h clamped to [20, 90].
   * - >= 2 valid positive samples: rolling average clamped [20, 90]
   * - 1 valid sample >= 5 km/h: use immediately clamped [20, 90]
   * - 0 moving samples: fall back immediately to baselineSpeedKmh (clamped [20, 90], default 45)
   */
  computeSmoothedSpeedKmh(speedHistory = [], currentSpeedKmh = null, baselineSpeedKmh = 45) {
    const samples = [];
    if (Array.isArray(speedHistory)) {
      for (const s of speedHistory) {
        const val = typeof s === 'object' && s !== null ? Number(s.speed) : Number(s);
        if (Number.isFinite(val) && val > 0) {
          samples.push(val);
        }
      }
    }
    if (samples.length === 0 && Number.isFinite(Number(currentSpeedKmh)) && Number(currentSpeedKmh) > 0) {
      samples.push(Number(currentSpeedKmh));
    }

    if (samples.length >= 2) {
      const avg = samples.reduce((sum, v) => sum + v, 0) / samples.length;
      return Math.min(90, Math.max(20, avg));
    }

    if (samples.length === 1 && samples[0] >= 5) {
      return Math.min(90, Math.max(20, samples[0]));
    }

    const fallback = Number.isFinite(Number(baselineSpeedKmh)) && Number(baselineSpeedKmh) > 0
      ? Number(baselineSpeedKmh)
      : 45;
    return Math.min(90, Math.max(20, fallback));
  },

  /**
   * Calculate ETA for an individual from current coordinate to destination.
   * Uses saved road polyline when available; marks legacy empty-polyline trips as estimates.
   */
  calculateIndividualEta(currentLat, currentLng, destLat, destLng, speedOrOptions = {}) {
    if (!isValidCoordinate(currentLat, currentLng) || !isValidCoordinate(destLat, destLng)) {
      return {
        distanceKm: 0,
        totalMinutes: null,
        formattedEta: 'ETA unavailable',
        etaAt: null,
        arrivalTimestamp: null,
        isEstimate: false
      };
    }

    const opts = typeof speedOrOptions === 'number'
      ? { currentSpeedKmh: speedOrOptions }
      : (speedOrOptions || {});

    const polylineCoords = parsePolyline(opts.routePolyline);
    let remainingKm;
    let isEstimate = false;

    if (polylineCoords) {
      remainingKm = remainingDistanceAlongPolylineKm(currentLat, currentLng, polylineCoords);
    }
    if (remainingKm === null || remainingKm === undefined) {
      remainingKm = haversineDistanceKm(currentLat, currentLng, destLat, destLng);
      isEstimate = true;
    }

    const baselineSpeed = Number.isFinite(Number(opts.baselineSpeedKmh)) && Number(opts.baselineSpeedKmh) > 0
      ? Number(opts.baselineSpeedKmh)
      : this.getRouteBaselineSpeedKmh(opts.tripDistance, opts.tripDuration);

    const effectiveSpeed = this.computeSmoothedSpeedKmh(opts.speedHistory, opts.currentSpeedKmh, baselineSpeed);

    const hours = remainingKm / effectiveSpeed;
    const totalMinutes = Math.round(hours * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    const etaAt = new Date(Date.now() + totalMinutes * 60 * 1000).toISOString();

    return {
      distanceKm: Math.round(remainingKm * 10) / 10,
      totalMinutes,
      formattedEta: h > 0 ? `${h}h ${m}m` : `${m} mins`,
      etaAt,
      arrivalTimestamp: etaAt,
      isEstimate,
      smoothedSpeedKmh: Math.round(effectiveSpeed * 10) / 10
    };
  },

  /**
   * Calculate Clustered Group ETA (80th percentile of active non-ARRIVED members' individual ETAs)
   */
  calculateGroupEta(activeMembers, destLat, destLng, options = {}) {
    if (!activeMembers || activeMembers.length === 0) {
      return {
        formattedEta: 'ETA unavailable',
        totalMinutes: null,
        etaAt: null,
        arrivalTimestamp: null,
        isEstimate: false
      };
    }

    const eligible = activeMembers.filter(m => m && m.status !== 'ARRIVED');
    if (eligible.length === 0) {
      return {
        formattedEta: 'Arrived',
        totalMinutes: 0,
        etaAt: new Date().toISOString(),
        arrivalTimestamp: new Date().toISOString(),
        isEstimate: false
      };
    }

    const memberEtas = [];
    let anyEstimate = false;

    for (const m of eligible) {
      if (Number.isFinite(m.etaMinutes) && m.etaMinutes >= 0) {
        memberEtas.push(m.etaMinutes);
        if (m.isEtaEstimate) anyEstimate = true;
      } else if (isValidCoordinate(m.latitude, m.longitude) && isValidCoordinate(destLat, destLng)) {
        const eta = this.calculateIndividualEta(m.latitude, m.longitude, destLat, destLng, {
          currentSpeedKmh: m.speed,
          speedHistory: m.speedHistory,
          routePolyline: options.routePolyline
        });
        if (Number.isFinite(eta.totalMinutes)) {
          memberEtas.push(eta.totalMinutes);
          if (eta.isEstimate) anyEstimate = true;
        }
      }
    }

    if (memberEtas.length === 0) {
      return {
        formattedEta: 'ETA unavailable',
        totalMinutes: null,
        etaAt: null,
        arrivalTimestamp: null,
        isEstimate: anyEstimate
      };
    }

    memberEtas.sort((a, b) => a - b);
    const slowestIndex = Math.min(memberEtas.length - 1, Math.floor(memberEtas.length * 0.8));
    const groupMinutes = memberEtas[slowestIndex];

    const h = Math.floor(groupMinutes / 60);
    const m = groupMinutes % 60;
    const etaAt = new Date(Date.now() + groupMinutes * 60 * 1000).toISOString();

    return {
      formattedEta: h > 0 ? `${h}h ${m}m` : `${m} mins`,
      totalMinutes: groupMinutes,
      etaAt,
      arrivalTimestamp: etaAt,
      isEstimate: anyEstimate
    };
  },

  /**
   * Search Nearby POIs (Petrol Stations and Hotels) around a geographic point using Geoapify Places API
   */
  async searchNearbyPOIs(latitude, longitude, radiusMeters = 1500) {
    if (!isValidCoordinate(latitude, longitude)) return [];

    const cacheKey = `poi:${latitude.toFixed(3)},${longitude.toFixed(3)}:${radiusMeters}`;
    if (poiCache.has(cacheKey)) {
      return poiCache.get(cacheKey);
    }

    const apiKey = getApiKey();
    const categories = ['service.vehicle.fuel', 'accommodation.hotel'];

    if (apiKey) {
      try {
        const url = `https://api.geoapify.com/v2/places?categories=${categories.join(',')}&filter=circle:${longitude},${latitude},${radiusMeters}&limit=12&apiKey=${apiKey}`;
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });

        if (response.ok) {
          const data = await response.json();
          if (data.features && data.features.length > 0) {
            const pois = data.features.map(f => {
              const p = f.properties;
              const isFuel = (p.categories || []).some(c => c.includes('fuel') || c.includes('gas'));
              const isHotel = (p.categories || []).some(c => c.includes('hotel') || c.includes('accommodation'));
              const distance = p.distance || Math.round(haversineDistanceKm(latitude, longitude, p.lat, p.lon) * 1000);

              return {
                id: p.place_id || `${p.lat},${p.lon}`,
                name: p.name || (isFuel ? 'Petrol Station' : 'Hotel / Lodging'),
                type: isFuel ? 'petrol' : isHotel ? 'hotel' : 'other',
                categoryText: isFuel ? 'Petrol Station' : 'Hotel',
                icon: isFuel ? '⛽' : '🏨',
                latitude: p.lat,
                longitude: p.lon,
                distanceMeters: distance,
                distanceText: distance < 1000 ? `${distance} m` : `${(distance / 1000).toFixed(1)} km`,
                address: p.formatted || p.address_line2 || ''
              };
            });

            poiCache.set(cacheKey, pois);
            return pois;
          }
        }
      } catch (err) {
        console.warn('[MapService] Geoapify Places API call failed:', err.message);
      }
    }

    if (!isDemoModeEnabled()) return [];

    // Demo-only curated corridor POIs for NH44 / NH21.
    const corridorPOIs = [
      { name: 'HP Petrol Pump (Sukhdev Hub)', type: 'petrol', icon: '⛽', lat: 29.0270, lng: 77.0710, address: 'NH44, Murthal' },
      { name: 'IndianOil Fuel Station', type: 'petrol', icon: '⛽', lat: 29.0255, lng: 77.0690, address: 'Murthal Chowk' },
      { name: 'Hotel Highway King', type: 'hotel', icon: '🏨', lat: 29.0280, lng: 77.0725, address: 'Murthal Corridor' },
      { name: 'Bharat Petroleum Oasis', type: 'petrol', icon: '⛽', lat: 29.6860, lng: 76.9910, address: 'Karnal Tollway' },
      { name: 'Karnal Haveli Resort', type: 'hotel', icon: '🏨', lat: 29.6870, lng: 76.9920, address: 'GT Road, Karnal' },
      { name: 'IndianOil Swarghat Hub', type: 'petrol', icon: '⛽', lat: 31.2340, lng: 76.7180, address: 'NH21 Swarghat' },
      { name: 'Himachal Tourism Hotel', type: 'hotel', icon: '🏨', lat: 31.3410, lng: 76.7610, address: 'Bilaspur' },
      { name: 'HP Petrol Pump Mandi', type: 'petrol', icon: '⛽', lat: 31.7090, lng: 76.9330, address: 'Mandi By-Pass' },
      { name: 'River View Resort', type: 'hotel', icon: '🏨', lat: 31.9590, lng: 77.1105, address: 'Kullu Valley' },
      { name: 'IndianOil Mall Road', type: 'petrol', icon: '⛽', lat: 32.2380, lng: 77.1870, address: 'Manali Town' },
      { name: 'Snow Valley Resort', type: 'hotel', icon: '🏨', lat: 32.2400, lng: 77.1895, address: 'Mall Road, Manali' }
    ];

    const matched = [];
    for (const cp of corridorPOIs) {
      const distM = Math.round(haversineDistanceKm(latitude, longitude, cp.lat, cp.lng) * 1000);
      if (distM <= radiusMeters) {
        matched.push({
          id: `fallback-${cp.lat}-${cp.lng}`,
          name: cp.name,
          type: cp.type,
          categoryText: cp.type === 'petrol' ? 'Petrol Station' : 'Hotel',
          icon: cp.icon,
          latitude: cp.lat,
          longitude: cp.lng,
          distanceMeters: distM,
          distanceText: distM < 1000 ? `${distM} m` : `${(distM / 1000).toFixed(1)} km`,
          address: cp.address
        });
      }
    }

    poiCache.set(cacheKey, matched);
    return matched;
  },

  /**
   * Search Route Corridor POIs along highway (fuel, hotel, food)
   */
  async searchRouteCorridorPOIs(originLat, originLng, destLat, destLng, routePolyline = null) {
    const oLat = Number(originLat);
    const oLng = Number(originLng);
    const dLat = Number(destLat);
    const dLng = Number(destLng);

    const apiKey = getApiKey();
    if (apiKey && isValidCoordinate(oLat, oLng) && isValidCoordinate(dLat, dLng)) {
      const cacheKey = `corridor:${oLat.toFixed(2)},${oLng.toFixed(2)}->${dLat.toFixed(2)},${dLng.toFixed(2)}`;
      if (poiCache.has(cacheKey)) {
        return poiCache.get(cacheKey);
      }

      try {
        const parsed = parsePolyline(routePolyline);
        const samplePoints = parsed && parsed.length >= 4
          ? [
              parsed[Math.floor(parsed.length * 0.25)],
              parsed[Math.floor(parsed.length * 0.5)],
              parsed[Math.floor(parsed.length * 0.75)]
            ]
          : [[(oLat + dLat) / 2, (oLng + dLng) / 2]];

        const categories = ['service.vehicle.fuel', 'accommodation.hotel', 'catering.restaurant', 'catering.fast_food'];
        const results = [];
        const seen = new Set();

        for (const [ptLat, ptLng] of samplePoints) {
          const url = `https://api.geoapify.com/v2/places?categories=${categories.join(',')}&filter=circle:${ptLng},${ptLat},5000&limit=12&apiKey=${apiKey}`;
          const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
          if (!response.ok) continue;
          const data = await response.json();
          for (const f of (data.features || [])) {
            const p = f.properties;
            const id = p.place_id || `${p.lat},${p.lon}`;
            if (seen.has(id)) continue;
            seen.add(id);

            const cats = p.categories || [];
            const isFuel = cats.some(c => c.includes('fuel') || c.includes('charging'));
            const isHotel = cats.some(c => c.includes('hotel') || c.includes('accommodation'));
            const category = isFuel ? 'fuel' : isHotel ? 'hotel' : 'food';
            const distStart = Math.round(haversineDistanceKm(oLat, oLng, p.lat, p.lon) * 10) / 10;

            results.push({
              id,
              name: p.name || (category === 'fuel' ? 'Fuel Station' : category === 'hotel' ? 'Hotel' : 'Restaurant'),
              category,
              type: category,
              brand: p.brand || p.operator || null,
              categoryText: category === 'fuel' ? 'Fuel Pump' : category === 'hotel' ? 'Hotel & Stay' : 'Food & Dining',
              lat: p.lat,
              lng: p.lon,
              latitude: p.lat,
              longitude: p.lon,
              distanceFromStartKm: distStart,
              detourMeters: Math.round(p.distance || 150),
              address: p.formatted || p.address_line2 || ''
            });
          }
        }

        if (results.length > 0) {
          poiCache.set(cacheKey, results);
          return results;
        }
      } catch (err) {
        console.warn('[MapService] Corridor POI lookup failed:', err.message);
      }
    }

    if (!isDemoModeEnabled()) return [];

    const defaultPOIs = [
      { id: 'poi-murthal-fuel', name: 'HP Petrol Pump (Sukhdev Hub)', brand: 'HPCL', category: 'fuel', type: 'fuel', categoryText: 'Fuel Pump', latitude: 29.0270, longitude: 77.0710, distanceFromStartKm: 46, detourMeters: 80, address: 'NH44 Murthal, Haryana' },
      { id: 'poi-murthal-food', name: 'Amrik Sukhdev Dhaba', brand: 'Sukhdev', category: 'food', type: 'food', categoryText: 'Food & Dining', latitude: 29.0264, longitude: 77.0702, distanceFromStartKm: 46, detourMeters: 50, address: 'NH44 Murthal, Haryana' },
      { id: 'poi-murthal-hotel', name: 'Hotel Highway King', brand: null, category: 'hotel', type: 'hotel', categoryText: 'Hotel & Stay', latitude: 29.0280, longitude: 77.0725, distanceFromStartKm: 47, detourMeters: 140, address: 'Murthal Corridor, Haryana' },
      { id: 'poi-karnal-food', name: "McDonald's Highway Oasis", brand: "McDonald's", category: 'food', type: 'food', categoryText: 'Food & Dining', latitude: 29.6852, longitude: 76.9902, distanceFromStartKm: 122, detourMeters: 90, address: 'Karnal Tollway, NH44' },
      { id: 'poi-karnal-fuel', name: 'Bharat Petroleum Oasis', brand: 'BPCL', category: 'fuel', type: 'fuel', categoryText: 'Fuel Pump', latitude: 29.6860, longitude: 76.9910, distanceFromStartKm: 122, detourMeters: 100, address: 'Karnal Highway Oasis' },
      { id: 'poi-karnal-hotel', name: 'Karnal Haveli Resort', brand: 'Haveli', category: 'hotel', type: 'hotel', categoryText: 'Hotel & Stay', latitude: 29.6870, longitude: 76.9920, distanceFromStartKm: 123, detourMeters: 160, address: 'GT Road, Karnal' },
      { id: 'poi-ambala-food', name: "Haldiram's Express NH44", brand: "Haldiram's", category: 'food', type: 'food', categoryText: 'Food & Dining', latitude: 30.3782, longitude: 76.7767, distanceFromStartKm: 201, detourMeters: 120, address: 'Ambala Cantt Highway' },
      { id: 'poi-chandigarh-food', name: 'Burger King Bypass', brand: 'Burger King', category: 'food', type: 'food', categoryText: 'Food & Dining', latitude: 30.7333, longitude: 76.7794, distanceFromStartKm: 245, detourMeters: 180, address: 'Chandigarh Bypass' },
      { id: 'poi-swarghat-fuel', name: 'IndianOil Swarghat Hub', brand: 'IndianOil', category: 'fuel', type: 'fuel', categoryText: 'Fuel Pump', latitude: 31.2340, longitude: 76.7180, distanceFromStartKm: 312, detourMeters: 70, address: 'NH21 Swarghat, HP' },
      { id: 'poi-bilaspur-hotel', name: 'Himachal Tourism Hotel', brand: 'HPTDC', category: 'hotel', type: 'hotel', categoryText: 'Hotel & Stay', latitude: 31.3410, longitude: 76.7610, distanceFromStartKm: 332, detourMeters: 150, address: 'Bilaspur Lake Road' },
      { id: 'poi-mandi-fuel', name: 'HP Petrol Pump Mandi', brand: 'HPCL', category: 'fuel', type: 'fuel', categoryText: 'Fuel Pump', latitude: 31.7090, longitude: 76.9330, distanceFromStartKm: 392, detourMeters: 90, address: 'Mandi Highway By-Pass' },
      { id: 'poi-kullu-hotel', name: 'River View Resort', brand: null, category: 'hotel', type: 'hotel', categoryText: 'Hotel & Stay', latitude: 31.9590, longitude: 77.1105, distanceFromStartKm: 446, detourMeters: 130, address: 'Kullu Valley Highway' },
      { id: 'poi-manali-food', name: 'Cafe 1947 Riverside', brand: null, category: 'food', type: 'food', categoryText: 'Food & Dining', latitude: 32.2485, longitude: 77.1815, distanceFromStartKm: 486, detourMeters: 110, address: 'Old Manali Road' },
      { id: 'poi-manali-fuel', name: 'IndianOil Fuel Station', brand: 'IndianOil', category: 'fuel', type: 'fuel', categoryText: 'Fuel Pump', latitude: 32.2380, longitude: 77.1870, distanceFromStartKm: 484, detourMeters: 60, address: 'Mall Road Approach, Manali' },
      { id: 'poi-manali-hotel', name: 'Snow Valley Resort', brand: null, category: 'hotel', type: 'hotel', categoryText: 'Hotel & Stay', latitude: 32.2400, longitude: 77.1895, distanceFromStartKm: 485, detourMeters: 120, address: 'Mall Road, Manali' }
    ];

    return defaultPOIs.map(p => ({ ...p, lat: p.latitude, lng: p.longitude }));
  }
};

export default mapService;
