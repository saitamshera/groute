import React, { useState } from 'react';
import {
  Crosshair,
  Compass,
  Plus,
  Minus,
  Layers,
  Check,
  Sliders,
  Radio,
  MapPin,
  Users,
  Fuel,
  BedDouble,
  Utensils
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import useTripStore from '../../store/tripStore.js';
import useAuthStore from '../../store/authStore.js';

export function FloatingMapControls({ showSimPanel, setShowSimPanel }) {
  const {
    fitConvoy,
    focusLocation,
    zoomMap,
    mapInstance,
    liveLocations,
    layerVisibility,
    toggleLayer,
    isDrawerOpen,
    isDrawerResizing,
    desktopDrawerOverlapsControls
  } = useTripStore(
    useShallow((s) => ({
      fitConvoy: s.fitConvoy,
      focusLocation: s.focusLocation,
      zoomMap: s.zoomMap,
      mapInstance: s.mapInstance,
      liveLocations: s.liveLocations,
      layerVisibility: s.layerVisibility,
      toggleLayer: s.toggleLayer,
      isDrawerOpen: s.isDrawerOpen,
      isDrawerResizing: s.isDrawerResizing,
      desktopDrawerOverlapsControls: s.desktopDrawerOverlapsControls
    }))
  );
  const userId = useAuthStore((s) => s.user?.id);

  const [isLayerMenuOpen, setIsLayerMenuOpen] = useState(false);

  const handleLocateMe = () => {
    if (userId && liveLocations[userId]?.latitude) {
      const loc = liveLocations[userId];
      focusLocation(loc.latitude, loc.longitude, 16);
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => focusLocation(pos.coords.latitude, pos.coords.longitude, 16),
        () => fitConvoy()
      );
    } else {
      fitConvoy();
    }
  };

  return (
    <div
      className={`absolute bottom-[calc(var(--sheet-h,56px)+12px)] md:bottom-6 z-20 flex flex-col items-end gap-2.5 pointer-events-auto ${
        isDrawerResizing ? 'transition-none' : 'transition-all duration-150'
      } ${
        isDrawerOpen && desktopDrawerOverlapsControls ? 'right-3 md:right-[calc(var(--sheet-w,380px)+28px)]' : 'right-3 md:right-4'
      }`}
    >
      {/* Layer Visibility Menu Popup */}
      {isLayerMenuOpen && (
        <div className="bg-white p-3 rounded-2xl shadow-gmap border border-[#E8EAED] mb-1 w-52 space-y-1 text-xs">
          <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-[#E8EAED]">
            <span className="font-medium text-[#5F6368] uppercase tracking-wider text-[10px]">
              Map Layers
            </span>
            <button
              type="button"
              onClick={() => setIsLayerMenuOpen(false)}
              className="text-[#5F6368] hover:text-[#202124] text-xs font-medium px-1"
            >
              Done
            </button>
          </div>

          {[
            { key: 'route', label: 'Highway route', Icon: Radio },
            { key: 'members', label: 'Travelers', Icon: Users },
            { key: 'stops', label: 'Stops', Icon: MapPin },
            { key: 'fuel', label: 'Fuel pumps', Icon: Fuel },
            { key: 'hotel', label: 'Hotels', Icon: BedDouble },
            { key: 'food', label: 'Food & dining', Icon: Utensils }
          ].map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleLayer(key)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[#F1F3F4] transition-colors text-[#202124]"
            >
              <span className="flex items-center gap-2 font-normal">
                <Icon className="w-4 h-4 text-[#5F6368]" strokeWidth={1.75} />
                <span>{label}</span>
              </span>
              {layerVisibility?.[key] && <Check className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowSimPanel(!showSimPanel)}
            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[#F1F3F4] transition-colors text-[#202124] pt-2 mt-1 border-t border-[#E8EAED]"
          >
            <span className="flex items-center gap-2 font-normal">
              <Sliders className="w-4 h-4 text-[#5F6368]" strokeWidth={1.75} />
              <span>Demo controls</span>
            </span>
            {showSimPanel && <Check className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />}
          </button>
        </div>
      )}

      {/* Layer Button */}
      <button
        type="button"
        onClick={() => setIsLayerMenuOpen(!isLayerMenuOpen)}
        title="Map Layers"
        aria-label="Map Layers"
        className={`w-10 h-10 rounded-full shadow-gmap flex items-center justify-center transition-colors ${
          isLayerMenuOpen
            ? 'bg-[#E8F0FE] text-[#1A73E8]'
            : 'bg-white text-[#5F6368] hover:text-[#202124] hover:bg-[#F8F9FA]'
        }`}
      >
        <Layers className="w-[18px] h-[18px]" strokeWidth={1.75} />
      </button>

      {/* Fit Group Convoy Button */}
      <button
        type="button"
        onClick={fitConvoy}
        title="Show Entire Convoy"
        aria-label="Show Entire Convoy"
        className="w-10 h-10 rounded-full bg-white text-[#5F6368] hover:text-[#202124] hover:bg-[#F8F9FA] shadow-gmap flex items-center justify-center transition-colors"
      >
        <Compass className="w-[18px] h-[18px]" strokeWidth={1.75} />
      </button>

      {/* Locate Me Button */}
      <button
        type="button"
        onClick={handleLocateMe}
        title="Center on My Location"
        aria-label="Center on My Location"
        className="w-10 h-10 rounded-full bg-white text-[#5F6368] hover:text-[#202124] hover:bg-[#F8F9FA] shadow-gmap flex items-center justify-center transition-colors"
      >
        <Crosshair className="w-[18px] h-[18px]" strokeWidth={1.75} />
      </button>

      {/* Combined Vertical Zoom Pill */}
      <div className="bg-white shadow-gmap rounded-full overflow-hidden flex flex-col">
        <button
          type="button"
          onClick={() => (mapInstance ? mapInstance.zoomIn(2, { animate: true }) : zoomMap(2))}
          title="Zoom In"
          aria-label="Zoom In"
          className="w-10 h-10 flex items-center justify-center text-[#5F6368] hover:bg-[#F8F9FA] hover:text-[#202124] border-b border-[#E8EAED] transition-colors"
        >
          <Plus className="w-[18px] h-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={() => (mapInstance ? mapInstance.zoomOut(2, { animate: true }) : zoomMap(-2))}
          title="Zoom Out"
          aria-label="Zoom Out"
          className="w-10 h-10 flex items-center justify-center text-[#5F6368] hover:bg-[#F8F9FA] hover:text-[#202124] transition-colors"
        >
          <Minus className="w-[18px] h-[18px]" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

export default FloatingMapControls;
