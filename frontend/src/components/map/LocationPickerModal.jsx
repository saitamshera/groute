import React, { useState, useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { X, MapPin, Check, Loader2, LocateFixed } from 'lucide-react';
import { formatReverseGeocodeAddress } from '../common/LocationInput.jsx';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

function MapResizeHandler({ defaultLocation, mapRef }) {
  const map = useMap();
  useEffect(() => {
    if (mapRef) mapRef.current = map;
    const t = setTimeout(() => {
      map.invalidateSize({ animate: false });
      const lat = Number(defaultLocation?.lat);
      const lng = Number(defaultLocation?.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        map.setView([lat, lng], 14, { animate: false });
      }
    }, 80);
    return () => clearTimeout(t);
  }, [map, defaultLocation?.lat, defaultLocation?.lng, mapRef]);
  return null;
}

function MapClickHandler({ setPosition, setAddress, setIsGeocoding }) {
  useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;
      setPosition([lat, lng]);
      setIsGeocoding(true);

      fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`)
        .then(res => res.json())
        .then(data => {
          setAddress(data ? formatReverseGeocodeAddress(data) : 'Pinned location');
        })
        .catch(() => {
          setAddress('Pinned location');
        })
        .finally(() => setIsGeocoding(false));
    },
  });
  return null;
}

export default function LocationPickerModal({ isOpen, onClose, onLocationSelected, defaultLocation }) {
  const [position, setPosition] = useState(null);
  const [address, setAddress] = useState('');
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const mapRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      if (defaultLocation && defaultLocation.lat && defaultLocation.lng) {
        setPosition([Number(defaultLocation.lat), Number(defaultLocation.lng)]);
        setAddress(defaultLocation.address || '');
      } else {
        setPosition(null);
        setAddress('');
      }
    }
  }, [isOpen, defaultLocation]);

  if (!isOpen) return null;

  const handleUseMyLocation = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude);
        const lng = Number(pos.coords.longitude);
        setPosition([lat, lng]);
        if (mapRef.current) {
          mapRef.current.flyTo([lat, lng], 15, { animate: true, duration: 0.6 });
        }
        setIsGeocoding(true);
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
          const data = await res.json();
          setAddress(data ? formatReverseGeocodeAddress(data) : 'Current Location');
        } catch {
          setAddress('Current Location');
        } finally {
          setIsGeocoding(false);
          setIsLocating(false);
        }
      },
      () => {
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleConfirm = () => {
    if (position) {
      onLocationSelected({
        lat: position[0],
        lng: position[1],
        address: address
      });
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/30 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-3xl overflow-hidden shadow-gmap border border-[#E8EAED] flex flex-col h-[88dvh] sm:h-[80vh] max-h-[800px] pb-[env(safe-area-inset-bottom,0px)] sm:pb-0">
        <div className="w-8 h-1 bg-[#DADCE0] rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E8EAED] shrink-0">
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-[#202124]">Pick Location on Map</h2>
            <p className="text-xs text-[#5F6368]">Tap anywhere on the map to drop a pin.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] rounded-full flex items-center justify-center transition-colors touch-manipulation"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Map Container */}
        <div className="flex-1 relative w-full bg-[#F8F9FA]">
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={isLocating}
            className="absolute top-3 right-3 z-[1000] flex items-center gap-1.5 h-9 px-3 rounded-full bg-white hover:bg-[#F8F9FA] text-[#1A73E8] text-xs font-medium shadow-gmap border border-[#E8EAED] transition-colors disabled:opacity-60"
          >
            {isLocating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
            <span>Use My Location</span>
          </button>

          <MapContainer
            center={position || [22.0, 79.0]}
            zoom={position ? 14 : 5}
            style={{ width: '100%', height: '100%' }}
            zoomControl={true}
            zoomSnap={0.5}
            zoomDelta={2}
            wheelPxPerZoomLevel={35}
            wheelDebounceTime={30}
            inertia={true}
            inertiaDeceleration={3000}
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              maxZoom={19}
            />
            <MapResizeHandler
              defaultLocation={defaultLocation}
              mapRef={mapRef}
            />
            <MapClickHandler
              setPosition={setPosition}
              setAddress={setAddress}
              setIsGeocoding={setIsGeocoding}
            />
            {position && <Marker position={position} />}
          </MapContainer>
        </div>

        {/* Footer / Selected Address */}
        <div className="p-4 sm:p-5 bg-white border-t border-[#E8EAED] shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-start gap-2.5 p-3 bg-[#F8F9FA] border border-[#E8EAED] rounded-xl">
                <MapPin className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="min-w-0 flex-1">
                  {isGeocoding ? (
                    <div className="flex items-center gap-2 text-[#5F6368]">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="text-xs font-medium">Finding address…</span>
                    </div>
                  ) : position ? (
                    <p className="text-xs font-medium text-[#202124] break-words line-clamp-2">{address || 'Pinned location'}</p>
                  ) : (
                    <p className="text-xs text-[#5F6368]">No location selected yet</p>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              disabled={!position || isGeocoding}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 w-full sm:w-auto touch-manipulation"
            >
              <Check className="w-4 h-4" strokeWidth={2} />
              <span>Confirm Location</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
