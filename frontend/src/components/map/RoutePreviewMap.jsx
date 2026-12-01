import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const originPinIcon = L.divIcon({
  className: 'leaflet-origin-marker',
  html: `<div style="width:14px;height:14px;border-radius:50%;background:#188038;border:2.5px solid #FFFFFF;box-shadow:0 1px 4px rgba(60,64,67,0.4);transform:translate(-50%,-50%);"></div>`,
  iconSize: [0, 0],
  iconAnchor: [0, 0]
});

const destPinIcon = L.divIcon({
  className: 'leaflet-dest-marker',
  html: `<div style="width:14px;height:14px;border-radius:50%;background:#D93025;border:2.5px solid #FFFFFF;box-shadow:0 1px 4px rgba(60,64,67,0.4);transform:translate(-50%,-50%);"></div>`,
  iconSize: [0, 0],
  iconAnchor: [0, 0]
});

function FitRouteBounds({ points }) {
  const map = useMap();

  useEffect(() => {
    if (!points || points.length === 0) return;
    const timer = setTimeout(() => {
      map.invalidateSize({ animate: false });
      if (points.length >= 2) {
        map.fitBounds(points, { padding: [36, 36], maxZoom: 13, animate: false });
      } else {
        map.setView(points[0], 11, { animate: false });
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [map, points]);

  return null;
}

export function RoutePreviewMap({
  origin,
  destination,
  polylineCoords = [],
  interactive = true,
  className = 'w-full h-full'
}) {
  const originPos = useMemo(() => {
    const lat = Number(origin?.lat);
    const lng = Number(origin?.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? [lat, lng] : null;
  }, [origin?.lat, origin?.lng]);

  const destPos = useMemo(() => {
    const lat = Number(destination?.lat);
    const lng = Number(destination?.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? [lat, lng] : null;
  }, [destination?.lat, destination?.lng]);

  const routePositions = useMemo(() => {
    if (Array.isArray(polylineCoords) && polylineCoords.length >= 2) {
      return polylineCoords;
    }
    if (originPos && destPos) {
      return [originPos, destPos];
    }
    return [];
  }, [polylineCoords, originPos, destPos]);

  const boundsPoints = useMemo(() => {
    if (routePositions.length >= 2) return routePositions;
    const pts = [];
    if (originPos) pts.push(originPos);
    if (destPos) pts.push(destPos);
    return pts;
  }, [routePositions, originPos, destPos]);

  const center = originPos || destPos || [28.6315, 77.2167];

  return (
    <div className={`relative bg-[#F1F3F4] overflow-hidden ${className}`}>
      <MapContainer
        center={center}
        zoom={7}
        style={{ width: '100%', height: '100%' }}
        zoomControl={interactive}
        attributionControl={false}
        dragging={interactive}
        scrollWheelZoom={interactive}
        doubleClickZoom={interactive}
        touchZoom={interactive}
        zoomSnap={0.5}
        zoomDelta={2}
        wheelPxPerZoomLevel={35}
        wheelDebounceTime={30}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <FitRouteBounds points={boundsPoints} />

        {routePositions.length >= 2 && (
          <>
            <Polyline
              positions={routePositions}
              pathOptions={{ color: '#FFFFFF', weight: 8, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }}
            />
            <Polyline
              positions={routePositions}
              pathOptions={{ color: '#1A73E8', weight: 4.5, opacity: 1, lineCap: 'round', lineJoin: 'round' }}
            />
          </>
        )}

        {originPos && <Marker position={originPos} icon={originPinIcon} />}
        {destPos && <Marker position={destPos} icon={destPinIcon} />}
      </MapContainer>
    </div>
  );
}

export default RoutePreviewMap;
