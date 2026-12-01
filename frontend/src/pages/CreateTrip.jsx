import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation, Link } from 'react-router-dom';
import { Clock, ArrowRight, ArrowLeft, Route, Check, Plus, UserPlus, ArrowUpDown } from 'lucide-react';
import api from '../services/api.js';
import useTripStore from '../store/tripStore.js';
import CreateGroupModal from './CreateGroupModal.jsx';
import JoinGroupModal from './JoinGroupModal.jsx';
import LocationInput, { formatReverseGeocodeAddress, hasConfirmedCoords } from '../components/common/LocationInput.jsx';
import RoutePreviewMap from '../components/map/RoutePreviewMap.jsx';

function simplifyPolyline(coords, maxPoints = 450) {
  if (!Array.isArray(coords) || coords.length === 0) return [];
  const round5 = (n) => Math.round(Number(n) * 1e5) / 1e5;
  const cleaned = coords
    .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
    .map(([lat, lng]) => [round5(lat), round5(lng)]);
  if (cleaned.length <= maxPoints) return cleaned;

  const sampled = [cleaned[0]];
  const step = (cleaned.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    sampled.push(cleaned[Math.round(i * step)]);
  }
  sampled.push(cleaned[cleaned.length - 1]);
  return sampled;
}

const tripPresets = [
  {
    name: 'Delhi to Manali Expedition',
    shortLabel: 'Delhi → Manali · 535 km',
    origin: 'Connaught Place, New Delhi',
    destination: 'Mall Road, Manali, Himachal Pradesh',
    origin_lat: 28.6315,
    origin_lng: 77.2167,
    destination_lat: 32.2396,
    destination_lng: 77.1887,
    distance: '535 km',
    duration: '11h 30m'
  },
  {
    name: 'Mumbai to Goa Coastal Highway',
    shortLabel: 'Mumbai → Goa · 585 km',
    origin: 'Bandra West, Mumbai',
    destination: 'Panaji, Goa',
    origin_lat: 19.0596,
    origin_lng: 72.8295,
    destination_lat: 15.4909,
    destination_lng: 73.8278,
    distance: '585 km',
    duration: '10h 45m'
  },
  {
    name: 'Bengaluru to Coorg Trails',
    shortLabel: 'Bengaluru → Coorg · 248 km',
    origin: 'Indiranagar, Bengaluru',
    destination: 'Madikeri, Coorg, Karnataka',
    origin_lat: 12.9716,
    origin_lng: 77.5946,
    destination_lat: 12.4244,
    destination_lng: 75.7382,
    distance: '248 km',
    duration: '5h 15m'
  }
];

