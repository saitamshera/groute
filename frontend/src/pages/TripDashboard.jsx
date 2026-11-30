import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Users, CheckCircle2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import api from '../services/api.js';
import useTripStore, { selectTravelers } from '../store/tripStore.js';
import useAuthStore from '../store/authStore.js';
import useSocket from '../hooks/useSocket.js';
import useGeolocation from '../hooks/useGeolocation.js';

import GoogleMapContainer from '../components/map/GoogleMapContainer.jsx';
import TopTripBar from '../components/common/TopTripBar.jsx';
import FloatingMapControls from '../components/map/FloatingMapControls.jsx';
import GroupDrawer from '../components/common/GroupDrawer.jsx';
import StopModal from '../components/stops/StopModal.jsx';
import AlertBanner from '../components/common/AlertBanner.jsx';
import DemoController from '../components/simulation/DemoController.jsx';

export function TripDashboard() {
  const { tripId } = useParams();
  const {
    trip,
    members,
    fetchTripDetails,
    isLoadingTrip,
    liveLocations,
    onlineUserIds,
    connectionStatus,
    selectedMemberId,
    selectedPOI,
    setDrawerOpen,
    setActiveDrawerTab
  } = useTripStore(
    useShallow((s) => ({
      trip: s.trip,
      members: s.members,
      fetchTripDetails: s.fetchTripDetails,
      isLoadingTrip: s.isLoadingTrip,
      liveLocations: s.liveLocations,
      onlineUserIds: s.onlineUserIds,
      connectionStatus: s.connectionStatus,
      selectedMemberId: s.selectedMemberId,
      selectedPOI: s.selectedPOI,
      setDrawerOpen: s.setDrawerOpen,
      setActiveDrawerTab: s.setActiveDrawerTab
    }))
  );

  const user = useAuthStore((s) => s.user);
  const isDemoModeEnabled = import.meta.env.VITE_DEMO_MODE === 'true';
  const [showSimPanel, setShowSimPanel] = useState(true);

  // Hook real-time websocket and GPS tracking
  useSocket(tripId);
  useGeolocation(tripId);

  useEffect(() => {
    fetchTripDetails(tripId);
  }, [tripId]);

  const handleStartTrip = async () => {
    try {
      await api.startTrip(tripId);
      fetchTripDetails(tripId);
    } catch (err) {
      alert(err.message || 'Failed to start trip');
    }
  };

  const handleEndTrip = async () => {
    if (!window.confirm('Are you sure you want to complete this trip? Live convoy tracking will be marked completed.')) return;
    try {
      await api.endTrip(tripId);
      fetchTripDetails(tripId);
    } catch (err) {
      alert(err.message || 'Failed to end trip');
    }
  };

  if (isLoadingTrip || !trip) {
    return (
      <div className="h-[calc(100dvh-3.5rem)] flex items-center justify-center bg-[#f8f9fa] text-[#5f6368]">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-4 border-[#1a73e8] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#202124]">Connecting to live convoy...</p>
        </div>
      </div>
    );
  }

  const isSolo = trip?.tripType === 'solo' || trip?.trip_type === 'solo' || !trip?.group_id;
  const travelers = selectTravelers(members, liveLocations, user?.id, trip?.destination, onlineUserIds, connectionStatus === 'connected');
  const leaderTraveler = travelers.find(t => t.isLeader);
  const arrivedCount = travelers.filter(t => t.status === 'ARRIVED').length;
  const movingCount = travelers.filter(t => t.status === 'MOVING' || t.status === 'REJOINED').length;
  const stoppedCount = travelers.filter(t => t.status === 'STOPPED' || t.status === 'POSSIBLE_STOP').length;
  const splitCount = travelers.filter(t => t.status === 'SPLIT' || t.status === 'FALLING_BEHIND').length;

  return (
    <div className="relative w-full h-[calc(100dvh-3.5rem)] overflow-hidden bg-[#f1f3f4] select-none pb-[env(safe-area-inset-bottom,0px)]">
      {/* 1. HERO FULL-BLEED MAP VIEWPORT */}
      <div className="absolute inset-0 z-0 w-full h-full">
        <GoogleMapContainer />
      </div>

      {/* 2. FLOATING TOP SEARCH / ROUTE BAR */}
      <TopTripBar
        onStartTrip={handleStartTrip}
        onEndTrip={handleEndTrip}
      />

      {/* 3. FLOATING ACTIONABLE ALERTS */}
      <AlertBanner />

      {/* 4. POPOVER STOP DETAILS CARD */}
      <StopModal />

      {/* 5. ALL CONVOY ARRIVED CELEBRATION FLOATING PILL */}
      {arrivedCount === travelers.length && travelers.length > 0 && (
        <div className="absolute top-[72px] left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#188038] text-white shadow-gmap text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>All travelers arrived at {trip.destination || 'destination'} ({arrivedCount}/{travelers.length})</span>
          </div>
        </div>
      )}

      {/* 6. BOTTOM-LEFT DEMO CONTROLS OR CONVOY SUMMARY PILL */}
      {!selectedMemberId && !selectedPOI && (
        <div className="absolute bottom-[calc(var(--sheet-h,56px)+12px)] md:bottom-5 left-3 sm:left-4 z-20 pointer-events-auto flex flex-col items-start gap-2">
          {isDemoModeEnabled && showSimPanel && <DemoController />}

          <button
            type="button"
            onClick={() => {
              setActiveDrawerTab('MEMBERS');
              setDrawerOpen(true);
            }}
            className="hidden md:flex items-center gap-3 h-10 px-4 rounded-full bg-white shadow-gmap hover:bg-[#F8F9FA] text-xs font-medium text-[#202124] transition-colors"
          >
            <span className="flex items-center gap-1.5 text-[#1A73E8] font-semibold tabular-nums">
              <Users className="w-4 h-4" strokeWidth={1.75} />
              <span>{isSolo ? 'Solo' : `${travelers.length} Travelers`}</span>
            </span>
            <span className="h-4 w-px bg-[#E8EAED]" />
            <span className="text-[#5F6368] tabular-nums">
              {movingCount > 0 ? `${movingCount} moving` : 'Standby'}
              {stoppedCount > 0 ? ` · ${stoppedCount} stopped` : ''}
            </span>
          </button>
        </div>
      )}

      {/* 7. FLOATING GROUP MEMBERS & TIMELINE DRAWER / 3-STATE BOTTOM SHEET */}
      <GroupDrawer />

      {/* 8. FLOATING MAP ACTION CONTROLS (Right side) */}
      <FloatingMapControls
        showSimPanel={isDemoModeEnabled && showSimPanel}
        setShowSimPanel={setShowSimPanel}
      />
    </div>
  );
}

export default TripDashboard;

