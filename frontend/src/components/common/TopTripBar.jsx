import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Play, AlertOctagon, Users, Check } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import useTripStore, { selectTravelers } from '../../store/tripStore.js';
import useAuthStore from '../../store/authStore.js';
import LiveEtaText from './LiveEtaText.jsx';
import { getSocket } from '../../services/socket.js';

export function TopTripBar({ onStartTrip, onEndTrip }) {
  const {
    trip,
    isOwner,
    groupEta,
    members,
    liveLocations,
    onlineUserIds,
    connectionStatus,
    isDrawerOpen,
    setDrawerOpen,
    activeDrawerTab,
    setActiveDrawerTab,
    offlineQueueCount
  } = useTripStore(
    useShallow((s) => ({
      trip: s.trip,
      isOwner: s.isOwner,
      groupEta: s.groupEta,
      members: s.members,
      liveLocations: s.liveLocations,
      onlineUserIds: s.onlineUserIds,
      connectionStatus: s.connectionStatus,
      isDrawerOpen: s.isDrawerOpen,
      setDrawerOpen: s.setDrawerOpen,
      activeDrawerTab: s.activeDrawerTab,
      setActiveDrawerTab: s.setActiveDrawerTab,
      offlineQueueCount: s.offlineQueueCount
    }))
  );

  const user = useAuthStore((s) => s.user);
  const [sosSent, setSosSent] = useState(false);

  if (!trip) return null;

  const isActive = trip.status === 'ACTIVE';
  const isSolo = trip.tripType === 'solo' || trip.trip_type === 'solo' || !trip.group_id;
  const travelers = selectTravelers(
    members,
    liveLocations,
    user?.id,
    trip?.destination,
    onlineUserIds,
    connectionStatus === 'connected'
  );

  const handleToggleDrawer = () => {
    if (isDrawerOpen) {
      setDrawerOpen(false);
    } else {
      setActiveDrawerTab(activeDrawerTab || 'MEMBERS');
      setDrawerOpen(true);
    }
  };

  const handleSos = () => {
    if (!window.confirm('Send an SOS alert with your current location?')) return;
    setSosSent(true);
    setTimeout(() => setSosSent(false), 3000);
    const myLoc = user?.id ? liveLocations[user.id] : null;
    const emitSos = (lat, lng) => {
      if (isSolo && lat && lng && navigator.clipboard) {
        navigator.clipboard.writeText(`SOS Location: https://maps.google.com/?q=${lat},${lng}`).catch(() => {});
      }
      getSocket().emit('trip:sos', {
        tripId: trip.id,
        latitude: lat,
        longitude: lng,
        message: `${user?.name || 'A traveler'} needs help!`
      });
    };

    if (myLoc?.latitude && myLoc?.longitude) {
      emitSos(myLoc.latitude, myLoc.longitude);
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => emitSos(pos.coords.latitude, pos.coords.longitude),
        () => emitSos(null, null),
        { timeout: 3000 }
      );
    } else {
      emitSos(null, null);
    }
  };

  return (
    <div className="absolute top-3 left-3 right-3 sm:left-4 sm:right-auto z-30 pointer-events-none sm:max-w-[720px]">
      <div className="pointer-events-auto h-12 bg-white rounded-full shadow-gmap px-1.5 sm:px-2.5 flex items-center gap-1 sm:gap-2 min-w-0">
        {/* Back Button (>=44px tap target) */}
        <Link
          to="/dashboard"
          title="Back to Dashboard"
          aria-label="Back to Dashboard"
          className="w-11 h-11 rounded-full flex items-center justify-center text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] active:scale-[0.98] transition-all touch-manipulation shrink-0"
        >
          <ArrowLeft className="w-[18px] h-[18px]" strokeWidth={1.75} />
        </Link>

        {/* Trip Title */}
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <span className="font-display text-xs xs:text-sm font-semibold text-[#202124] truncate">
            {trip.origin} → {trip.destination}
          </span>
          {trip.status === 'PLANNED' && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FEF7E0] text-[#E37400] shrink-0">
              Preview Mode · Not started
            </span>
          )}
          {offlineQueueCount > 0 && (
            <span
              title={`${offlineQueueCount} unsent location ping(s) saved locally`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FEF7E0] text-[#E37400] tabular-nums shrink-0"
            >
              Offline · {offlineQueueCount}
            </span>
          )}
        </div>

        <div className="h-5 w-px bg-[#E8EAED] shrink-0" />

        {/* Group ETA (isolated 1s tick in LiveEtaText) */}
        <div className="px-1 sm:px-2 shrink-0">
          {groupEta?.formattedEta === 'Arrived' ? (
            <span className="font-display text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap text-[#188038]">
              Arrived
            </span>
          ) : (
            <LiveEtaText
              etaAt={groupEta?.etaAt}
              isEstimate={groupEta?.isEstimate}
              fallback="ETA unavailable"
              className={`font-display text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap ${
                groupEta?.etaAt ? 'text-[#188038]' : 'text-[#5F6368]'
              }`}
            />
          )}
        </div>

        {/* Desktop Drawer Toggle / Solo Badge */}
        <button
          type="button"
          onClick={handleToggleDrawer}
          title={isSolo ? 'Toggle Trip Panel' : 'Toggle Travelers Panel'}
          className="hidden md:flex items-center gap-1.5 px-2.5 h-9 rounded-full text-xs font-medium text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] active:scale-[0.98] transition-all touch-manipulation shrink-0"
        >
          {isSolo ? (
            <span className="px-2 py-0.5 rounded-full bg-[#E8F0FE] text-[#1A73E8] text-[11px] font-medium">
              Solo
            </span>
          ) : (
            <>
              <Users className="w-4 h-4" strokeWidth={1.75} />
              <span className="tabular-nums">{travelers.length}</span>
            </>
          )}
        </button>

        {/* SOS Tonal Red Button (Optimistic feedback) */}
        {isActive && (
          <button
            type="button"
            onClick={handleSos}
            title="Send SOS Alert to Group"
            className={`flex items-center gap-1 min-h-[36px] h-9 px-2.5 sm:px-3 rounded-full font-medium text-xs active:scale-[0.98] transition-all touch-manipulation shrink-0 ${
              sosSent
                ? 'bg-[#D93025] text-white'
                : 'bg-[#FCE8E6] hover:bg-[#FAD2CF] text-[#D93025]'
            }`}
          >
            {sosSent ? (
              <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
            ) : (
              <AlertOctagon className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            <span>{sosSent ? 'Sent' : 'SOS'}</span>
          </button>
        )}

        {/* Owner Start / End Action */}
        {isOwner && trip.status === 'PLANNED' && (
          <button
            type="button"
            onClick={onStartTrip}
            className="flex items-center gap-1 h-9 px-3 sm:px-3.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-xs shadow-gmap-sm active:scale-[0.98] transition-all touch-manipulation shrink-0"
          >
            <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Start Journey</span>
          </button>
        )}

        {isOwner && isActive && (
          <button
            type="button"
            onClick={onEndTrip}
            className="h-9 px-2.5 rounded-full text-xs font-medium text-[#5F6368] hover:text-[#D93025] hover:bg-[#FCE8E6] active:scale-[0.98] transition-all touch-manipulation shrink-0"
          >
            End
          </button>
        )}
      </div>
    </div>
  );
}

export default TopTripBar;
