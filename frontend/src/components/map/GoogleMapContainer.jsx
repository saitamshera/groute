import React, { useState, useRef, useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Fuel, BedDouble, Utensils, Plus } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import useTripStore, { selectTravelers } from '../../store/tripStore.js';
import useAuthStore from '../../store/authStore.js';
import MonogramAvatar, { getInitials, getAvatarPalette } from '../common/MonogramAvatar.jsx';

// Fix Leaflet default marker icon path issue in bundlers
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// ─── HTML Sanitization for Leaflet divIcon strings ────────────

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Custom Marker Icons ──────────────────────────────────────

function createTravelerIcon(traveler) {
  const isLeader = traveler.isLeader;
  const isStopped = traveler.status === 'STOPPED' || traveler.status === 'POSSIBLE_STOP';
  const isSplit = traveler.status === 'SPLIT' || traveler.status === 'FALLING_BEHIND';
  const isArrived = traveler.status === 'ARRIVED';
  const isOffRoute = traveler.status === 'OFF_ROUTE';

  let borderColor = '#1A73E8';
  if (isStopped) borderColor = '#D93025';
  if (isSplit) borderColor = '#E37400';
  if (isArrived) borderColor = '#188038';
  if (isOffRoute) borderColor = '#D93025';

  const initials = escapeHtml(getInitials(traveler.name));
  const palette = getAvatarPalette(traveler.name);

  return L.divIcon({
    className: 'leaflet-traveler-marker',
    html: `
      <div style="position:relative;width:34px;height:34px;transform:translate(-50%,-50%);">
        <div style="position:absolute;inset:-3px;background:${borderColor}26;border-radius:50%;z-index:0;"></div>
        <div style="position:absolute;inset:0;background:${palette.bg};border:2.5px ${isOffRoute ? 'dashed' : 'solid'} ${borderColor};border-radius:50%;box-shadow:0 1px 3px rgba(60,64,67,0.35);display:flex;align-items:center;justify-content:center;font-family:'Plus Jakarta Sans',sans-serif;font-weight:600;font-size:12px;color:${palette.text};z-index:1;">
          ${initials}
        </div>
        ${isLeader ? `<div style="position:absolute;top:-3px;right:-3px;width:11px;height:11px;background:#1A73E8;border:2px solid #FFFFFF;border-radius:50%;z-index:2;"></div>` : ''}
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createOriginIcon() {
  return L.divIcon({
    className: 'leaflet-origin-marker',
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
        <div style="width:24px;height:24px;background:#1e8e3e;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 1px 3px rgba(60,64,67,0.3);position:relative;">
          <div style="width:6px;height:6px;background:#fff;border-radius:50%;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);"></div>
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createDestinationIcon() {
  return L.divIcon({
    className: 'leaflet-dest-marker',
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
        <div style="width:24px;height:24px;background:#d93025;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 1px 3px rgba(60,64,67,0.3);position:relative;">
          <div style="width:6px;height:6px;background:#fff;border-radius:50%;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);"></div>
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function normalizePoiCategory(poi) {
  const raw = String(poi?.category || poi?.type || '').toLowerCase();
  if (raw === 'fuel' || raw === 'petrol') return 'fuel';
  if (raw === 'hotel') return 'hotel';
  if (raw === 'food') return 'food';
  return 'food';
}

function createPOIIcon(category) {
  const cat = normalizePoiCategory({ category });
  let bg = '#188038';
  let svgPath = `<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>`;
  if (cat === 'fuel') {
    bg = '#E37400';
    svgPath = `<line x1="3" x2="15" y1="22" y2="22"/><line x1="4" x2="14" y1="9" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>`;
  } else if (cat === 'hotel') {
    bg = '#1A73E8';
    svgPath = `<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>`;
  }

  return L.divIcon({
    className: 'leaflet-poi-marker',
    html: `
      <div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;background:${bg};color:#FFFFFF;border:2px solid #FFFFFF;border-radius:50%;box-shadow:0 1px 4px rgba(60,64,67,0.38);transform:translate(-50%,-50%);">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svgPath}</svg>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}


// ─── Map Camera Controller ────────────────────────────────────

function MapCameraController({ mapFocus, trip, travelers, stops, onManualDrag, bottomSheetHeight, isDrawerOpen, setMapInstance }) {
  const map = useMap();
  const isZoomingRef = useRef(false);
  const isDraggingRef = useRef(false);
  const lastZoomEndAtRef = useRef(0);
  const lastProcessedTimestamp = useRef(null);
  const hasMountedFitForTripRef = useRef(null);

  useEffect(() => {
    if (setMapInstance) setMapInstance(map);
    return () => {
      if (setMapInstance) setMapInstance(null);
    };
  }, [map, setMapInstance]);

  // Debounced map.invalidateSize() on resize, orientation, and drawer/sheet snaps
  useEffect(() => {
    let timer = null;
    const scheduleInvalidate = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        map.invalidateSize({ animate: false });
      }, 120);
    };

    scheduleInvalidate();
    window.addEventListener('resize', scheduleInvalidate);
    window.addEventListener('orientationchange', scheduleInvalidate);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('resize', scheduleInvalidate);
      window.removeEventListener('orientationchange', scheduleInvalidate);
    };
  }, [map, bottomSheetHeight, isDrawerOpen]);

  // Track manual user zoom/pan to avoid fighting live updates
  useMapEvents({
    dragstart: () => {
      isDraggingRef.current = true;
      if (onManualDrag) onManualDrag();
    },
    zoomstart: () => {
      isZoomingRef.current = true;
    },
    dragend: () => {
      isDraggingRef.current = false;
    },
    zoomend: () => {
      isZoomingRef.current = false;
      lastZoomEndAtRef.current = Date.now();
    }
  });

  useEffect(() => {
    const tripId = trip?.id || null;
    let shouldUpdateCamera = false;
    const currentTimestamp = mapFocus?.timestamp || null;

    if (currentTimestamp && currentTimestamp !== lastProcessedTimestamp.current) {
      shouldUpdateCamera = true;
      lastProcessedTimestamp.current = currentTimestamp;
    } else if (tripId && hasMountedFitForTripRef.current !== tripId && (travelers.length > 0 || trip)) {
      shouldUpdateCamera = true;
    }

    if (!shouldUpdateCamera) return;

    // Never fight user during active zoom/drag or within 900ms of zoomend
    const withinZoomCooldown = Date.now() - lastZoomEndAtRef.current < 900;
    if (isZoomingRef.current || isDraggingRef.current) {
      return;
    }
    if (withinZoomCooldown && !mapFocus?.force) {
      return;
    }

    if (mapFocus && typeof mapFocus.zoomDelta === 'number') {
      if (mapFocus.zoomDelta > 0) map.zoomIn(Math.abs(mapFocus.zoomDelta), { animate: true });
      else if (mapFocus.zoomDelta < 0) map.zoomOut(Math.abs(mapFocus.zoomDelta), { animate: true });
      hasMountedFitForTripRef.current = tripId;
      return;
    }

    if (mapFocus?.follow && mapFocus.lat && mapFocus.lng) {
      map.panTo([Number(mapFocus.lat), Number(mapFocus.lng)], { animate: true, duration: 0.35 });
      hasMountedFitForTripRef.current = tripId;
      return;
    }

    const isFitGroup = mapFocus ? mapFocus.fitGroup : true;

    if (isFitGroup) {
      const points = [];
      if (trip?.origin_lat) points.push([Number(trip.origin_lat), Number(trip.origin_lng)]);
      if (trip?.destination_lat) points.push([Number(trip.destination_lat), Number(trip.destination_lng)]);
      travelers.forEach(t => {
        if (t.latitude && t.longitude && !t.isSharingOff && t.status !== 'OFFLINE') {
          points.push([Number(t.latitude), Number(t.longitude)]);
        }
      });
      (stops || []).forEach(st => {
        if (st?.latitude && st?.longitude) {
          points.push([Number(st.latitude), Number(st.longitude)]);
        }
      });

      if (points.length > 0) {
        map.fitBounds(points, { padding: [50, 50], maxZoom: 14, animate: true, duration: 0.6 });
        hasMountedFitForTripRef.current = tripId;
      }
    } else if (mapFocus && mapFocus.lat && mapFocus.lng) {
      map.flyTo([Number(mapFocus.lat), Number(mapFocus.lng)], mapFocus.zoom || 14, { duration: 0.6 });
      hasMountedFitForTripRef.current = tripId;
    }
  }, [mapFocus, trip, travelers, stops, map]);

  return null;
}


