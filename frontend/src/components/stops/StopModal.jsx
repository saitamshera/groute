import React from 'react';
import { X, Clock, User, Compass, OctagonAlert, Fuel, BedDouble } from 'lucide-react';
import useTripStore from '../../store/tripStore.js';
import { formatTime, formatDuration } from '../../utils/formatters.js';

export function StopModal() {
  const selectedStop = useTripStore((s) => s.selectedStop);
  const setSelectedStop = useTripStore((s) => s.setSelectedStop);
  const focusStop = useTripStore((s) => s.focusStop);

  if (!selectedStop) return null;

  const isOngoing = !selectedStop.ended_at;

  const handleFocus = () => {
    focusStop(selectedStop);
    setSelectedStop(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/30 backdrop-blur-[2px]">
      <div className="relative w-full sm:max-w-md bg-white border border-[#E8EAED] rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-6 shadow-gmap max-h-[90dvh] overflow-y-auto">
        <div className="w-8 h-1 bg-[#DADCE0] rounded-full mx-auto mb-3 sm:hidden" />

        <button
          type="button"
          onClick={() => setSelectedStop(null)}
          aria-label="Close"
          className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors touch-manipulation"
        >
          <X className="w-5 h-5" strokeWidth={1.75} />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4 pr-8">
          <div className="w-11 h-11 rounded-full bg-[#FCE8E6] text-[#D93025] flex items-center justify-center shrink-0">
            <OctagonAlert className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#D93025] px-2 py-0.5 rounded-full bg-[#FCE8E6]">
              {isOngoing ? 'Active Stop' : 'Recorded Stop'}
            </span>
            <h3 className="font-display text-base font-semibold text-[#202124] mt-1 leading-tight truncate">
              {selectedStop.location_name || 'Highway Rest Point'}
            </h3>
          </div>
        </div>

        {/* Details */}
        <div className="divide-y divide-[#E8EAED] bg-[#F8F9FA] px-4 rounded-xl border border-[#E8EAED] text-xs">
          <div className="py-2.5 flex items-center justify-between">
            <span className="text-[#5F6368] flex items-center gap-2">
              <User className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} /> Traveler
            </span>
            <span className="font-medium text-[#202124]">
              {selectedStop.user_name || 'Group Member'}
            </span>
          </div>

          <div className="py-2.5 flex items-center justify-between">
            <span className="text-[#5F6368] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#E37400]" strokeWidth={1.75} /> Started At
            </span>
            <span className="text-[#202124] tabular-nums">
              {formatTime(selectedStop.started_at)}
            </span>
          </div>

          {selectedStop.ended_at && (
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[#5F6368] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#188038]" strokeWidth={1.75} /> Resumed At
              </span>
              <span className="text-[#202124] tabular-nums">
                {formatTime(selectedStop.ended_at)}
              </span>
            </div>
          )}

          <div className="py-2.5 flex items-center justify-between">
            <span className="text-[#5F6368] font-medium">Duration</span>
            <span className="font-display font-semibold text-[#D93025] tabular-nums text-sm">
              {isOngoing ? 'Currently Stopped' : formatDuration(selectedStop.duration_seconds)}
            </span>
          </div>
        </div>

        {/* Nearby POIs */}
        {(selectedStop.metadata?.nearbyPetrol || selectedStop.metadata?.nearbyHotel) && (
          <div className="mt-3 space-y-1.5 text-xs">
            <span className="text-[11px] font-medium text-[#5F6368] block">Nearby Route Services</span>
            {selectedStop.metadata?.nearbyPetrol && (
              <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-[#E8EAED]">
                <span className="flex items-center gap-2 font-medium text-[#202124] truncate">
                  <Fuel className="w-3.5 h-3.5 text-[#E37400] shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{selectedStop.metadata.nearbyPetrol.name}</span>
                </span>
                <span className="font-medium text-[#1A73E8] tabular-nums shrink-0 ml-2">
                  {selectedStop.metadata.nearbyPetrol.distanceText}
                </span>
              </div>
            )}
            {selectedStop.metadata?.nearbyHotel && (
              <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-[#E8EAED]">
                <span className="flex items-center gap-2 font-medium text-[#202124] truncate">
                  <BedDouble className="w-3.5 h-3.5 text-[#1A73E8] shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{selectedStop.metadata.nearbyHotel.name}</span>
                </span>
                <span className="font-medium text-[#1A73E8] tabular-nums shrink-0 ml-2">
                  {selectedStop.metadata.nearbyHotel.distanceText}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleFocus}
            className="min-h-[44px] flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-xs transition-colors touch-manipulation"
          >
            <Compass className="w-4 h-4" strokeWidth={1.75} />
            <span>Center on Map</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedStop(null)}
            className="min-h-[44px] py-2.5 rounded-full bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124] font-medium text-xs transition-colors touch-manipulation"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default StopModal;
