import { create } from 'zustand';
import api from '../services/api.js';
import { getSocket } from '../services/socket.js';
import useAuthStore from './authStore.js';

/**
 * Universal Selector: Merges database group members and real-time live reporting travelers
 * into a deduplicated, rich, intelligently sorted traveler array with Convoy Intelligence.
 * Evaluates: Leader, Arrived, Long Stop, Behind, Speed, Distance, and Progress.
 */
export function selectTravelers(
  members = [],
  liveLocations = {},
  currentUserId = null,
  tripDestination = null,
  onlineUserIds = [],
  isSocketConnected = false
) {
  const memberMap = new Map();
  const currentUserName = members.find(m => m.id === currentUserId)?.name?.toLowerCase() || '';

  // 1. Ingest database registered group members
  (members || []).forEach((m) => {
    if (m && m.id) {
      memberMap.set(m.id, {
        id: m.id,
        name: m.name || 'Traveler',
        email: m.email || '',
        profile_image: m.profile_image || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.name || m.id}`,
        role: m.role || 'MEMBER',
        location_sharing: m.location_sharing !== false,
        assigned_route_polyline: m.assigned_route_polyline || null
      });
    }
  });

  // 2. Ingest/Merge live reporting members from Redis/Socket.IO with alias resolution
  Object.values(liveLocations || {}).forEach((loc) => {
    if (!loc || (!loc.userId && !loc.id)) return;
    const rawId = loc.userId || loc.id;
    const rawName = (loc.userName || '').toLowerCase();

    // Check if this simulated record is an alias for the current logged-in user
    let targetId = rawId;
    if (currentUserId && (rawId === currentUserId || (rawId.startsWith('sim-') && currentUserName && (rawName === currentUserName || currentUserName.includes(rawName))))) {
      targetId = currentUserId;
    }

    const existing = memberMap.get(targetId) || {};
    memberMap.set(targetId, {
      ...existing,
      id: targetId,
      name: (targetId === currentUserId && existing.name) ? existing.name : (loc.userName || existing.name || 'Traveler'),
      profile_image: (targetId === currentUserId && existing.profile_image) ? existing.profile_image : (loc.userImage || existing.profile_image || `https://api.dicebear.com/7.x/avataaars/svg?seed=${loc.userName || targetId}`),
      role: existing.role || 'MEMBER',
      location_sharing: loc.locationSharing !== false
    });
  });

  const now = Date.now();

  // 3. Compile full traveler intelligence state
  const rawTravelers = Array.from(memberMap.values()).map((traveler) => {
    // Find location telemetry (check direct ID or aliased simulated ID)
    let loc = (liveLocations && liveLocations[traveler.id]) || null;
    if (!loc && traveler.id === currentUserId) {
      const simAlias = Object.values(liveLocations || {}).find(l => {
        if (!l) return false;
        const lName = (l.userName || '').toLowerCase();
        return l.userId?.startsWith('sim-') && currentUserName && (lName === currentUserName || currentUserName.includes(lName));
      });
      if (simAlias) loc = simAlias;
    }
    loc = loc || {};

    const isMe = traveler.id === currentUserId;
    const isSharingOff = traveler.location_sharing === false || loc.locationSharing === false || loc.status === 'LOCATION_OFF';
    const isOnline = (Array.isArray(onlineUserIds) && onlineUserIds.includes(traveler.id)) || (isMe && isSocketConnected);
    const hasGpsFix = Boolean(loc.latitude && loc.longitude);

    // Freshness & Stale Calculation (prefer server receivedAt to avoid device clock skew)
    const timestamp = loc.receivedAt || loc.timestamp || (loc.lastSeen ? new Date(loc.lastSeen).getTime() : null);
    const ageSeconds = timestamp ? Math.max(0, Math.round((now - timestamp) / 1000)) : null;
    const isStale = ageSeconds !== null && ageSeconds > 180; // older than 3 mins

    // Status resolution (exclusive, non-conflicting: presence decoupled from GPS)
    let status = 'OFFLINE';
    if (isSharingOff) {
      status = 'LOCATION_OFF';
    } else if (loc.status === 'ARRIVED') {
      status = 'ARRIVED';
    } else if (isStale && !isOnline) {
      status = 'STALE';
    } else if (loc.status && hasGpsFix && !isStale) {
      status = loc.status; // 'MOVING' | 'POSSIBLE_STOP' | 'STOPPED' | 'SPLIT' | 'REJOINED' | 'ARRIVED'
    } else if (hasGpsFix && !isStale) {
      status = (loc.speed && loc.speed > 3) ? 'MOVING' : 'STOPPED';
    } else if (isOnline) {
      status = 'ONLINE';
    }

    // Stop duration calculation
    let stopDurationText = null;
    let isLongStop = loc.isLongStop || false;
    let stopDurationMinutes = 0;

    if (status === 'STOPPED' || status === 'POSSIBLE_STOP') {
      if (loc.stoppedSince) {
        const stopStartMs = new Date(loc.stoppedSince).getTime();
        const stoppedSec = Math.max(0, Math.round((now - stopStartMs) / 1000));
        stopDurationMinutes = Math.round(stoppedSec / 60);
        stopDurationText = stopDurationMinutes < 1 ? 'Just stopped' : `${stopDurationMinutes} min`;
      } else if (loc.stopDurationSeconds) {
        stopDurationMinutes = Math.round(loc.stopDurationSeconds / 60);
        stopDurationText = stopDurationMinutes < 1 ? 'Just stopped' : `${stopDurationMinutes} min`;
      }

      if (stopDurationMinutes >= 10) {
        isLongStop = true;
      }
    }

    // Arrival formatted time
    let arrivedAtTimeText = null;
    if (status === 'ARRIVED' && loc.arrivedAt) {
      const arrivedDate = new Date(loc.arrivedAt);
      arrivedAtTimeText = arrivedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // Best Location Name (City / Highway / Landmark)
    let locationName = loc.stoppedLocationName || loc.locationName || null;
    if (!locationName && loc.latitude && loc.longitude) {
      locationName = `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`;
    }

    // Route progress
    const routeProgress = loc.routeProgress !== undefined ? loc.routeProgress : 0;
    const distanceToDestinationKm = loc.distanceToDestinationKm !== undefined ? loc.distanceToDestinationKm : null;

    return {
      ...traveler,
      isMe,
      status,
      speed: (status === 'STOPPED' || status === 'POSSIBLE_STOP' || status === 'ARRIVED') ? 0 : (loc.speed !== undefined ? loc.speed : null),
      heading: loc.heading || 0,
      latitude: loc.latitude || null,
      longitude: loc.longitude || null,
      accuracy: loc.accuracy || null,
      distanceFromGroupKm: loc.distanceFromGroupKm !== undefined ? loc.distanceFromGroupKm : null,
      eta: status === 'ARRIVED' ? 'Arrived' : (loc.eta || null),
      etaAt: status === 'ARRIVED' ? null : (loc.etaAt || null),
      isEtaEstimate: Boolean(loc.isEtaEstimate),
      locationName: status === 'ARRIVED'
        ? (tripDestination || locationName || 'Destination Point')
        : (locationName || (isSharingOff ? 'Location sharing paused' : (isOnline ? 'Waiting for GPS...' : 'Location unavailable'))),
      stoppedLocationName: loc.stoppedLocationName || null,
      stoppedSince: loc.stoppedSince || null,
      stopDurationText,
      stopDurationMinutes,
      isLongStop,
      nearbyPetrol: loc.nearbyPetrol || null,
      nearbyHotel: loc.nearbyHotel || null,
      arrivedAt: loc.arrivedAt || null,
      arrivedAtTimeText,
      routeProgress,
      distanceToDestinationKm,
      isLeader: false, // Calculated in pass below
      lastSeen: timestamp,
      ageSeconds,
      isStale,
      isOnline,
      hasGpsFix,
      isSharingOff,
      assigned_route_polyline: traveler.assigned_route_polyline || null
    };
  });

  // 4. Determine Leader among active non-arrived travelers based on route progress
  const activeTraveling = rawTravelers.filter(t => t.status !== 'ARRIVED' && t.latitude && t.longitude && !t.isSharingOff);
  let leaderId = null;
  let maxProgress = -1;
  let leaderTravelerObj = null;

  if (activeTraveling.length > 0) {
    for (const t of activeTraveling) {
      const prog = t.routeProgress !== undefined ? t.routeProgress : (1000 - (t.distanceToDestinationKm || 1000));
      if (prog > maxProgress) {
        maxProgress = prog;
        leaderId = t.id;
        leaderTravelerObj = t;
      }
    }
  }

  const travelers = rawTravelers.map(t => {
    const isLeader = t.id === leaderId && t.status !== 'ARRIVED';
    let convoyRole = 'MAIN_CONVOY';
    if (t.status === 'ARRIVED') convoyRole = 'ARRIVED';
    else if (isLeader) convoyRole = 'LEADER';
    else if (t.status === 'SPLIT' || t.status === 'FALLING_BEHIND' || t.status === 'OFF_ROUTE') convoyRole = 'BEHIND';
    else if (t.status === 'STOPPED' || t.status === 'POSSIBLE_STOP') convoyRole = 'STOPPED';

    // Calculate relative distance and human-readable position statement
    let distanceFromLeaderKm = null;
    let relativePositionText = 'With group';

    if (isLeader) {
      relativePositionText = 'Leader';
    } else if (t.status === 'ARRIVED') {
      relativePositionText = 'Arrived';
    } else if (t.status === 'OFF_ROUTE') {
      relativePositionText = 'Off route';
    } else if (t.status === 'STOPPED' || t.status === 'POSSIBLE_STOP') {
      relativePositionText = 'Stopped';
    } else if (leaderTravelerObj && leaderTravelerObj.distanceToDestinationKm !== null && t.distanceToDestinationKm !== null) {
      const diff = Math.round((t.distanceToDestinationKm - leaderTravelerObj.distanceToDestinationKm) * 10) / 10;
      if (diff > 0.3) {
        distanceFromLeaderKm = diff;
        relativePositionText = `${diff} km behind leader`;
      } else if (diff < -0.3) {
        distanceFromLeaderKm = diff;
        relativePositionText = `${Math.abs(diff)} km ahead of convoy`;
      } else {
        relativePositionText = 'With group';
      }
    } else if (t.distanceFromGroupKm !== null) {
      if (t.distanceFromGroupKm > 2) {
        relativePositionText = `${t.distanceFromGroupKm} km behind leader`;
      } else {
        relativePositionText = 'With group';
      }
    }

    return {
      ...t,
      isLeader,
      convoyRole,
      distanceFromLeaderKm,
      relativePositionText
    };
  });

  // 5. Intelligent Convoy Hierarchy Sorting:
  // 1. Leader -> 2. Arrived -> 3. Behind -> 4. Stopped -> 5. Moving -> 6. Offline
  return travelers.sort((a, b) => {
    if (a.isLeader && !b.isLeader) return -1;
    if (!a.isLeader && b.isLeader) return 1;

    const roleRank = (role) => {
      if (role === 'LEADER') return 1;
      if (role === 'ARRIVED') return 2;
      if (role === 'BEHIND') return 3;
      if (role === 'STOPPED') return 4;
      if (role === 'MAIN_CONVOY') return 5;
      return 6;
    };

    const rankA = roleRank(a.convoyRole);
    const rankB = roleRank(b.convoyRole);
    if (rankA !== rankB) return rankA - rankB;

    return a.name.localeCompare(b.name);
  });
}

function resolveLiveLocation(liveLocations = {}, members = [], userId) {
  if (!userId || !liveLocations) return null;
  if (liveLocations[userId]?.latitude && liveLocations[userId]?.longitude) {
    return liveLocations[userId];
  }
  const memberName = (members.find(m => m.id === userId)?.name || '').toLowerCase();
  if (!memberName) return liveLocations[userId] || null;

  const simAlias = Object.values(liveLocations).find((l) => {
    if (!l || !l.userId?.startsWith('sim-')) return false;
    const lName = (l.userName || '').toLowerCase();
    return lName === memberName || memberName.includes(lName);
  });
  return simAlias || liveLocations[userId] || null;
}

export const useTripStore = create((set, get) => ({
  trip: null,
  group: null,
  isOwner: false,
  members: [],
  liveLocations: {},
  stops: [],
  pois: [],
  events: [],
  chatMessages: [],
  groupCenter: null,
  groupEta: { formattedEta: 'ETA unavailable', totalMinutes: null, etaAt: null, isEstimate: false },
  routeCoords: [], // Fetched polyline geometry for the map and simulation
  
  // UI & Interaction states
  selectedMemberId: null,
  followingMemberId: null,
  selectedStop: null,
  selectedPOI: null,
  activeAlert: null,
  isSharingLocation: true,
  isLoadingTrip: true,
  connectionStatus: 'connected',
  offlineQueueCount: 0,
  onlineUserIds: [],
  gpsWarning: null,

  // Map camera focus & coordination state
  mapInstance: null,
  mapFocus: null, // { lat, lng, zoom, zoomDelta, fitGroup, follow, force, targetId, timestamp }
  layerVisibility: { route: true, stops: true, members: true, fuel: true, hotel: true, food: true },
  isDrawerOpen: true,
  isDrawerResizing: false,
  desktopDrawerOverlapsControls: false,
  activeDrawerTab: 'MEMBERS', // 'MEMBERS' | 'TIMELINE' | 'CHAT'
  bottomSheetHeight: 56,

  // Simulation mode states
  isSimulationActive: false,
  simulationSpeed: 1, // 1x, 2x, 5x, 10x
  simulationScenario: 'standard',

  // Actions
  fetchTripDetails: async (tripId) => {
    set({ isLoadingTrip: true });
    try {
      const [data, poisRes] = await Promise.all([
        api.getTripDetails(tripId),
        api.getTripPOIs ? api.getTripPOIs(tripId).catch(() => ({ pois: [] })) : Promise.resolve({ pois: [] })
      ]);

      const currentUserId = useAuthStore.getState().user?.id;
      const myMember = currentUserId
        ? (data.members || []).find(m => m.id === currentUserId)
        : null;

      set({
        trip: data.trip,
        group: data.group,
        isOwner: data.isOwner,
        members: data.members || [],
        ...(myMember && typeof myMember.location_sharing === 'boolean' && {
          isSharingLocation: myMember.location_sharing
        }),
        liveLocations: data.liveLocations || {},
        stops: data.stops || [],
        pois: (poisRes && Array.isArray(poisRes.pois)) ? poisRes.pois : [],
        events: data.events || [],
        chatMessages: data.chatMessages || [],
        isLoadingTrip: false
      });
      return data;
    } catch (err) {
      console.error('[TripStore] Fetch error:', err);
      set({ isLoadingTrip: false });
      throw err;
    }
  },

  setTripData: (data) => set(data),
  setRouteCoords: (coords) => set({ routeCoords: coords }),

  applyLocationBatch: (location, allLocations) => {
    set((state) => {
      let nextLiveLocations = state.liveLocations;
      if (allLocations && typeof allLocations === 'object') {
        nextLiveLocations = { ...allLocations };
      } else if (location) {
        const uid = location.userId || location.id;
        if (uid) {
          nextLiveLocations = { ...state.liveLocations, [uid]: location };
        }
      }
      if (location) {
        const uid = location.userId || location.id;
        if (uid && !allLocations?.[uid]) {
          nextLiveLocations = { ...nextLiveLocations, [uid]: location };
        }
      }

      const newMembers = [...state.members];
      Object.values(nextLiveLocations || {}).forEach((loc) => {
        if (!loc || (!loc.userId && !loc.id)) return;
        const id = loc.userId || loc.id;
        const idx = newMembers.findIndex((m) => m.id === id);
        if (idx === -1) {
          newMembers.push({
            id,
            name: loc.userName || 'Traveler',
            email: '',
            profile_image: loc.userImage || '',
            role: 'MEMBER',
            location_sharing: loc.locationSharing !== false,
            joined_at: new Date().toISOString()
          });
        } else if (loc.userName && !newMembers[idx].name) {
          newMembers[idx] = {
            ...newMembers[idx],
            name: loc.userName,
            profile_image: loc.userImage || newMembers[idx].profile_image
          };
        }
      });

      const followId = state.followingMemberId;
      const followLoc = followId ? resolveLiveLocation(nextLiveLocations, newMembers, followId) : null;

      return {
        liveLocations: nextLiveLocations,
        members: newMembers,
        ...(followLoc?.latitude && followLoc?.longitude && {
          mapFocus: {
            lat: Number(followLoc.latitude),
            lng: Number(followLoc.longitude),
            follow: true,
            targetId: followId,
            timestamp: Date.now()
          }
        })
      };
    });
  },

  setLiveLocations: (locations) => {
    set((state) => {
      // Upsert into members array without duplicates
      const newMembers = [...state.members];
      Object.values(locations || {}).forEach((loc) => {
        if (loc && (loc.userId || loc.id)) {
          const id = loc.userId || loc.id;
          const exists = newMembers.some((m) => m.id === id);
          if (!exists) {
            newMembers.push({
              id,
              name: loc.userName || 'Traveler',
              email: '',
              profile_image: loc.userImage || '',
              role: 'MEMBER',
              location_sharing: loc.locationSharing !== false,
              joined_at: new Date().toISOString()
            });
          }
        }
      });

      const followId = state.followingMemberId;
      const followLoc = followId ? resolveLiveLocation(locations, newMembers, followId) : null;

      return {
        liveLocations: locations,
        members: newMembers,
        ...(followLoc?.latitude && followLoc?.longitude && {
          mapFocus: {
            lat: Number(followLoc.latitude),
            lng: Number(followLoc.longitude),
            follow: true,
            targetId: followId,
            timestamp: Date.now()
          }
        })
      };
    });
  },

  updateMemberLocation: (location) => {
    set((state) => {
      const userId = location.userId || location.id;
      if (!userId) return state;

      // Upsert into members array without duplicates
      const newMembers = [...state.members];
      const memberIndex = newMembers.findIndex((m) => m.id === userId);
      if (memberIndex === -1) {
        newMembers.push({
          id: userId,
          name: location.userName || 'Traveler',
          email: '',
          profile_image: location.userImage || '',
          role: 'MEMBER',
          location_sharing: location.locationSharing !== false,
          joined_at: new Date().toISOString()
        });
      } else if (location.userName && !newMembers[memberIndex].name) {
        newMembers[memberIndex] = {
          ...newMembers[memberIndex],
          name: location.userName,
          profile_image: location.userImage || newMembers[memberIndex].profile_image
        };
      }

      const nextLiveLocations = {
        ...state.liveLocations,
        [userId]: location
      };
      const followId = state.followingMemberId;
      const followLoc = followId ? resolveLiveLocation(nextLiveLocations, newMembers, followId) : null;

      return {
        liveLocations: nextLiveLocations,
        members: newMembers,
        ...(followLoc?.latitude && followLoc?.longitude && {
          mapFocus: {
            lat: Number(followLoc.latitude),
            lng: Number(followLoc.longitude),
            follow: true,
            targetId: followId,
            timestamp: Date.now()
          }
        })
      };
    });
  },

  setGroupCenterAndEta: (groupCenter, groupEta) => {
    set({ groupCenter, groupEta });
  },

  addEvent: (event) => {
    set((state) => {
      if (state.events.some(e => e.id === event.id)) return state;
      const updatedEvents = [event, ...state.events];

      let alert = null;
      if (event.event_type === 'MEMBER_FELL_BEHIND' || event.event_type === 'GROUP_SPLIT') {
        alert = {
          type: 'warning',
          title: 'Convoy Separation Alert',
          message: event.metadata?.message || `${event.user_name} is falling behind the convoy!`,
          targetUserId: event.user_id,
          userName: event.user_name,
          actionLabel: `View ${event.user_name}`,
          timestamp: Date.now()
        };
      } else if (event.event_type === 'LONG_STOP') {
        alert = {
          type: 'danger',
          title: 'Stationary Stop (10+ min)',
          message: event.metadata?.message || `${event.user_name} has stopped for 10 min!`,
          targetUserId: event.user_id,
          userName: event.user_name,
          locationName: event.location_name,
          nearbyPetrol: event.metadata?.nearbyPetrol,
          nearbyHotel: event.metadata?.nearbyHotel,
          actionLabel: 'View Stop',
          timestamp: Date.now()
        };
      } else if (event.event_type === 'STOP_STARTED') {
        alert = {
          type: 'danger',
          title: 'Stop Detected',
          message: `${event.user_name} stopped at ${event.location_name || 'Highway'}`,
          targetStopId: event.metadata?.stopId,
          targetUserId: event.user_id,
          userName: event.user_name,
          locationName: event.location_name,
          actionLabel: 'View Stop',
          timestamp: Date.now()
        };
      } else if (event.event_type === 'MEMBER_ARRIVED') {
        alert = {
          type: 'success',
          title: 'Destination Reached',
          message: event.metadata?.message || `${event.user_name} has arrived at destination!`,
          targetUserId: event.user_id,
          userName: event.user_name,
          actionLabel: `View ${event.user_name}`,
          timestamp: Date.now()
        };
      } else if (event.event_type === 'ALL_MEMBERS_ARRIVED') {
        alert = {
          type: 'success',
          title: 'Everyone Has Arrived!',
          message: event.metadata?.message || `All travelers have reached destination!`,
          actionLabel: 'View Group',
          timestamp: Date.now()
        };
      } else if (event.event_type === 'SOS_ALERT') {
        alert = {
          type: 'danger',
          title: 'SOS · Need Help',
          message: event.metadata?.message || `${event.user_name || 'A member'} needs help!`,
          targetUserId: event.user_id,
          userName: event.user_name,
          locationCoords: event.metadata?.locationCoords || (event.latitude && event.longitude ? { lat: event.latitude, lng: event.longitude } : null),
          actionLabel: 'Locate',
          timestamp: Date.now()
        };
      } else if (event.event_type === 'MEMBER_REJOINED') {
        alert = {
          type: 'success',
          title: 'Member Rejoined',
          message: event.metadata?.message || `${event.user_name} rejoined the convoy!`,
          targetUserId: event.user_id,
          userName: event.user_name,
          actionLabel: `View ${event.user_name}`,
          timestamp: Date.now()
        };
      } else if (event.event_type === 'STATUS_PING') {
        const statusType = event.metadata?.statusType;
        alert = {
          type: statusType === 'ALL_CLEAR' ? 'success' : statusType === 'LOW_FUEL' || statusType === 'TRAFFIC' ? 'warning' : 'info',
          title: event.metadata?.label || 'Convoy Status',
          message: event.metadata?.message || `${event.user_name || 'Traveler'} shared a status update`,
          targetUserId: event.user_id,
          userName: event.user_name,
          actionLabel: event.user_name ? `Locate ${event.user_name}` : undefined,
          timestamp: Date.now()
        };
      }

      return {
        events: updatedEvents,
        ...(alert && { activeAlert: alert })
      };
    });
  },

  addStop: (stop) => {
    set((state) => ({
      stops: [stop, ...state.stops.filter(s => s.id !== stop.id)]
    }));
  },

  addPlannedStopFromPOI: (poi) => {
    if (!poi) return;
    const lat = Number(poi.latitude ?? poi.lat);
    const lng = Number(poi.longitude ?? poi.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const stopObj = {
      id: `planned-${poi.id}`,
      location_name: poi.name,
      category: poi.category || 'poi',
      latitude: lat,
      longitude: lng,
      started_at: new Date().toISOString(),
      ended_at: new Date().toISOString(),
      duration_seconds: 0,
      isPlanned: true
    };
    set((state) => ({
      stops: [stopObj, ...state.stops.filter(s => s.id !== stopObj.id)],
      selectedPOI: null,
      mapFocus: { lat, lng, zoom: 14, force: true, targetId: stopObj.id, timestamp: Date.now() }
    }));
    const trip = get().trip;
    if (trip?.id && trip.status === 'ACTIVE') {
      getSocket()?.emit('trip:planned_stop', { tripId: trip.id, stop: stopObj });
    }
  },

  updateStop: (stop) => {
    set((state) => ({
      stops: state.stops.map(s => s.id === stop.id ? { ...s, ...stop } : s)
    }));
  },

  updateMemberStatus: (userId, status, locationSharing) => {
    set((state) => {
      const updatedMembers = locationSharing !== undefined
        ? state.members.map(m => m.id === userId ? { ...m, location_sharing: locationSharing } : m)
        : state.members;
      const loc = state.liveLocations[userId];
      if (!loc) {
        return { members: updatedMembers };
      }
      return {
        members: updatedMembers,
        liveLocations: {
          ...state.liveLocations,
          [userId]: {
            ...loc,
            status: status || loc.status,
            ...(locationSharing !== undefined && { locationSharing })
          }
        }
      };
    });
  },

  setSelectedMemberId: (id) => set((state) => ({
    selectedMemberId: id,
    followingMemberId: id ? state.followingMemberId : null,
    ...(id && { selectedPOI: null })
  })),

  setFollowingMemberId: (id) => set({ followingMemberId: id }),

  setSelectedStop: (stop) => set({ selectedStop: stop }),

  setSelectedPOI: (poi) => set((state) => ({
    selectedPOI: poi,
    ...(poi && { selectedMemberId: null, followingMemberId: null })
  })),

  setPOIs: (pois) => set({ pois: Array.isArray(pois) ? pois : [] }),

  clearActiveAlert: () => set({ activeAlert: null }),

  // Map camera focus and navigation actions
  focusLocation: (lat, lng, zoom = 14) => {
    set({
      followingMemberId: null,
      mapFocus: { lat, lng, zoom, force: true, timestamp: Date.now() }
    });
  },

  zoomMap: (delta) => {
    set({
      mapFocus: { zoomDelta: delta, force: true, timestamp: Date.now() }
    });
  },

  fitConvoy: () => {
    set({
      followingMemberId: null,
      mapFocus: { fitGroup: true, force: true, timestamp: Date.now() }
    });
  },

  focusMember: (userId) => {
    const state = get();
    const loc = resolveLiveLocation(state.liveLocations, state.members, userId);
    if (loc && loc.latitude && loc.longitude) {
      set({
        selectedMemberId: userId,
        followingMemberId: userId,
        mapFocus: {
          lat: Number(loc.latitude),
          lng: Number(loc.longitude),
          zoom: 15,
          force: true,
          targetId: userId,
          timestamp: Date.now()
        }
      });
    } else {
      set({ selectedMemberId: userId, followingMemberId: userId });
    }
  },

  focusStop: (stop) => {
    if (stop && stop.latitude && stop.longitude) {
      set({
        selectedStop: stop,
        mapFocus: {
          lat: stop.latitude,
          lng: stop.longitude,
          zoom: 15,
          force: true,
          targetId: stop.id,
          timestamp: Date.now()
        }
      });
    } else {
      set({ selectedStop: stop });
    }
  },

  toggleLayer: (layerName) => {
    set((state) => ({
      layerVisibility: {
        ...state.layerVisibility,
        [layerName]: !state.layerVisibility[layerName]
      }
    }));
  },

  setMapInstance: (mapInstance) => set({ mapInstance }),
  setDrawerOpen: (isOpen) => set({ isDrawerOpen: isOpen }),
  setDrawerResizing: (isResizing) => set({ isDrawerResizing: Boolean(isResizing) }),
  setDesktopDrawerOverlapsControls: (overlaps) => set({ desktopDrawerOverlapsControls: Boolean(overlaps) }),
  setActiveDrawerTab: (tab) => set({ activeDrawerTab: tab, isDrawerOpen: tab !== null }),
  setBottomSheetHeight: (height) => set({ bottomSheetHeight: height }),
  addChatMessage: (message) => set((state) => {
    const existingIdx = state.chatMessages.findIndex((m) =>
      (message.clientTempId && m.id === message.clientTempId) ||
      (m.pending && m.userId === message.userId && m.text === message.text)
    );
    if (existingIdx !== -1) {
      const next = [...state.chatMessages];
      next[existingIdx] = { ...message, pending: false };
      return { chatMessages: next.slice(-100) };
    }
    if (state.chatMessages.some((m) => m.id === message.id)) {
      return state;
    }
    return { chatMessages: [...state.chatMessages, message].slice(-100) };
  }),
  setChatMessages: (messages) => set({ chatMessages: messages.slice(-100) }),

  toggleLocationSharing: () => {
    const nextVal = !get().isSharingLocation;
    set({ isSharingLocation: nextVal });
    const socket = getSocket();
    const trip = get().trip;
    if (socket && trip) {
      if (nextVal) {
        socket.emit('location:sharing:start', { tripId: trip.id });
      } else {
        socket.emit('location:sharing:stop', { tripId: trip.id });
      }
    }
  },

  setSimulationActive: (active) => set({ isSimulationActive: active }),
  setSimulationSpeed: (speed) => set({ simulationSpeed: speed }),
  setSimulationScenario: (scenario) => set({ simulationScenario: scenario }),
  setConnectionStatus: (status) => set({ connectionStatus: status }),
  setOfflineQueueCount: (count) => set({ offlineQueueCount: count }),
  setOnlineUserIds: (ids) => set({ onlineUserIds: Array.isArray(ids) ? ids : [] }),
  setGpsWarning: (warning) => set({ gpsWarning: warning }),

  resetTrip: () => set({
    trip: null,
    group: null,
    isOwner: false,
    isSharingLocation: true,
    members: [],
    liveLocations: {},
    stops: [],
    pois: [],
    events: [],
    chatMessages: [],
    groupCenter: null,
    groupEta: { formattedEta: 'ETA unavailable', totalMinutes: null, etaAt: null, isEstimate: false },
    routeCoords: [],
    selectedMemberId: null,
    followingMemberId: null,
    selectedStop: null,
    selectedPOI: null,
    activeAlert: null,
    mapFocus: null,
    desktopDrawerOverlapsControls: false,
    isSimulationActive: false,
    offlineQueueCount: 0,
    onlineUserIds: [],
    gpsWarning: null
  })
}));

export default useTripStore;