// ─── Imperative Gliding Traveler Markers (60fps RAF) ─────────

function TravelerMarkersLayer({ visible, travelers, selectedMemberId, focusMember, setSelectedMemberId }) {
  const map = useMap();
  const markerMapRef = useRef(new Map()); // userId -> { marker, signature, rafId }

  useEffect(() => {
    const markerMap = markerMapRef.current;

    if (!visible) {
      for (const entry of markerMap.values()) {
        if (entry.rafId) cancelAnimationFrame(entry.rafId);
        entry.marker.remove();
      }
      markerMap.clear();
      return;
    }

    const activeIds = new Set();

    travelers.forEach((t) => {
      if (!t.latitude || !t.longitude || t.isSharingOff || t.status === 'OFFLINE') return;
      const targetLat = Number(t.latitude);
      const targetLng = Number(t.longitude);
      if (!Number.isFinite(targetLat) || !Number.isFinite(targetLng)) return;

      activeIds.add(t.id);
      const signature = `${t.name}|${t.status}|${t.isLeader}`;
      let entry = markerMap.get(t.id);

      if (!entry) {
        const marker = L.marker([targetLat, targetLng], {
          icon: createTravelerIcon(t)
        }).addTo(map);

        marker.on('click', () => {
          const curSelected = useTripStore.getState().selectedMemberId;
          if (curSelected === t.id) {
            setSelectedMemberId(null);
          } else {
            focusMember(t.id);
          }
        });

        entry = { marker, signature, rafId: null };
        markerMap.set(t.id, entry);
      } else {
        if (entry.signature !== signature) {
          entry.marker.setIcon(createTravelerIcon(t));
          entry.signature = signature;
        }

        const startLatLng = entry.marker.getLatLng();
        const dLat = targetLat - startLatLng.lat;
        const dLng = targetLng - startLatLng.lng;
        if (Math.abs(dLat) > 1e-6 || Math.abs(dLng) > 1e-6) {
          if (entry.rafId) cancelAnimationFrame(entry.rafId);
          const duration = 400;
          const startTime = performance.now();
          const startLat = startLatLng.lat;
          const startLng = startLatLng.lng;

          const animate = (now) => {
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            const eased = 1 - Math.pow(1 - progress, 2); // ease-out quad
            entry.marker.setLatLng([startLat + dLat * eased, startLng + dLng * eased]);
            if (progress < 1) {
              entry.rafId = requestAnimationFrame(animate);
            } else {
              entry.rafId = null;
            }
          };
          entry.rafId = requestAnimationFrame(animate);
        }
      }
    });

    // Remove markers for travelers no longer visible
    for (const [id, entry] of markerMap.entries()) {
      if (!activeIds.has(id)) {
        if (entry.rafId) cancelAnimationFrame(entry.rafId);
        entry.marker.remove();
        markerMap.delete(id);
      }
    }
  }, [map, visible, travelers, selectedMemberId, focusMember, setSelectedMemberId]);

  useEffect(() => {
    const markerMap = markerMapRef.current;
    return () => {
      for (const entry of markerMap.values()) {
        if (entry.rafId) cancelAnimationFrame(entry.rafId);
        entry.marker.remove();
      }
      markerMap.clear();
    };
  }, []);

  return null;
}

