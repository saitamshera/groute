import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  UserPlus,
  Users,
  Navigation,
  MapPin,
  Clock,
  ChevronRight,
  Search,
  ArrowRight,
  Compass,
  Copy,
  Check,
  QrCode
} from 'lucide-react';
import api from '../services/api.js';
import useAuthStore from '../store/authStore.js';
import CreateGroupModal from './CreateGroupModal.jsx';
import JoinGroupModal from './JoinGroupModal.jsx';
import RoutePreviewMap from '../components/map/RoutePreviewMap.jsx';
import MonogramAvatar from '../components/common/MonogramAvatar.jsx';
import { copyText, getGreeting } from '../utils/formatters.js';

function parsePolylineSafe(str) {
  if (!str || typeof str !== 'string') return [];
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) && parsed.length >= 2 ? parsed : [];
  } catch {
    return [];
  }
}

export function Dashboard() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  const [groups, setGroups] = useState([]);
  const [activeTrips, setActiveTrips] = useState([]);
  const [recentTrips, setRecentTrips] = useState([]);
  const [recommendedTrips, setRecommendedTrips] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [isLoading, setIsLoading] = useState(true);
  const [copiedCodeId, setCopiedCodeId] = useState(null);

  const [searchParams, setSearchParams] = useSearchParams();
  const joinParam = searchParams.get('join') || '';
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [isJoinGroupOpen, setIsJoinGroupOpen] = useState(Boolean(joinParam));

  const loadDashboardData = async () => {
    setIsLoading(true);
    try {
      const [groupsRes, tripsRes, recommendationsRes] = await Promise.all([
        api.getGroups(),
        api.getActiveTrips(),
        api.getRecommendedTrips()
      ]);
      setGroups(groupsRes.groups || []);
      setActiveTrips(tripsRes.activeTrips || []);
      setRecentTrips(tripsRes.recentTrips || []);
      setRecommendedTrips(recommendationsRes.recommendations || []);
    } catch (err) {
      console.error('[Dashboard] Data load error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const handleQuickDemoTrip = async () => {
    try {
      let targetGroupId = groups[0]?.id;
      if (!targetGroupId) {
        const newGroup = await api.createGroup({ name: 'Manali Road Trip' });
        targetGroupId = newGroup.group.id;
      }

      const trip = await api.createTrip({
        group_id: targetGroupId,
        name: 'Delhi to Manali Expedition',
        origin: 'New Delhi, India',
        destination: 'Manali, Himachal Pradesh',
        origin_lat: 28.6315,
        origin_lng: 77.2167,
        destination_lat: 32.2396,
        destination_lng: 77.1887,
        distance: '535 km',
        estimated_duration: '11h 30m'
      });

      await api.startTrip(trip.trip.id);
      navigate(`/trips/${trip.trip.id}`);
    } catch (err) {
      console.error('[Dashboard] Quick demo trip error:', err);
    }
  };

  const handleCopyInvite = (e, grp) => {
    e.preventDefault();
    e.stopPropagation();
    if (!grp.invite_code) return;
    copyText(grp.invite_code);
    setCopiedCodeId(grp.id);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  const activeTrip = activeTrips[0];
  const activeTripPolyline = useMemo(
    () => parsePolylineSafe(activeTrip?.route_polyline),
    [activeTrip?.route_polyline]
  );

  const activeTripGroup = useMemo(
    () => groups.find((g) => g.id === activeTrip?.group_id) || null,
    [groups, activeTrip?.group_id]
  );

  const normalizedQuery = deferredSearchQuery.toLowerCase();
  const filteredGroups = groups.filter((g) =>
    g.name.toLowerCase().includes(normalizedQuery)
  );

  const filteredRecentTrips = recentTrips.filter((t) =>
    t.name.toLowerCase().includes(normalizedQuery) ||
    t.origin?.toLowerCase().includes(normalizedQuery) ||
    t.destination?.toLowerCase().includes(normalizedQuery)
  );

  // Filter out internal test artifacts with missing distance/duration
  const cleanRecommendedTrips = recommendedTrips.filter((rec) => {
    const isTestNoise = /regression|test/i.test(rec.name || '') && (!rec.distance || !rec.estimated_duration);
    if (isTestNoise) return false;
    if (!normalizedQuery) return true;
    const q = normalizedQuery;
    return (
      rec.name?.toLowerCase().includes(q) ||
      rec.origin?.toLowerCase().includes(q) ||
      rec.destination?.toLowerCase().includes(q)
    );
  });

  const totalDistanceKm = useMemo(() => {
    return recentTrips.reduce((sum, t) => {
      const m = typeof t.distance === 'string' ? t.distance.match(/(\d+(?:\.\d+)?)/) : null;
      return sum + (m ? parseFloat(m[1]) : 0);
    }, 0);
  }, [recentTrips]);

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      {/* 1. INLINE GREETING + SEARCH + ACTIONS HEADER */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#202124] truncate">
            {getGreeting()}, {user?.name || 'Traveler'}
          </h1>
          <p className="text-xs text-[#5F6368] mt-0.5">
            Track live convoys, manage travel groups, and plan group road trips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Inline Search Input */}
          <div className="relative flex items-center bg-white rounded-full border border-[#E8EAED] shadow-gmap-sm px-3.5 h-9 w-full sm:w-64">
            <Search className="w-4 h-4 text-[#5F6368] mr-2 shrink-0" strokeWidth={1.75} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search trips or groups…"
              className="w-full bg-transparent text-base sm:text-xs text-[#202124] placeholder-[#80868B] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs text-[#5F6368] hover:text-[#202124] ml-1 px-1"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsJoinGroupOpen(true)}
            className="flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-white hover:bg-[#F8F9FA] border border-[#E8EAED] text-[#202124] text-xs font-medium transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#1A73E8]" strokeWidth={1.75} />
            <span>Join Group</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreateGroupOpen(true)}
            className="flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-white hover:bg-[#F8F9FA] border border-[#E8EAED] text-[#202124] text-xs font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[#1A73E8]" strokeWidth={1.75} />
            <span>New Group</span>
          </button>

          <Link
            to="/trips/new?mode=solo"
            className="flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#E8F0FE] hover:bg-[#D2E3FC] text-[#1A73E8] text-xs font-medium transition-colors"
          >
            <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Solo Trip</span>
          </Link>

          <Link
            to="/trips/new"
            className="flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white text-xs font-medium transition-colors"
          >
            <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Plan Trip</span>
          </Link>
        </div>
      </div>

      {/* 2. ACTIVE TRIP 2-COLUMN HERO CARD */}
      {isLoading ? (
        <div className="h-56 w-full rounded-2xl bg-[#F1F3F4] animate-pulse" />
      ) : activeTrip ? (
        <div className="bg-white rounded-2xl border border-[#E8EAED] shadow-gmap-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Details & Actions */}
          <div className="lg:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#188038] px-2.5 py-0.5 rounded-full bg-[#E6F4EA]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#188038] animate-pulse" />
                    {(activeTrip.tripType === 'solo' || activeTrip.trip_type === 'solo' || !activeTrip.group_id) ? 'Solo Live' : 'Live Convoy'}
                  </span>
                </div>
                <span className="text-xs text-[#5F6368] font-medium truncate">
                  {(activeTrip.tripType === 'solo' || activeTrip.trip_type === 'solo' || !activeTrip.group_id)
                    ? 'Personal Trip'
                    : (activeTrip.group_name || activeTripGroup?.name || 'Convoy Group')}
                </span>
              </div>

              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-[#202124] truncate">
                  {activeTrip.name}
                </h2>
                <p className="text-sm text-[#5F6368] mt-0.5 truncate">
                  {activeTrip.origin} → {activeTrip.destination}
                </p>
              </div>

              {(activeTrip.distance || activeTrip.estimated_duration) && (
                <div className="flex items-center gap-3 text-xs text-[#202124] font-medium tabular-nums pt-1">
                  {activeTrip.distance && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#E8EAED]">
                      {activeTrip.distance}
                    </span>
                  )}
                  {activeTrip.estimated_duration && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E8F0FE] text-[#1A73E8]">
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {activeTrip.estimated_duration}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E8EAED]">
              <div className="flex items-center gap-2">
                <MonogramAvatar name={user?.name || 'You'} size="sm" />
                <span className="text-xs text-[#5F6368]">
                  {activeTripGroup ? `${activeTripGroup.memberCount} group members` : 'Active trip'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {activeTrip.group_id && (
                  <Link
                    to={`/groups/${activeTrip.group_id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124] text-xs font-medium transition-colors"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#5F6368]" strokeWidth={1.75} />
                    <span>Share / QR</span>
                  </Link>
                )}
                <Link
                  to={`/trips/${activeTrip.id}`}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white text-xs font-medium transition-colors"
                >
                  <span>Open Live Map</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </Link>
              </div>
            </div>
          </div>

          {/* Right: Embedded Leaflet Route Mini-Map */}
          <div className="lg:col-span-6 h-52 lg:h-auto min-h-[210px] border-t lg:border-t-0 lg:border-l border-[#E8EAED]">
            <RoutePreviewMap
              origin={{ lat: activeTrip.origin_lat, lng: activeTrip.origin_lng }}
              destination={{ lat: activeTrip.destination_lat, lng: activeTrip.destination_lng }}
              polylineCoords={activeTripPolyline}
              interactive={false}
            />
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8EAED] p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-[#E8F0FE] text-[#1A73E8] flex items-center justify-center mx-auto mb-3">
            <MapPin className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <h3 className="font-display text-base font-semibold text-[#202124]">No Active Trips</h3>
          <p className="text-xs text-[#5F6368] max-w-md mx-auto mt-1 mb-5">
            Start a convoy trip to track your group in real time with automatic stop detection and live ETAs.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to="/trips/new?mode=solo"
              className="px-4 py-2 rounded-full bg-[#E8F0FE] hover:bg-[#D2E3FC] text-[#1A73E8] text-xs font-medium transition-colors"
            >
              Plan Solo Trip
            </Link>
            <Link
              to="/trips/new"
              className="px-4 py-2 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white text-xs font-medium transition-colors"
            >
              Plan Group Trip
            </Link>
            <button
              type="button"
              onClick={handleQuickDemoTrip}
              className="px-4 py-2 rounded-full bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124] text-xs font-medium transition-colors"
            >
              Launch Delhi → Manali Demo
            </button>
          </div>
        </div>
      )}

      {/* 3. BALANCED 12-COLUMN GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Recommended / Saved Routes */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
                Recommended Routes
              </h2>
            </div>
            <span className="text-[11px] text-[#80868B]">Popular corridors</span>
          </div>

          {cleanRecommendedTrips.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E8EAED] p-6 text-center text-[#5F6368] text-xs">
              No matching routes yet. Create a new trip to save routes here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {cleanRecommendedTrips.map((recommendation) => (
                <div
                  key={recommendation.id}
                  className="bg-white p-4 rounded-2xl border border-[#E8EAED] hover:border-[#D2E3FC] transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-[#E8F0FE] text-[#1A73E8] flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-display text-sm font-semibold text-[#202124] truncate">
                        {recommendation.name}
                      </h4>
                      <p className="text-xs text-[#5F6368] truncate mt-0.5">
                        {recommendation.origin} → {recommendation.destination}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8EAED]">
                    {(recommendation.distance || recommendation.estimated_duration) ? (
                      <span className="text-[11px] text-[#5F6368] tabular-nums truncate">
                        {[recommendation.distance, recommendation.estimated_duration].filter(Boolean).join(' · ')}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#80868B]">Saved corridor</span>
                    )}

                    <button
                      type="button"
                      onClick={() => navigate('/trips/new', { state: { recommendation } })}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#E8F0FE] hover:bg-[#D2E3FC] text-[#1A73E8] text-xs font-medium shrink-0 transition-colors"
                    >
                      <span>Plan route</span>
                      <ArrowRight className="w-3 h-3" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column (5 cols): Overview Strip + Your Groups + Recent Trips */}
        <div className="lg:col-span-5 space-y-5">
          {/* Compact 3-Stat Overview Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-white p-3 rounded-2xl border border-[#E8EAED]">
              <span className="text-[11px] text-[#5F6368] block">Groups</span>
              <span className="font-display text-lg font-semibold text-[#202124] tabular-nums">{groups.length}</span>
            </div>
            <div className="bg-white p-3 rounded-2xl border border-[#E8EAED]">
              <span className="text-[11px] text-[#5F6368] block">Completed</span>
              <span className="font-display text-lg font-semibold text-[#202124] tabular-nums">{recentTrips.length}</span>
            </div>
            <div className="bg-white p-3 rounded-2xl border border-[#E8EAED]">
              <span className="text-[11px] text-[#5F6368] block">Distance</span>
              <span className="font-display text-lg font-semibold text-[#1A73E8] tabular-nums">
                {Math.round(totalDistanceKm)} km
              </span>
            </div>
          </div>

          {/* Your Groups Card */}
          <div className="bg-white rounded-2xl border border-[#E8EAED] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8EAED] flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
                <h2 className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
                  Your Groups ({filteredGroups.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateGroupOpen(true)}
                className="text-xs font-medium text-[#1A73E8] hover:underline"
              >
                + New
              </button>
            </div>

            {filteredGroups.length === 0 ? (
              <div className="p-5 text-center text-[#5F6368] text-xs">
                No travel groups yet. Create or join one to travel together.
              </div>
            ) : (
              <div className="divide-y divide-[#E8EAED]">
                {filteredGroups.map((grp) => (
                  <div key={grp.id} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8F9FA] transition-colors">
                    <Link to={`/groups/${grp.id}`} className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-sm font-semibold text-[#202124] hover:text-[#1A73E8] truncate">
                          {grp.name}
                        </span>
                        {grp.isOwner && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FEF7E0] text-[#E37400] shrink-0">
                            Owner
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5F6368] mt-0.5 tabular-nums">
                        {grp.memberCount} member{grp.memberCount === 1 ? '' : 's'} · Code: <span className="font-mono font-medium text-[#202124]">{grp.invite_code}</span>
                      </p>
                    </Link>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleCopyInvite(e, grp)}
                        title="Copy invite code"
                        className="w-8 h-8 rounded-full hover:bg-[#E8EAED] text-[#5F6368] flex items-center justify-center transition-colors"
                      >
                        {copiedCodeId === grp.id ? (
                          <Check className="w-3.5 h-3.5 text-[#188038]" strokeWidth={2} />
                        ) : (
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                        )}
                      </button>
                      <Link
                        to={`/trips/new?group=${grp.id}`}
                        className="px-3 py-1 rounded-full bg-[#E8F0FE] hover:bg-[#D2E3FC] text-[#1A73E8] text-xs font-medium transition-colors"
                      >
                        Plan Trip
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Trips Card */}
          <div className="bg-white rounded-2xl border border-[#E8EAED] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8EAED] flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#5F6368]" strokeWidth={1.75} />
                <h2 className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
                  Recent Trips
                </h2>
              </div>
              <Link to="/trips/history" className="text-xs font-medium text-[#1A73E8] hover:underline">
                Full History →
              </Link>
            </div>

            {filteredRecentTrips.length === 0 ? (
              <div className="p-5 text-center space-y-2.5">
                <p className="text-xs text-[#5F6368]">No completed trips yet.</p>
                <Link
                  to="/trips/new"
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white text-xs font-medium transition-colors"
                >
                  <span>Start your first trip</span>
                  <ArrowRight className="w-3 h-3" strokeWidth={1.75} />
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[#E8EAED]">
                {filteredRecentTrips.slice(0, 5).map((trip) => (
                  <Link
                    key={trip.id}
                    to={`/trips/${trip.id}`}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8F9FA] transition-colors group"
                  >
                    <div className="min-w-0">
                      <h4 className="font-display text-sm font-semibold text-[#202124] group-hover:text-[#1A73E8] truncate">
                        {trip.name}
                      </h4>
                      <p className="text-xs text-[#5F6368] truncate mt-0.5">
                        {trip.origin} → {trip.destination}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#80868B] group-hover:text-[#1A73E8] shrink-0" strokeWidth={1.75} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      <CreateGroupModal
        isOpen={isCreateGroupOpen}
        onClose={() => setIsCreateGroupOpen(false)}
        onGroupCreated={loadDashboardData}
      />
      <JoinGroupModal
        isOpen={isJoinGroupOpen}
        initialCode={joinParam}
        onClose={() => {
          setIsJoinGroupOpen(false);
          if (joinParam) {
            searchParams.delete('join');
            setSearchParams(searchParams, { replace: true });
          }
        }}
        onGroupJoined={loadDashboardData}
      />
    </div>
  );
}

export default Dashboard;
