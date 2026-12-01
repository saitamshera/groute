import React, { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import useTripStore, { selectTravelers } from '../../store/tripStore.js';
import useAuthStore from '../../store/authStore.js';
import MonogramAvatar from '../common/MonogramAvatar.jsx';
import LiveEtaText from '../common/LiveEtaText.jsx';

const MemberRow = React.memo(function MemberRow({ traveler, isSelected, isSolo, gpsWarning, onFocus }) {
  const isLeader = !isSolo && traveler.isLeader;
  const isArrived = traveler.status === 'ARRIVED';
  const isStopped = traveler.status === 'STOPPED' || traveler.status === 'POSSIBLE_STOP';
  const isSplit = traveler.status === 'SPLIT' || traveler.status === 'FALLING_BEHIND';
  const isOffRoute = traveler.status === 'OFF_ROUTE';
  const isOnlineNoGps = traveler.status === 'ONLINE';
  const isSharingOff = traveler.isSharingOff;
  const isOffline = traveler.status === 'OFFLINE' || traveler.status === 'STALE' || (isSharingOff && !traveler.isOnline);

  let etaTone = 'text-[#80868B]';
  let staticEtaLabel = null;
  if (isArrived) {
    staticEtaLabel = 'Arrived';
    etaTone = 'text-[#188038]';
  } else if (isOffline || (isSharingOff && !traveler.isOnline)) {
    staticEtaLabel = 'Offline';
    etaTone = 'text-[#80868B]';
  } else if (isSharingOff && traveler.isOnline) {
    staticEtaLabel = 'Paused';
    etaTone = 'text-[#5F6368]';
  } else if (isOnlineNoGps) {
    staticEtaLabel = 'Online';
    etaTone = 'text-[#188038]';
  } else if (traveler.etaAt) {
    etaTone = 'text-[#188038]';
  } else {
    staticEtaLabel = traveler.eta && traveler.eta !== 'ETA unavailable' ? traveler.eta : 'ETA unavailable';
    etaTone = traveler.eta && traveler.eta !== 'ETA unavailable' ? 'text-[#202124]' : 'text-[#80868B]';
  }

  const statusParts = [];
  if (isArrived) {
    statusParts.push('Arrived at destination');
  } else if (isSharingOff && traveler.isOnline) {
    statusParts.push('Online', 'Location sharing paused');
  } else if (isOnlineNoGps) {
    statusParts.push('Online', traveler.isMe && gpsWarning ? gpsWarning : 'Waiting for GPS');
  } else if (isOffline) {
    statusParts.push('Offline');
  } else if (isStopped) {
    statusParts.push('Stopped');
    if (traveler.stopDurationText) statusParts.push(traveler.stopDurationText);
    if (traveler.stoppedLocationName) statusParts.push(traveler.stoppedLocationName);
  } else {
    const isStandby = !isOffRoute && !isSplit && (traveler.speed === null || traveler.speed === undefined || traveler.speed < 2);
    if (isOffRoute) statusParts.push('Off route');
    else if (isSplit) statusParts.push('Behind');
    else if (isStandby) statusParts.push('Ready');
    else statusParts.push('Moving');

    if (!isStandby && traveler.speed !== null && traveler.speed !== undefined) {
      statusParts.push(`${Math.round(traveler.speed)} km/h`);
    }
    if (isLeader) {
      statusParts.push('Leader');
    } else if (!isSolo && traveler.relativePositionText && traveler.relativePositionText !== 'With group') {
      statusParts.push(traveler.relativePositionText);
    }
  }

  const dotColor = isArrived || (!isOffline && !isStopped && !isSplit && !isOffRoute && !isSharingOff)
    ? 'bg-[#188038]'
    : isStopped || isOffRoute
    ? 'bg-[#D93025]'
    : isSplit
    ? 'bg-[#E37400]'
    : isSharingOff && traveler.isOnline
    ? 'bg-[#1A73E8]'
    : 'bg-[#80868B]';

  return (
    <button
      type="button"
      onClick={() => onFocus(traveler.id)}
      className={`w-full min-h-[56px] text-left px-4 py-3 flex items-center gap-3 active:scale-[0.99] transition-all touch-manipulation ${
        isSelected ? 'bg-[#E8F0FE]/60' : 'bg-white hover:bg-[#F8F9FA]'
      }`}
    >
      <MonogramAvatar name={traveler.name} size="md" />

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display text-sm font-semibold text-[#202124] truncate">
              {traveler.name}
            </span>
            {traveler.isMe && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F1F3F4] text-[#5F6368] shrink-0">
                You
              </span>
            )}
            {isLeader && !isArrived && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E8F0FE] text-[#1A73E8] shrink-0">
                Leader
              </span>
            )}
          </div>

          {staticEtaLabel ? (
            <span className={`font-display text-xs font-semibold tabular-nums shrink-0 ${etaTone}`}>
              {staticEtaLabel}
            </span>
          ) : (
            <LiveEtaText
              etaAt={traveler.etaAt}
              isEstimate={traveler.isEtaEstimate}
              mode="remaining"
              className={`font-display text-xs font-semibold tabular-nums shrink-0 ${etaTone}`}
            />
          )}
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#5F6368]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
            <span className="truncate tabular-nums">
              {statusParts.join(' · ')}
            </span>
          </div>

          {!isArrived && !isOffline && !isOnlineNoGps && !isSharingOff && traveler.etaAt && (
            <LiveEtaText
              etaAt={traveler.etaAt}
              isEstimate={traveler.isEtaEstimate}
              mode="clock"
              fallback=""
              className="text-[11px] text-[#80868B] tabular-nums shrink-0"
            />
          )}
          {isArrived && traveler.arrivedAtTimeText && (
            <span className="text-[11px] text-[#80868B] tabular-nums shrink-0">
              {traveler.arrivedAtTimeText}
            </span>
          )}
        </div>
      </div>
    </button>
  );
});

export function MemberList() {
  const {
    members,
    liveLocations,
    trip,
    tripDestination,
    selectedMemberId,
    focusMember,
    onlineUserIds,
    connectionStatus,
    gpsWarning
  } = useTripStore(
    useShallow((s) => ({
      members: s.members,
      liveLocations: s.liveLocations,
      trip: s.trip,
      tripDestination: s.trip?.destination,
      selectedMemberId: s.selectedMemberId,
      focusMember: s.focusMember,
      onlineUserIds: s.onlineUserIds,
      connectionStatus: s.connectionStatus,
      gpsWarning: s.gpsWarning
    }))
  );

  const isSolo = trip?.tripType === 'solo' || trip?.trip_type === 'solo' || !trip?.group_id;
  const currentUserId = useAuthStore((s) => s.user?.id);

  const travelers = useMemo(
    () =>
      selectTravelers(
        members,
        liveLocations,
        currentUserId,
        tripDestination,
        onlineUserIds,
        connectionStatus === 'connected'
      ),
    [members, liveLocations, currentUserId, tripDestination, onlineUserIds, connectionStatus]
  );

  return (
    <div className="flex flex-col max-h-full overflow-hidden bg-white">
      <div className="overflow-y-auto overscroll-contain divide-y divide-[#E8EAED]">
        {travelers.map((traveler) => (
          <MemberRow
            key={traveler.id}
            traveler={traveler}
            isSelected={selectedMemberId === traveler.id}
            isSolo={isSolo}
            gpsWarning={gpsWarning}
            onFocus={focusMember}
          />
        ))}
      </div>
    </div>
  );
}

export default MemberList;