// ─── Route Fetcher (OSRM — free, follows real roads) ─────────

function useOSRMRoute(origin, destination, skip = false) {
  const [routeCoords, setRouteCoords] = useState(null);

  useEffect(() => {
    if (skip || !origin || !destination) return;

    const oLat = Number(origin.lat);
    const oLng = Number(origin.lng);
    const dLat = Number(destination.lat);
    const dLng = Number(destination.lng);

    if (!oLat || !dLat) return;

    const controller = new AbortController();
    // OSRM uses lng,lat format
    const url = `https://router.project-osrm.org/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?overview=full&geometries=geojson`;

    fetch(url, { signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        if (data.code === 'Ok' && data.routes?.[0]?.geometry?.coordinates) {
          // GeoJSON is [lng, lat] — Leaflet needs [lat, lng]
          const coords = data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
          setRouteCoords(coords);
          useTripStore.getState().setRouteCoords(coords);
        }
      })
      .catch(err => {
        if (err.name !== 'AbortError') {
          console.warn('[OSRMRoute] Failed to fetch road route:', err);
        }
      });

    return () => controller.abort();
  }, [skip, origin?.lat, origin?.lng, destination?.lat, destination?.lng]);

  return routeCoords;
}


// ─── Main Component ───────────────────────────────────────────