export function CreateTrip() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const initialGroupId = searchParams.get('group') || '';
  const initialMode = searchParams.get('mode') === 'solo' ? 'solo' : 'group';
  const navigate = useNavigate();

  const [tripType, setTripType] = useState(initialMode);
  const [groups, setGroups] = useState([]);
  const [recentTripsDestinations, setRecentTripsDestinations] = useState([]);
  const [groupId, setGroupId] = useState(initialGroupId);
  const [tripName, setTripName] = useState('');
  const hasManualNameRef = useRef(false);
  const userTouchedOriginRef = useRef(false);

  const [originLoc, setOriginLoc] = useState(null);
  const [destLoc, setDestLoc] = useState(null);

  const [distance, setDistance] = useState('-- km');
  const [duration, setDuration] = useState('--');
  const [routeAlternatives, setRouteAlternatives] = useState([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [isRouting, setIsRouting] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [submitAction, setSubmitAction] = useState(null); // 'create' | 'start' | null
  const [error, setError] = useState('');

  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [isJoinGroupOpen, setIsJoinGroupOpen] = useState(false);

  useEffect(() => {
    const recommendation = location.state?.recommendation;
    if (!recommendation) return;

    hasManualNameRef.current = true;
    userTouchedOriginRef.current = true;
    setTripName(recommendation.name || 'Recommended Road Trip');
    setOriginLoc({ address: recommendation.origin, lat: recommendation.origin_lat, lng: recommendation.origin_lng });
    setDestLoc({ address: recommendation.destination, lat: recommendation.destination_lat, lng: recommendation.destination_lng });
  }, [location.state]);

  // Auto-detect real current GPS as initial Origin when no recommendation was passed
  useEffect(() => {
    if (location.state?.recommendation) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    let cancelled = false;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (cancelled || userTouchedOriginRef.current) return;
        const lat = Number(pos.coords.latitude);
        const lng = Number(pos.coords.longitude);
        let address = 'Current Location';
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 4500);
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
            { signal: controller.signal }
          );
          clearTimeout(t);
          if (res.ok) {
            const data = await res.json();
            address = formatReverseGeocodeAddress(data);
          }
        } catch {
          // Keep "Current Location" fallback
        }
        if (!cancelled && !userTouchedOriginRef.current) {
          setOriginLoc({ address, lat, lng });
        }
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 }
    );

    return () => { cancelled = true; };
  }, [location.state]);

  // Dynamically populate Trip Name ONLY when BOTH Origin & Destination have confirmed coordinates
  useEffect(() => {
    if (hasManualNameRef.current) return;
    if (!hasConfirmedCoords(originLoc) || !hasConfirmedCoords(destLoc)) return;
    const oCity = originLoc.address?.split(',')[0]?.trim();
    const dCity = destLoc.address?.split(',')[0]?.trim();
    if (oCity && dCity) {
      setTripName(`${oCity} to ${dCity}`);
    }
  }, [originLoc, destLoc]);

  const fetchGroups = async () => {
    try {
      const [groupsRes, recRes] = await Promise.all([
        api.getGroups(),
        api.getRecommendedTrips().catch(() => ({ recommendations: [] }))
      ]);
      const loadedGroups = groupsRes.groups || [];
      setGroups(loadedGroups);
      setRecentTripsDestinations(Array.isArray(recRes?.recommendations) ? recRes.recommendations : []);
      if (loadedGroups.length > 0 && (!groupId || !loadedGroups.some(g => g.id === groupId))) {
        setGroupId(loadedGroups[0].id);
      }
    } catch (err) {
      console.error('Failed to load groups:', err);
    }
  };

  useEffect(() => {
    fetchGroups();
  }, []);

  useEffect(() => {
    const normalizedOrigin = hasConfirmedCoords(originLoc)
      ? { ...originLoc, lat: Number(originLoc.lat), lng: Number(originLoc.lng) }
      : null;
    const normalizedDestination = hasConfirmedCoords(destLoc)
      ? { ...destLoc, lat: Number(destLoc.lat), lng: Number(destLoc.lng) }
      : null;

    if (normalizedOrigin && normalizedDestination) {
      const controller = new AbortController();
      setIsRouting(true);
      fetch(
        `https://router.project-osrm.org/route/v1/driving/${normalizedOrigin.lng},${normalizedOrigin.lat};${normalizedDestination.lng},${normalizedDestination.lat}?overview=simplified&geometries=geojson&alternatives=3`,
        { signal: controller.signal }
      )
        .then(res => res.json())
        .then(data => {
          if (data.code === 'Ok' && data.routes.length > 0) {
            const alternatives = data.routes.map((r, index) => {
              const distKm = Math.round(r.distance / 1000);
              const mins = Math.round(r.duration / 60);
              const hrs = Math.floor(mins / 60);
              const remainingMins = mins % 60;

              let summary = r.legs?.[0]?.summary || `Route Option ${index + 1}`;
              if (!summary) summary = index === 0 ? 'Fastest Route' : `Alternative Route ${index}`;

              const rawCoords = Array.isArray(r.geometry?.coordinates)
                ? r.geometry.coordinates.map(([lng, lat]) => [lat, lng])
                : [];
              const coords = simplifyPolyline(rawCoords, 450);

              return {
                summary,
                distance: `${distKm} km`,
                duration: hrs > 0 ? `${hrs}h ${remainingMins}m` : `${remainingMins}m`,
                coords,
                polyline: JSON.stringify(coords)
              };
            });

            setRouteAlternatives(alternatives);
            setSelectedRouteIndex(0);
            setDistance(alternatives[0].distance);
            setDuration(alternatives[0].duration);
            return true;
          }
          return false;
        })
        .then(async (ok) => {
          if (ok || controller.signal.aborted) return;
          const fallback = await api.calculateRoute({
            origin: { lat: normalizedOrigin.lat, lng: normalizedOrigin.lng },
            destination: { lat: normalizedDestination.lat, lng: normalizedDestination.lng }
          }).catch(() => null);
          if (fallback && !controller.signal.aborted) {
            let coords = [];
            try {
              const parsed = fallback.polyline ? JSON.parse(fallback.polyline) : [];
              if (Array.isArray(parsed)) coords = simplifyPolyline(parsed, 450);
            } catch {}
            setRouteAlternatives([{
              summary: 'Fastest Route',
              distance: fallback.distance || '-- km',
              duration: fallback.duration || '--',
              coords,
              polyline: coords.length >= 2 ? JSON.stringify(coords) : ''
            }]);
            setSelectedRouteIndex(0);
            setDistance(fallback.distance || '-- km');
            setDuration(fallback.duration || '--');
          } else if (!controller.signal.aborted) {
            setRouteAlternatives([]);
            setDistance('-- km');
            setDuration('--');
          }
        })
        .catch(async (err) => {
          if (err?.name === 'AbortError') return;
          const fallback = await api.calculateRoute({
            origin: { lat: normalizedOrigin.lat, lng: normalizedOrigin.lng },
            destination: { lat: normalizedDestination.lat, lng: normalizedDestination.lng }
          }).catch(() => null);
          if (fallback && !controller.signal.aborted) {
            let coords = [];
            try {
              const parsed = fallback.polyline ? JSON.parse(fallback.polyline) : [];
              if (Array.isArray(parsed)) coords = simplifyPolyline(parsed, 450);
            } catch {}
            setRouteAlternatives([{
              summary: 'Fastest Route',
              distance: fallback.distance || '-- km',
              duration: fallback.duration || '--',
              coords,
              polyline: coords.length >= 2 ? JSON.stringify(coords) : ''
            }]);
            setSelectedRouteIndex(0);
            setDistance(fallback.distance || '-- km');
            setDuration(fallback.duration || '--');
          } else if (!controller.signal.aborted) {
            setRouteAlternatives([]);
            setDistance('-- km');
            setDuration('--');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsRouting(false);
        });
      return () => controller.abort();
    } else {
      setRouteAlternatives([]);
      setDistance('-- km');
      setDuration('--');
    }
  }, [originLoc, destLoc]);

  const activeCoords = useMemo(
    () => routeAlternatives[selectedRouteIndex]?.coords || [],
    [routeAlternatives, selectedRouteIndex]
  );

  const handleRouteSelect = (idx) => {
    setSelectedRouteIndex(idx);
    setDistance(routeAlternatives[idx].distance);
    setDuration(routeAlternatives[idx].duration);
  };

  const handleSwapLocations = () => {
    userTouchedOriginRef.current = true;
    const prevOrigin = originLoc;
    setOriginLoc(destLoc);
    setDestLoc(prevOrigin);
  };

  const handleGroupCreatedOrJoined = (newGroup) => {
    if (newGroup && newGroup.id) {
      setGroups((prev) => (prev.some(g => g.id === newGroup.id) ? prev : [newGroup, ...prev]));
      setGroupId(newGroup.id);
      setError('');
    }
    fetchGroups();
  };

  const handleApplyPreset = (preset) => {
    hasManualNameRef.current = true;
    userTouchedOriginRef.current = true;
    setTripName(preset.name);
    setOriginLoc({ address: preset.origin, lat: preset.origin_lat, lng: preset.origin_lng });
    setDestLoc({ address: preset.destination, lat: preset.destination_lat, lng: preset.destination_lng });
  };

  const submitTrip = async ({ startImmediately }) => {
    if (tripType === 'group' && !groupId) {
      setError('Please select or create a travel group first.');
      return;
    }
    const normalizedOrigin = hasConfirmedCoords(originLoc)
      ? { ...originLoc, lat: Number(originLoc.lat), lng: Number(originLoc.lng) }
      : null;
    const normalizedDestination = hasConfirmedCoords(destLoc)
      ? { ...destLoc, lat: Number(destLoc.lat), lng: Number(destLoc.lng) }
      : null;

    if (!normalizedOrigin || !normalizedDestination) {
      setError('Please select valid origin and destination locations.');
      return;
    }

    const oCity = normalizedOrigin.address?.split(',')[0]?.trim() || 'Origin';
    const dCity = normalizedDestination.address?.split(',')[0]?.trim() || 'Destination';
    const resolvedName = tripName.trim() || `${oCity} to ${dCity}`;

    setIsLoading(true);
    setSubmitAction(startImmediately ? 'start' : 'create');
    setError('');

    try {
      const data = await api.createTrip({
        tripType,
        group_id: tripType === 'solo' ? null : groupId,
        name: resolvedName,
        origin: normalizedOrigin.address.trim(),
        destination: normalizedDestination.address.trim(),
        origin_lat: normalizedOrigin.lat,
        origin_lng: normalizedOrigin.lng,
        destination_lat: normalizedDestination.lat,
        destination_lng: normalizedDestination.lng,
        distance,
        estimated_duration: duration,
        route_polyline: routeAlternatives[selectedRouteIndex]?.polyline || ''
      });

      if (!data?.trip?.id) {
        throw new Error('Trip was created but no trip ID was returned by server.');
      }

      if (startImmediately) {
        try {
          await api.startTrip(data.trip.id);
        } catch (startErr) {
          console.warn('Trip created, start warning:', startErr);
        }
      }

      useTripStore.getState().resetTrip();
      navigate(`/trips/${data.trip.id}`);
    } catch (err) {
      setError(err.message || 'Failed to create trip.');
    } finally {
      setIsLoading(false);
      setSubmitAction(null);
    }
  };

  const handleCreate = (e) => {
    e.preventDefault();
    submitTrip({ startImmediately: false });
  };

  return (
    <div className="w-full min-h-[calc(100dvh-3.5rem)] lg:grid lg:grid-cols-[440px_1fr] bg-white">
      {/* Mobile Compact Route Preview Map */}
      <div className="lg:hidden relative h-[200px] w-full border-b border-[#E8EAED]">
        <RoutePreviewMap origin={originLoc} destination={destLoc} polylineCoords={activeCoords} interactive={false} />
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[500] px-3 py-1 rounded-full bg-white shadow-gmap text-xs font-medium text-[#202124] tabular-nums whitespace-nowrap">
          {isRouting ? 'Calculating route…' : `${distance} · ${duration}`}
        </div>
      </div>

      {/* Left Panel: Compact Google Maps Form */}
      <div className="bg-white lg:border-r border-[#E8EAED] lg:h-[calc(100dvh-3.5rem)] lg:overflow-y-auto flex flex-col">
        <div className="px-5 pt-4 pb-3 border-b border-[#E8EAED] flex items-center gap-2.5 shrink-0">
          <Link
            to="/dashboard"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F1F3F4] text-[#5F6368] transition-colors"
            aria-label="Back to Dashboard"
          >
            <ArrowLeft className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </Link>
          <h1 className="font-display text-lg font-semibold text-[#202124]">
            {tripType === 'solo' ? 'Plan Solo Road Trip' : 'Plan Group Road Trip'}
          </h1>
        </div>

        <form onSubmit={handleCreate} className="flex-1 flex flex-col justify-between px-5 py-4 space-y-4">
          <div className="space-y-4">
            {/* Material 3 Segmented Mode Toggle: Group Convoy | Solo Trip */}
            <div className="grid grid-cols-2 p-1 rounded-full bg-[#F1F3F4] border border-[#E8EAED]">
              <button
                type="button"
                onClick={() => setTripType('group')}
                className={`py-2 rounded-full text-xs font-medium transition-colors ${
                  tripType === 'group' ? 'bg-white text-[#1A73E8] shadow-gmap-sm' : 'text-[#5F6368] hover:text-[#202124]'
                }`}
              >
                Group Convoy
              </button>
              <button
                type="button"
                onClick={() => {
                  setTripType('solo');
                  setError('');
                }}
                className={`py-2 rounded-full text-xs font-medium transition-colors ${
                  tripType === 'solo' ? 'bg-white text-[#1A73E8] shadow-gmap-sm' : 'text-[#5F6368] hover:text-[#202124]'
                }`}
              >
                Solo Trip
              </button>
            </div>

            {/* Compact Preset Chips */}
            <div>
              <span className="text-[11px] font-medium text-[#5F6368] block mb-2">Quick Route Presets</span>
              <div className="flex flex-wrap gap-1.5">
                {tripPresets.map((preset, idx) => {
                  const active = tripName === preset.name;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors tabular-nums ${
                        active
                          ? 'bg-[#E8F0FE] text-[#1A73E8] border border-[#D2E3FC]'
                          : 'bg-[#F1F3F4] text-[#202124] hover:bg-[#E8EAED] border border-transparent'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#FCE8E6] text-[#D93025] text-xs font-medium">
                {error}
              </div>
            )}

            {/* Travel Group Selector (Hidden in Solo Trip mode) */}
            {tripType === 'group' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#5F6368]">Travel Group</label>
                <div className="flex items-center gap-2 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setIsJoinGroupOpen(true)}
                    className="text-[#1A73E8] hover:underline flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Join</span>
                  </button>
                  <span className="text-[#DADCE0]">·</span>
                  <button
                    type="button"
                    onClick={() => setIsCreateGroupOpen(true)}
                    className="text-[#1A73E8] hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>New Group</span>
                  </button>
                </div>
              </div>

              {groups.length === 0 ? (
                <div className="p-3 rounded-xl bg-[#F8F9FA] border border-[#E8EAED] flex items-center justify-between gap-2">
                  <span className="text-xs text-[#5F6368]">No groups yet.</span>
                  <button
                    type="button"
                    onClick={() => setIsCreateGroupOpen(true)}
                    className="px-3 py-1.5 rounded-full bg-[#1A73E8] text-white text-xs font-medium"
                  >
                    Create Group
                  </button>
                </div>
              ) : (
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8]"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.invite_code})
                    </option>
                  ))}
                </select>
              )}
            </div>
            )}

            {/* Trip Name */}
            <div>
              <label className="block text-xs font-medium text-[#5F6368] mb-1.5">Trip Name</label>
              <input
                type="text"
                value={tripName}
                onChange={(e) => {
                  hasManualNameRef.current = e.target.value.trim().length > 0;
                  setTripName(e.target.value);
                }}
                placeholder="Auto-filled from route or enter custom name"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8EAED] text-[#202124] placeholder-[#80868B] text-base sm:text-sm focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            {/* Stacked Origin & Destination with Swap */}
            <div className="relative space-y-2.5">
              <LocationInput
                label="Origin"
                placeholder="Current location or search starting point"
                value={originLoc}
                onChange={(val) => {
                  userTouchedOriginRef.current = true;
                  setOriginLoc(val);
                }}
                iconColor="text-[#188038]"
                allowCurrentLocation={true}
                biasCoords={originLoc}
              />

              <div className="flex justify-end -my-1 relative z-10 pr-2">
                <button
                  type="button"
                  onClick={handleSwapLocations}
                  title="Swap origin and destination"
                  aria-label="Swap origin and destination"
                  className="w-8 h-8 rounded-full bg-white border border-[#E8EAED] shadow-gmap-sm flex items-center justify-center text-[#5F6368] hover:text-[#1A73E8] hover:bg-[#F8F9FA] transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>

              <LocationInput
                label="Destination"
                placeholder="Where are you heading?"
                value={destLoc}
                onChange={setDestLoc}
                iconColor="text-[#D93025]"
                showRecommendations={true}
                biasCoords={originLoc}
                recentDestinations={recentTripsDestinations}
              />
            </div>

            {/* Compact Route Summary Strip */}
            <div className="bg-[#F8F9FA] border border-[#E8EAED] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#5F6368]">
                <Route className="w-4 h-4 text-[#1A73E8]" strokeWidth={1.75} />
                <span className="font-medium text-[#202124]">Route Summary</span>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold text-[#1A73E8] tabular-nums">
                <span>{isRouting ? '…' : distance}</span>
                <span className="text-[#DADCE0]">·</span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {isRouting ? '…' : duration}
                </span>
              </div>
            </div>

            {/* Route Alternatives */}
            {!isRouting && routeAlternatives.length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#5F6368]">Route Option</label>
                <div className="divide-y divide-[#E8EAED] border border-[#E8EAED] rounded-xl overflow-hidden">
                  {routeAlternatives.map((alt, idx) => {
                    const selected = selectedRouteIndex === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleRouteSelect(idx)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors ${
                          selected ? 'bg-[#E8F0FE]/60' : 'bg-white hover:bg-[#F8F9FA]'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <p className={`text-xs font-semibold truncate ${selected ? 'text-[#1A73E8]' : 'text-[#202124]'}`}>
                            {alt.summary}
                            {idx === 0 && (
                              <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E6F4EA] text-[#188038]">
                                Fastest
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#5F6368] tabular-nums mt-0.5">
                            {alt.distance} · {alt.duration}
                          </p>
                        </div>
                        {selected && <Check className="w-4 h-4 text-[#1A73E8] shrink-0" strokeWidth={2} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Two-Button Action Row: Create Trip (Preview) vs Start Now */}
          <div className="sticky bottom-0 bg-white/95 backdrop-blur-xs pt-3 pb-1 border-t border-[#E8EAED]">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="submit"
                disabled={isLoading || (tripType === 'group' && !groupId) || !originLoc || !destLoc || distance === '-- km' || distance === 'Unknown'}
                className="min-h-[44px] py-2.5 px-4 rounded-full bg-[#1A73E8] hover:bg-[#1557D0] text-white font-medium text-sm shadow-gmap-sm transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
              >
                <span>{isLoading && submitAction === 'create' ? 'Creating…' : 'Create Trip'}</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => submitTrip({ startImmediately: true })}
                disabled={isLoading || (tripType === 'group' && !groupId) || !originLoc || !destLoc || distance === '-- km' || distance === 'Unknown'}
                className="min-h-[44px] py-2.5 px-4 rounded-full bg-[#E8F0FE] hover:bg-[#D2E3FC] text-[#1A73E8] font-medium text-sm transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
              >
                <span>{isLoading && submitAction === 'start' ? 'Starting…' : 'Start Now'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Right Panel: Live Interactive Leaflet Map Preview */}
      <div className="hidden lg:block sticky top-14 h-[calc(100dvh-3.5rem)] relative">
        <RoutePreviewMap origin={originLoc} destination={destLoc} polylineCoords={activeCoords} interactive={true} />
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[500] px-4 py-2 rounded-full bg-white shadow-gmap flex items-center gap-3 text-xs font-medium text-[#202124] tabular-nums">
          <span className="text-[#188038] font-semibold">{originLoc?.address?.split(',')[0] || 'Origin'}</span>
          <span className="text-[#80868B]">→</span>
          <span className="text-[#D93025] font-semibold">{destLoc?.address?.split(',')[0] || 'Destination'}</span>
          <span className="h-3.5 w-px bg-[#E8EAED]" />
          <span className="text-[#1A73E8] font-semibold">
            {isRouting ? 'Calculating…' : `${distance} · ${duration}`}
          </span>
        </div>
      </div>

      <CreateGroupModal
        isOpen={isCreateGroupOpen}
        onClose={() => setIsCreateGroupOpen(false)}
        onGroupCreated={handleGroupCreatedOrJoined}
      />
      <JoinGroupModal
        isOpen={isJoinGroupOpen}
        onClose={() => setIsJoinGroupOpen(false)}
        onGroupJoined={handleGroupCreatedOrJoined}
      />
    </div>
  );
}

export default CreateTrip;
