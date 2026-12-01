import React, { useEffect, useState, useMemo, useDeferredValue } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Navigation,
  Award,
  Users,
  Calendar,
  ChevronRight,
  Route,
  Search,
  Clock
} from 'lucide-react';
import api from '../services/api.js';
import { formatDuration } from '../utils/formatters.js';
import MonogramAvatar from '../components/common/MonogramAvatar.jsx';

export function TripHistory() {
  const [trips, setTrips] = useState([]);
  const [stats, setStats] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function loadHistoryAndStats() {
      try {
        setIsLoading(true);
        setError(null);
        const [historyRes, statsRes] = await Promise.all([
          api.getTripHistory(),
          api.getTripStats()
        ]);
        setTrips(historyRes.trips || []);
        setStats(statsRes || null);
      } catch (err) {
        console.error('[TripHistory] Fetch error:', err);
        setError(err.message || 'Failed to load trip history and statistics.');
      } finally {
        setIsLoading(false);
      }
    }

    loadHistoryAndStats();
  }, []);

  const filteredTrips = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    if (!q) return trips;
    return trips.filter(
      (t) =>
        t.name?.toLowerCase().includes(q) ||
        t.origin?.toLowerCase().includes(q) ||
        t.destination?.toLowerCase().includes(q) ||
        t.group_name?.toLowerCase().includes(q)
    );
  }, [trips, deferredSearchQuery]);

  if (isLoading) {
    return (
      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 animate-pulse">
        <div className="h-9 w-64 rounded-full bg-[#E8EAED]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-[#F1F3F4]" />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-[#F1F3F4]" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="bg-white border border-[#FAD2CF] rounded-2xl p-6 text-[#D93025] space-y-3">
          <p className="font-medium text-sm">{error}</p>
          <Link
            to="/dashboard"
            className="inline-block px-4 py-2 bg-[#1A73E8] text-white font-medium text-xs rounded-full"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const tripsCompleted = stats?.tripsCompleted || 0;
  const totalDistanceKm = stats?.totalDistanceKm || 0;
  const longestTrip = stats?.longestTrip;
  const topCompanion = stats?.topCompanion;

  const totalStopSecondsAll = trips.reduce((acc, t) => acc + (t.summary?.totalStopSeconds || 0), 0);

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      {/* Header + Inline Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/dashboard"
            title="Back to Dashboard"
            className="w-9 h-9 rounded-full text-[#5F6368] hover:text-[#202124] bg-white hover:bg-[#F1F3F4] border border-[#E8EAED] flex items-center justify-center transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
          </Link>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#202124]">
              Trip History
            </h1>
            <p className="text-xs text-[#5F6368]">
              Completed group journeys, stop summaries, and convoy stats
            </p>
          </div>
        </div>

        <div className="relative flex items-center bg-white rounded-full border border-[#E8EAED] px-3.5 h-9 w-full sm:w-72">
          <Search className="w-4 h-4 text-[#5F6368] mr-2 shrink-0" strokeWidth={1.75} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search completed trips…"
            className="w-full bg-transparent text-base sm:text-xs text-[#202124] placeholder-[#80868B] focus:outline-none"
          />
        </div>
      </div>

      {/* 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#E8EAED] p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5F6368] block">
              Completed
            </span>
            <p className="font-display text-2xl font-semibold text-[#202124] tabular-nums mt-1">
              {tripsCompleted}
            </p>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#E8F0FE] text-[#1A73E8] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EAED] p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5F6368] block">
              Total Distance
            </span>
            <p className="font-display text-2xl font-semibold text-[#202124] tabular-nums mt-1">
              {totalDistanceKm} <span className="text-xs font-normal text-[#5F6368]">km</span>
            </p>
          </div>
          <div className="w-9 h-9 rounded-full bg-[#E6F4EA] text-[#188038] flex items-center justify-center shrink-0">
            <Route className="w-4 h-4" strokeWidth={1.75} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EAED] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5F6368] block">
              Longest Route
            </span>
            <p className="font-display text-2xl font-semibold text-[#202124] tabular-nums mt-1">
              {longestTrip ? `${longestTrip.distanceKm} km` : '0 km'}
            </p>
            {longestTrip?.name && (
              <p className="text-[11px] text-[#5F6368] truncate">{longestTrip.name}</p>
            )}
          </div>
          <div className="w-9 h-9 rounded-full bg-[#FEF7E0] text-[#E37400] flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" strokeWidth={1.75} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E8EAED] p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5F6368] block">
              {topCompanion ? 'Top Companion' : 'Stop Time'}
            </span>
            <p className="font-display text-lg font-semibold text-[#202124] truncate mt-1">
              {topCompanion ? topCompanion.name : (totalStopSecondsAll > 0 ? formatDuration(totalStopSecondsAll) : '0 min')}
            </p>
            <p className="text-[11px] text-[#5F6368]">
              {topCompanion ? `${topCompanion.tripsTogether} trip${topCompanion.tripsTogether === 1 ? '' : 's'} together` : 'Across all trips'}
            </p>
          </div>
          {topCompanion ? (
            <MonogramAvatar name={topCompanion.name} size="sm" />
          ) : (
            <div className="w-9 h-9 rounded-full bg-[#F1F3F4] text-[#5F6368] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" strokeWidth={1.75} />
            </div>
          )}
        </div>
      </div>

      {/* Completed Trips Grid */}
      {filteredTrips.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8EAED] p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#E8F0FE] text-[#1A73E8] flex items-center justify-center mx-auto">
            <Navigation className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h3 className="font-display text-base font-semibold text-[#202124]">No completed trips yet</h3>
          <p className="text-xs text-[#5F6368] max-w-md mx-auto">
            Once you start and complete group routes, your distance, stop summaries, and arrival order will appear here.
          </p>
          <Link
            to="/trips/new"
            className="inline-block mt-1 px-4 py-2 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-xs transition-colors"
          >
            Plan Your First Trip
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTrips.map((trip) => (
            <Link
              key={trip.id}
              to={`/trips/${trip.id}`}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E8EAED] hover:border-[#D2E3FC] transition-colors flex flex-col justify-between gap-3 group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm sm:text-base font-semibold text-[#202124] group-hover:text-[#1A73E8] truncate">
                      {trip.name}
                    </h3>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#E6F4EA] text-[#188038] shrink-0">
                      Completed
                    </span>
                  </div>
                  <p className="text-xs text-[#5F6368] mt-1 truncate">
                    {trip.origin} → {trip.destination}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#80868B] group-hover:text-[#1A73E8] shrink-0 mt-1" strokeWidth={1.75} />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5F6368] tabular-nums">
                {trip.group_name && (
                  <span className="inline-flex items-center gap-1 font-medium text-[#202124]">
                    <Users className="w-3.5 h-3.5 text-[#1A73E8]" strokeWidth={1.75} />
                    {trip.group_name}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#80868B]" strokeWidth={1.75} />
                  {new Date(trip.ended_at || trip.created_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                  })}
                </span>
                {(trip.distance || trip.distanceKm > 0) && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#1A73E8]">
                    <Route className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {trip.distance || `${trip.distanceKm} km`}
                  </span>
                )}
              </div>

              {trip.summary && (
                <div className="pt-2.5 border-t border-[#E8EAED] grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-[#5F6368]">
                  <div>
                    <span className="font-medium text-[#202124]">Stops:</span>{' '}
                    {trip.summary.totalStopSeconds > 0 ? formatDuration(trip.summary.totalStopSeconds) : 'None'}
                  </div>
                  <div className="truncate">
                    <span className="font-medium text-[#202124]">Longest:</span>{' '}
                    {trip.summary.longestStop
                      ? `${trip.summary.longestStop.locationName} (${formatDuration(trip.summary.longestStop.durationSeconds)})`
                      : 'None'}
                  </div>
                  <div className="truncate">
                    <span className="font-medium text-[#202124]">Arrival:</span>{' '}
                    {trip.summary.arrivalOrder?.length > 0
                      ? trip.summary.arrivalOrder.map(a => `${a.order}. ${a.userName}`).join(', ')
                      : 'Not recorded'}
                  </div>
                </div>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default TripHistory;