export function GoogleMapContainer(props = {}) {
  const {
    trip,
    members,
    liveLocations,
    onlineUserIds,
    connectionStatus,
    stops,
    pois: storePOIs,
    selectedPOI,
    setSelectedPOI,
    groupCenter,
    selectedMemberId,
    setSelectedMemberId,
    followingMemberId,
    setFollowingMemberId,
    focusMember,
    setSelectedStop,
    addPlannedStopFromPOI,
    mapFocus,
    setMapInstance,
    layerVisibility,
    toggleLayer,
    bottomSheetHeight,
    isDrawerOpen
  } = useTripStore(
    useShallow((s) => ({
      trip: s.trip,
      members: s.members,
      liveLocations: s.liveLocations,
      onlineUserIds: s.onlineUserIds,
      connectionStatus: s.connectionStatus,
      stops: s.stops,
      pois: s.pois,
      selectedPOI: s.selectedPOI,
      setSelectedPOI: s.setSelectedPOI,
      groupCenter: s.groupCenter,
      selectedMemberId: s.selectedMemberId,
      setSelectedMemberId: s.setSelectedMemberId,
      followingMemberId: s.followingMemberId,
      setFollowingMemberId: s.setFollowingMemberId,
      focusMember: s.focusMember,
      setSelectedStop: s.setSelectedStop,
      addPlannedStopFromPOI: s.addPlannedStopFromPOI,
      mapFocus: s.mapFocus,
      setMapInstance: s.setMapInstance,
      layerVisibility: s.layerVisibility,
      toggleLayer: s.toggleLayer,
      bottomSheetHeight: s.bottomSheetHeight,
      isDrawerOpen: s.isDrawerOpen
    }))
  );

  const rawPois = props?.pois !== undefined ? props.pois : storePOIs;
  const pois = Array.isArray(rawPois) ? rawPois : [];

  const currentUserId = useAuthStore((s) => s.user?.id);
  const travelers = useMemo(
    () =>
      selectTravelers(
        members,
        liveLocations,
        currentUserId,
        trip?.destination,
        onlineUserIds,
        connectionStatus === 'connected'
      ),
    [members, liveLocations, currentUserId, trip?.destination, onlineUserIds, connectionStatus]
  );

  // Route endpoints
  const origin = trip?.origin_lat ? { lat: trip.origin_lat, lng: trip.origin_lng } : null;
  const destination = trip?.destination_lat ? { lat: trip.destination_lat, lng: trip.destination_lng } : null;

  // Parse persisted route_polyline first; only fetch OSRM if missing/invalid
  const parsedPolyline = useMemo(() => {
    if (!trip?.route_polyline || typeof trip.route_polyline !== 'string') return null;
    try {
      const arr = JSON.parse(trip.route_polyline);
      if (Array.isArray(arr) && arr.length >= 2) {
        const valid = arr
          .map(pt => Array.isArray(pt) && pt.length >= 2 ? [Number(pt[0]), Number(pt[1])] : null)
          .filter(pt => pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1]));
        if (valid.length >= 2) return valid;
      }
    } catch {}
    return null;
  }, [trip?.route_polyline]);

  useEffect(() => {
    if (parsedPolyline) {
      useTripStore.getState().setRouteCoords(parsedPolyline);
    }
  }, [parsedPolyline]);

  // Fetch REAL road route geometry from OSRM only if trip.route_polyline is absent
  const osrmRoute = useOSRMRoute(origin, destination, Boolean(parsedPolyline));

  // Use parsed polyline or OSRM road geometry, else straight line fallback
  const routeCoords = parsedPolyline || osrmRoute || (origin && destination ? [[Number(origin.lat), Number(origin.lng)], [Number(destination.lat), Number(destination.lng)]] : []);

  // Initial center & zoom
  const center = useMemo(() => {
    if (groupCenter?.latitude) return [Number(groupCenter.latitude), Number(groupCenter.longitude)];
    if (trip?.origin_lat) return [Number(trip.origin_lat), Number(trip.origin_lng)];
    return [30.0, 77.0]; // Midpoint Delhi-Manali
  }, [groupCenter?.latitude, groupCenter?.longitude, trip?.origin_lat, trip?.origin_lng]);

  // Categorized POIs (Fuel, Hotels, Food)
  const fuelPOIs = pois.filter(p => normalizePoiCategory(p) === 'fuel');
  const hotelPOIs = pois.filter(p => normalizePoiCategory(p) === 'hotel');
  const foodPOIs = pois.filter(p => normalizePoiCategory(p) === 'food');

  return (
    <div className="relative w-full h-full">
      {/* Quick POI Filter Chips below TopTripBar */}
      <div className="absolute top-[68px] left-3 sm:left-4 z-20 flex items-center gap-1.5 pointer-events-auto">
        {[
          { key: 'fuel', label: 'Fuel', Icon: Fuel, activeColor: 'bg-[#FEF7E0] text-[#E37400] border-[#FEEFC3]' },
          { key: 'hotel', label: 'Hotels', Icon: BedDouble, activeColor: 'bg-[#E8F0FE] text-[#1A73E8] border-[#D2E3FC]' },
          { key: 'food', label: 'Food', Icon: Utensils, activeColor: 'bg-[#E6F4EA] text-[#188038] border-[#CEEAD6]' }
        ].map(({ key, label, Icon, activeColor }) => {
          const active = layerVisibility?.[key] !== false;
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleLayer(key)}
              className={`flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium shadow-gmap-sm border transition-colors touch-manipulation ${
                active ? activeColor : 'bg-white text-[#5F6368] border-[#E8EAED] hover:bg-[#F8F9FA]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <MapContainer
        center={center}
        zoom={7}
        preferCanvas={true}
        style={{ width: '100%', height: '100%' }}
        zoomControl={false}
        attributionControl={false}
        zoomSnap={0.5}
        zoomDelta={2}
        wheelPxPerZoomLevel={35}
        wheelDebounceTime={30}
        zoomAnimation={true}
        markerZoomAnimation={true}
        inertia={true}
        inertiaDeceleration={3000}
      >
        {/* Real Google Maps aesthetic tiles via OSM + CSS Filter */}
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />

        {/* Map camera controller (responds to store mapFocus changes) */}
        <MapCameraController
          mapFocus={mapFocus}
          trip={trip}
          travelers={travelers}
          stops={stops}
          onManualDrag={() => setFollowingMemberId(null)}
          bottomSheetHeight={bottomSheetHeight}
          isDrawerOpen={isDrawerOpen}
          setMapInstance={setMapInstance}
        />

        {/* ─── ROUTE LAYER ─── */}
        {layerVisibility?.route && routeCoords.length > 0 && (
          <>
            {/* White casing stroke for contrast */}
            <Polyline
              positions={routeCoords}
              pathOptions={{
                color: '#ffffff',
                weight: 10,
                opacity: 0.9,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
            {/* Main route line */}
            <Polyline
              positions={routeCoords}
              pathOptions={{
                color: '#1a73e8',
                weight: 6,
                opacity: 1,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </>
        )}

        {/* ─── CUSTOM TRAVELER ROUTES ─── */}
        {layerVisibility?.route && travelers.map(t => {
          if (!t.assigned_route_polyline) return null;
          let coords = [];
          try {
            coords = JSON.parse(t.assigned_route_polyline);
            if (!Array.isArray(coords)) return null;
          } catch (e) {
            return null;
          }
          return (
            <Polyline
              key={`route-${t.id}`}
              positions={coords}
              pathOptions={{
                color: '#fbbc04', // Distinct color for alternative member routes
                weight: 4,
                opacity: 0.8,
                lineCap: 'round',
                lineJoin: 'round',
                dashArray: '5, 5'
              }}
            />
          );
        })}

        {/* ─── ORIGIN MARKER ─── */}
        {origin && (
          <Marker
            position={[Number(origin.lat), Number(origin.lng)]}
            icon={createOriginIcon()}
          >
            <Popup>
              <div style={{ fontFamily: 'system-ui', fontSize: '13px' }}>
                <strong>Origin</strong><br/>
                {trip?.origin || 'Trip Start'}
              </div>
            </Popup>
          </Marker>
        )}

        {/* ─── DESTINATION MARKER ─── */}
        {destination && (
          <Marker
            position={[Number(destination.lat), Number(destination.lng)]}
            icon={createDestinationIcon()}
          >
            <Popup>
              <div style={{ fontFamily: 'system-ui', fontSize: '13px' }}>
                <strong>Destination</strong><br/>
                {trip?.destination || 'Trip Destination'}
              </div>
            </Popup>
          </Marker>
        )}

        {/* ─── TRAVELER MARKERS (Imperative 60fps gliding) ─── */}
        <TravelerMarkersLayer
          visible={Boolean(layerVisibility?.members)}
          travelers={travelers}
          selectedMemberId={selectedMemberId}
          focusMember={focusMember}
          setSelectedMemberId={setSelectedMemberId}
        />

        {/* ─── SPLIT CONNECTOR LINES ─── */}
        {layerVisibility?.members && travelers.map(t => {
          if (!t.latitude || !t.longitude) return null;
          const isSplit = t.status === 'SPLIT' || t.status === 'FALLING_BEHIND';
          if (!isSplit || !groupCenter?.latitude) return null;

          return (
            <Polyline
              key={`split-${t.id}`}
              positions={[
                [Number(groupCenter.latitude), Number(groupCenter.longitude)],
                [Number(t.latitude), Number(t.longitude)]
              ]}
              pathOptions={{
                color: '#f9ab00',
                weight: 2,
                opacity: 0.8,
                dashArray: '8, 6',
              }}
            />
          );
        })}

        {/* ─── STOP MARKERS ─── */}
        {layerVisibility?.stops && (stops || []).map(stop => (
          <Marker
            key={stop.id}
            position={[Number(stop.latitude), Number(stop.longitude)]}
            eventHandlers={{ click: () => setSelectedStop(stop) }}
          >
            <Popup>
              <div style={{ fontFamily: 'system-ui', fontSize: '12px' }}>
                <strong>Stop</strong><br/>
                {stop.location_name || 'Rest Point'}
              </div>
            </Popup>
          </Marker>
        ))}

        {/* ─── FUEL POI MARKERS ─── */}
        {layerVisibility?.fuel !== false && fuelPOIs.map(poi => (
          <Marker
            key={poi.id}
            position={[Number(poi.latitude ?? poi.lat), Number(poi.longitude ?? poi.lng)]}
            icon={createPOIIcon('fuel')}
            eventHandlers={{ click: () => setSelectedPOI(poi) }}
          >
            <Tooltip direction="top" offset={[0, -14]}>{poi.name}</Tooltip>
          </Marker>
        ))}

        {/* ─── HOTEL POI MARKERS ─── */}
        {layerVisibility?.hotel !== false && hotelPOIs.map(poi => (
          <Marker
            key={poi.id}
            position={[Number(poi.latitude ?? poi.lat), Number(poi.longitude ?? poi.lng)]}
            icon={createPOIIcon('hotel')}
            eventHandlers={{ click: () => setSelectedPOI(poi) }}
          >
            <Tooltip direction="top" offset={[0, -14]}>{poi.name}</Tooltip>
          </Marker>
        ))}

        {/* ─── FOOD POI MARKERS ─── */}
        {layerVisibility?.food !== false && foodPOIs.map(poi => (
          <Marker
            key={poi.id}
            position={[Number(poi.latitude ?? poi.lat), Number(poi.longitude ?? poi.lng)]}
            icon={createPOIIcon('food')}
            eventHandlers={{ click: () => setSelectedPOI(poi) }}
          >
            <Tooltip direction="top" offset={[0, -14]}>{poi.name}</Tooltip>
          </Marker>
        ))}
      </MapContainer>

      {/* ─── FLOATING SELECTED TRAVELER CARD ─── */}
      {selectedMemberId && (() => {
        const sel = travelers.find(t => t.id === selectedMemberId);
        if (!sel) return null;
        const isStopped = sel.status === 'STOPPED' || sel.status === 'POSSIBLE_STOP';
        const isSplit = sel.status === 'SPLIT' || sel.status === 'FALLING_BEHIND';
        const isArrived = sel.status === 'ARRIVED';

        const contextLine = isArrived
          ? `Arrived${sel.arrivedAtTimeText ? ` at ${sel.arrivedAtTimeText}` : ''}`
          : isStopped
          ? `Stopped${sel.stopDurationText ? ` · ${sel.stopDurationText}` : ''}${sel.stoppedLocationName ? ` · ${sel.stoppedLocationName}` : ''}`
          : sel.status === 'OFF_ROUTE'
          ? 'Off assigned route'
          : `${sel.isLeader ? 'Leader' : (sel.relativePositionText || 'With group')} · ${Math.round(sel.speed || 0)} km/h`;

        return (
          <div className="absolute bottom-[calc(var(--sheet-h,56px)+12px)] md:bottom-6 left-3 sm:left-4 z-[1000] max-w-[calc(100vw-24px)] sm:max-w-xs w-full bg-white border border-[#E8EAED] p-3.5 rounded-2xl shadow-gmap space-y-2.5 pointer-events-auto text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <MonogramAvatar name={sel.name} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="font-display text-sm font-semibold text-[#202124] truncate">{sel.name}</h4>
                    {sel.isLeader && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E8F0FE] text-[#1A73E8]">Leader</span>
                    )}
                    {sel.isMe && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F3F4] text-[#5F6368]">You</span>
                    )}
                    {followingMemberId === sel.id && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E6F4EA] text-[#188038]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#188038] animate-pulse" />
                        Following
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#5F6368] truncate tabular-nums mt-0.5">{contextLine}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMemberId(null)}
                className="p-1 text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] rounded-full text-xs font-medium"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[#E8EAED] text-xs">
              <div className="bg-[#F8F9FA] p-2 rounded-xl text-center">
                <span className="text-[10px] text-[#5F6368] block">Status</span>
                <span className={`font-medium text-xs ${isArrived ? 'text-[#188038]' : sel.status === 'OFF_ROUTE' || isStopped ? 'text-[#D93025]' : isSplit ? 'text-[#E37400]' : 'text-[#188038]'}`}>
                  {isArrived ? 'Arrived' : sel.status === 'OFF_ROUTE' ? 'Off route' : isStopped ? 'Stopped' : isSplit ? 'Behind' : 'Moving'}
                </span>
              </div>
              <div className="bg-[#F8F9FA] p-2 rounded-xl text-center">
                <span className="text-[10px] text-[#5F6368] block">Speed</span>
                <span className="font-display font-semibold text-xs text-[#202124] tabular-nums">{isArrived || isStopped ? '0' : Math.round(sel.speed || 0)} km/h</span>
              </div>
              <div className="bg-[#F8F9FA] p-2 rounded-xl text-center">
                <span className="text-[10px] text-[#5F6368] block">ETA</span>
                <span className="font-display font-semibold text-xs text-[#188038] tabular-nums truncate block">
                  {isArrived ? 'Arrived' : (sel.eta || 'N/A')}
                </span>
              </div>
            </div>

            {isStopped && (sel.nearbyPetrol || sel.nearbyHotel) && (
              <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] text-[#5F6368]">
                {sel.nearbyPetrol && (
                  <span className="bg-[#F8F9FA] px-2 py-0.5 rounded-md border border-[#E8EAED]">
                    Fuel: {sel.nearbyPetrol.name} ({sel.nearbyPetrol.distanceText})
                  </span>
                )}
                {sel.nearbyHotel && (
                  <span className="bg-[#F8F9FA] px-2 py-0.5 rounded-md border border-[#E8EAED]">
                    Stay: {sel.nearbyHotel.name} ({sel.nearbyHotel.distanceText})
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* ─── FLOATING SELECTED POI CARD ─── */}
      {selectedPOI && (() => {
        const cat = normalizePoiCategory(selectedPOI);
        const badgeStyle = cat === 'fuel'
          ? 'bg-[#FEF7E0] text-[#E37400]'
          : cat === 'hotel'
          ? 'bg-[#E8F0FE] text-[#1A73E8]'
          : 'bg-[#E6F4EA] text-[#188038]';
        const IconComp = cat === 'fuel' ? Fuel : cat === 'hotel' ? BedDouble : Utensils;
        const catLabel = cat === 'fuel' ? 'Fuel Pump' : cat === 'hotel' ? 'Hotel & Stay' : 'Food & Dining';

        return (
          <div className="absolute bottom-[calc(var(--sheet-h,56px)+12px)] md:bottom-6 left-3 sm:left-4 z-[1000] max-w-[calc(100vw-24px)] sm:max-w-xs w-full bg-white border border-[#E8EAED] p-3.5 rounded-2xl shadow-gmap pointer-events-auto text-xs space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${badgeStyle}`}>
                  <IconComp className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <h4 className="font-display text-sm font-semibold text-[#202124] truncate">{selectedPOI.name}</h4>
                  <p className="text-[11px] text-[#5F6368] truncate tabular-nums">
                    {catLabel}
                    {selectedPOI.distanceFromStartKm ? ` · ${selectedPOI.distanceFromStartKm} km from start` : ''}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedPOI(null)} className="p-1 text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] rounded-full text-xs">✕</button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8EAED]">
              <span className="text-[11px] text-[#5F6368] truncate">{selectedPOI.address || 'Along route'}</span>
              <button
                type="button"
                onClick={() => addPlannedStopFromPOI(selectedPOI)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white text-xs font-medium shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Add as Stop</span>
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default GoogleMapContainer;
