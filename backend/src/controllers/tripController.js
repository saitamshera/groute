import { z } from 'zod';
import db from '../models/db.js';
import redisStore from '../services/redisStore.js';
import mapService from '../services/mapService.js';
import eventEngine from '../services/eventEngine.js';
import { broadcastTripTelemetry, clearTripPresence } from '../sockets/socketHandler.js';
import { v4 as uuidv4 } from 'uuid';

export const createTripSchema = z.object({
  body: z.object({
    tripType: z.enum(['solo', 'group']).optional(),
    trip_type: z.enum(['solo', 'group']).optional(),
    group_id: z.string().max(100).optional().nullable(),
    name: z.string().trim().min(2, 'Trip name must be at least 2 characters').max(100, 'Trip name must be at most 100 characters'),
    origin: z.string().trim().min(1, 'Origin is required').max(200),
    destination: z.string().trim().min(1, 'Destination is required').max(200),
    origin_lat: z.number().finite().min(-90).max(90),
    origin_lng: z.number().finite().min(-180).max(180),
    destination_lat: z.number().finite().min(-90).max(90),
    destination_lng: z.number().finite().min(-180).max(180),
    route_polyline: z.string().max(500000).optional(),
    distance: z.string().max(50).optional(),
    estimated_duration: z.string().max(50).optional()
  })
});

const singleLocationPingSchema = z.object({
  latitude: z.number().finite().min(-90).max(90).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  accuracy: z.number().finite().min(0).max(10000).optional(),
  speed: z.number().finite().min(0).max(300).optional(),
  heading: z.number().finite().min(0).max(360).optional(),
  timestamp: z.union([z.number().finite(), z.string()]).refine(val => {
    const ts = typeof val === 'number' ? val : new Date(val).getTime();
    return Number.isFinite(ts) && ts > 0 && ts <= Date.now() + 60_000;
  }, { message: 'Valid non-future timestamp required' })
}).refine(
  data => (data.latitude !== undefined && data.latitude !== null) || (data.lat !== undefined && data.lat !== null),
  { message: 'Valid latitude is required (-90 to 90)' }
).refine(
  data => (data.longitude !== undefined && data.longitude !== null) || (data.lng !== undefined && data.lng !== null),
  { message: 'Valid longitude is required (-180 to 180)' }
);

export const syncLocationsSchema = z.object({
  params: z.object({
    tripId: z.string().min(1, 'Trip ID is required')
  }),
  body: z.union([
    z.array(singleLocationPingSchema).min(1, 'Batch must contain at least 1 location').max(200, 'Maximum batch size is 200 locations'),
    z.object({
      locations: z.array(singleLocationPingSchema).min(1, 'Batch must contain at least 1 location').max(200, 'Maximum batch size is 200 locations')
    })
  ])
});

/**
 * Safely extracts the numeric distance in km from a distance string (e.g. "535 km", "120.5 km").
 * Never throws; returns 0 for anything unparseable or missing.
 */
export function parseDistanceKm(distanceStr) {
  if (typeof distanceStr === 'number') {
    return isNaN(distanceStr) ? 0 : Math.max(0, distanceStr);
  }
  if (!distanceStr || typeof distanceStr !== 'string') {
    return 0;
  }
  const match = distanceStr.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const val = parseFloat(match[1]);
  return isNaN(val) ? 0 : Math.max(0, val);
}

function authorizeTripAccess(tripId, userId) {
  const trip = db.tables.get('trips').find(t => t.id === tripId);
  if (!trip) {
    return { errorStatus: 404, errorMessage: 'Trip not found.' };
  }
  const isSolo = trip.trip_type === 'solo' || trip.tripType === 'solo' || !trip.group_id;
  if (isSolo) {
    const isOwner = trip.created_by === userId || trip.owner_id === userId;
    const isTripMember = db.tables.get('trip_members').some(tm => tm.trip_id === tripId && tm.user_id === userId);
    if (!isOwner && !isTripMember) {
      return { errorStatus: 403, errorMessage: 'You do not have access to this solo trip.' };
    }
    return { trip, membership: { role: 'OWNER', user_id: userId } };
  }
  const membership = db.tables.get('group_members').find(
    m => m.group_id === trip.group_id && m.user_id === userId
  );
  if (!membership) {
    return { errorStatus: 403, errorMessage: 'You do not have access to this trip.' };
  }
  return { trip, membership };
}

export const tripController = {
  async createTrip(req, res) {
    try {
      const {
        tripType,
        trip_type,
        group_id = null,
        name,
        origin,
        destination,
        origin_lat,
        origin_lng,
        destination_lat,
        destination_lng,
        route_polyline = '',
        distance = '',
        estimated_duration = ''
      } = req.body;

      const resolvedTripType = (tripType || trip_type || 'group') === 'solo' ? 'solo' : 'group';

      if (resolvedTripType === 'group') {
        if (!group_id) {
          return res.status(400).json({ error: 'Group ID is required for group trips.' });
        }
        const membership = db.tables.get('group_members').find(
          m => m.group_id === group_id && m.user_id === req.user.id
        );
        if (!membership) {
          return res.status(403).json({ error: 'You must be a group member to create a trip.' });
        }
      }

      // If route polyline or metrics missing, calculate once via mapService (short 4s timeout)
      let routeData = { polyline: route_polyline, distance, duration: estimated_duration };
      if (!route_polyline) {
        const calculated = await mapService.calculateRoute(
          { lat: origin_lat, lng: origin_lng },
          { lat: destination_lat, lng: destination_lng }
        );
        if (!calculated && (!distance || !estimated_duration)) {
          return res.status(503).json({ error: 'Route data unavailable. Configure a maps provider or provide a verified route.' });
        }
        if (calculated) {
          routeData.polyline = calculated.polyline || '';
          routeData.distance = distance || calculated.distance || '';
          routeData.duration = estimated_duration || calculated.duration || '';
        }
      }

      const trip = db.tables.insert('trips', {
        group_id: resolvedTripType === 'solo' ? null : group_id,
        trip_type: resolvedTripType,
        tripType: resolvedTripType,
        created_by: req.user.id,
        owner_id: req.user.id,
        name: name.trim(),
        origin,
        destination,
        origin_lat,
        origin_lng,
        destination_lat,
        destination_lng,
        route_polyline: routeData.polyline,
        distance: routeData.distance,
        estimated_duration: routeData.duration,
        status: 'PLANNED',
        started_at: null,
        ended_at: null
      });

      // Add creator to trip_members with location sharing default
      db.tables.insert('trip_members', {
        trip_id: trip.id,
        user_id: req.user.id,
        location_sharing: true,
        sharing_started_at: new Date().toISOString(),
        sharing_ended_at: null
      });

      return res.status(201).json({
        message: 'Trip created successfully',
        trip
      });
    } catch (err) {
      console.error('[Trip] Create error:', err);
      return res.status(500).json({ error: 'Failed to create trip.' });
    }
  },

  async getTripDetails(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) {
        return res.status(auth.errorStatus).json({ error: auth.errorMessage });
      }
      const { trip, membership } = auth;
      const isSolo = trip.trip_type === 'solo' || trip.tripType === 'solo' || !trip.group_id;

      // Ensure visiting group member is registered in trip_members
      const existingTm = db.tables.get('trip_members').find(
        tm => tm.trip_id === tripId && tm.user_id === req.user.id
      );
      if (!existingTm) {
        db.tables.insert('trip_members', {
          trip_id: tripId,
          user_id: req.user.id,
          location_sharing: true,
          sharing_started_at: new Date().toISOString(),
          sharing_ended_at: null
        });
      }

      const group = isSolo ? null : db.tables.get('groups').find(g => g.id === trip.group_id);
      const allUsers = db.tables.get('users');
      const tripMembers = db.tables.get('trip_members').filter(tm => tm.trip_id === tripId);

      const members = isSolo
        ? [{
            id: req.user.id,
            name: req.user.name,
            email: req.user.email,
            profile_image: req.user.profile_image,
            role: 'OWNER',
            location_sharing: existingTm ? existingTm.location_sharing : true,
            assigned_route_polyline: existingTm ? existingTm.assigned_route_polyline : null,
            joined_at: trip.created_at
          }]
        : db.tables.get('group_members')
            .filter(m => m.group_id === trip.group_id)
            .map(gm => {
              const user = allUsers.find(u => u.id === gm.user_id);
              const tm = tripMembers.find(t => t.user_id === gm.user_id);
              return {
                id: gm.user_id,
                name: user ? user.name : 'Unknown',
                email: user ? user.email : '',
                profile_image: user ? user.profile_image : '',
                role: gm.role,
                location_sharing: tm ? tm.location_sharing : false,
                assigned_route_polyline: tm ? tm.assigned_route_polyline : null,
                joined_at: gm.joined_at
              };
            });

      // Get real-time locations from Redis
      const liveLocations = await redisStore.hgetall(`trip:${tripId}:locations`);
      
      // Get stops
      const stops = db.tables.get('stops').filter(s => s.trip_id === tripId);

      // Get timeline events
      const events = db.tables.get('trip_events')
        .filter(e => e.trip_id === tripId)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      const chatMessages = db.tables.get('chat_messages')
        .filter(message => message.trip_id === tripId)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
        .map(message => ({
          id: message.id,
          userId: message.user_id,
          userName: message.user_name,
          text: message.text,
          createdAt: message.created_at
        }));

      return res.json({
        trip,
        group,
        isOwner: membership.role === 'OWNER',
        members,
        liveLocations,
        stops,
        events,
        chatMessages
      });
    } catch (err) {
      console.error('[Trip] Get details error:', err);
      return res.status(500).json({ error: 'Failed to fetch trip details.' });
    }
  },

  async startTrip(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) {
        return res.status(auth.errorStatus).json({ error: auth.errorMessage });
      }
      const { trip, membership } = auth;

      if (membership.role !== 'OWNER') {
        return res.status(403).json({ error: 'Only the group owner can start the trip.' });
      }

      if (trip.status === 'ACTIVE') {
        const existingStartEvent = db.tables.get('trip_events').find(
          e => e.trip_id === tripId && e.event_type === 'TRIP_STARTED'
        );
        return res.json({
          message: 'Trip is already active',
          trip,
          event: existingStartEvent || null
        });
      }

      if (trip.status === 'COMPLETED') {
        return res.status(409).json({ error: 'Completed trips cannot be restarted.' });
      }

      const startedAt = new Date().toISOString();
      const startPatch = {
        status: 'ACTIVE',
        started_at: startedAt
      };

      // Cache road route polyline once on start if missing (non-blocking if provider unreachable)
      if (!trip.route_polyline && trip.origin_lat && trip.origin_lng && trip.destination_lat && trip.destination_lng) {
        const calculated = await mapService.calculateRoute(
          { lat: trip.origin_lat, lng: trip.origin_lng },
          { lat: trip.destination_lat, lng: trip.destination_lng }
        ).catch(() => null);
        if (calculated) {
          if (calculated.polyline) startPatch.route_polyline = calculated.polyline;
          if (!trip.distance && calculated.distance) startPatch.distance = calculated.distance;
          if (!trip.estimated_duration && calculated.duration) startPatch.estimated_duration = calculated.duration;
        }
      }

      const updatedTrip = db.tables.update('trips', t => t.id === tripId, startPatch);

      // Create TRIP_STARTED event
      const startEvent = {
        id: uuidv4(),
        trip_id: tripId,
        user_id: req.user.id,
        user_name: req.user.name,
        user_image: req.user.profile_image,
        event_type: 'TRIP_STARTED',
        latitude: trip.origin_lat,
        longitude: trip.origin_lng,
        metadata: {
          tripName: trip.name,
          origin: trip.origin,
          destination: trip.destination,
          startedAt
        },
        created_at: startedAt
      };
      db.tables.insert('trip_events', startEvent);

      const io = req.app?.get?.('io');
      if (io) {
        const roomName = `trip:${tripId}`;
        io.to(roomName).emit('trip:status_changed', {
          tripId,
          status: updatedTrip.status,
          trip: updatedTrip,
          event: startEvent
        });
        io.to(roomName).emit('trip:event', startEvent);
      }

      return res.json({
        message: 'Trip started successfully',
        trip: updatedTrip,
        event: startEvent
      });
    } catch (err) {
      console.error('[Trip] Start trip error:', err);
      return res.status(500).json({ error: 'Failed to start trip.' });
    }
  },

  async endTrip(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) {
        return res.status(auth.errorStatus).json({ error: auth.errorMessage });
      }
      const { trip, membership } = auth;

      if (membership.role !== 'OWNER') {
        return res.status(403).json({ error: 'Only the group owner can complete the trip.' });
      }

      if (trip.status === 'COMPLETED') {
        const existingEndEvent = db.tables.get('trip_events').find(
          e => e.trip_id === tripId && e.event_type === 'TRIP_COMPLETED'
        );
        return res.json({
          message: 'Trip is already completed',
          trip,
          event: existingEndEvent || null
        });
      }

      const endedAt = new Date().toISOString();
      const updatedTrip = db.tables.update('trips', t => t.id === tripId, {
        status: 'COMPLETED',
        ended_at: endedAt
      });

      // Turn off location sharing for all trip members
      const allTripMembers = db.tables.get('trip_members').filter(tm => tm.trip_id === tripId);
      for (const tm of allTripMembers) {
        db.tables.update('trip_members', m => m.id === tm.id, {
          location_sharing: false,
          sharing_ended_at: endedAt
        });
      }

      // Create TRIP_COMPLETED event
      const endEvent = {
        id: uuidv4(),
        trip_id: tripId,
        user_id: req.user.id,
        user_name: req.user.name,
        user_image: req.user.profile_image,
        event_type: 'TRIP_COMPLETED',
        latitude: trip.destination_lat,
        longitude: trip.destination_lng,
        metadata: {
          tripName: trip.name,
          endedAt
        },
        created_at: endedAt
      };
      db.tables.insert('trip_events', endEvent);
      db.tables.delete('chat_messages', message => message.trip_id === tripId);
      eventEngine.clearTripBuffers(tripId);
      clearTripPresence(tripId);
      await redisStore.clearTrip(tripId);

      const io = req.app?.get?.('io');
      if (io) {
        const roomName = `trip:${tripId}`;
        io.to(roomName).emit('trip:status_changed', {
          tripId,
          status: updatedTrip.status,
          trip: updatedTrip,
          event: endEvent
        });
        io.to(roomName).emit('trip:event', endEvent);
      }

      return res.json({
        message: 'Trip completed successfully',
        trip: updatedTrip,
        event: endEvent
      });
    } catch (err) {
      console.error('[Trip] End trip error:', err);
      return res.status(500).json({ error: 'Failed to complete trip.' });
    }
  },

  async updateMemberRoute(req, res) {
    try {
      const { tripId, userId } = req.params;
      const { route_polyline } = req.body;

      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) {
        return res.status(auth.errorStatus).json({ error: auth.errorMessage });
      }
      const { membership } = auth;
      if (membership.role !== 'OWNER' && req.user.id !== userId) {
        return res.status(403).json({ error: 'Permission denied.' });
      }

      if (typeof route_polyline !== 'string' || route_polyline.length > 500000) {
        return res.status(400).json({ error: 'Invalid route polyline.' });
      }
      if (route_polyline.trim()) {
        try {
          const parsed = JSON.parse(route_polyline);
          if (!Array.isArray(parsed)) {
            return res.status(400).json({ error: 'Route polyline must be a coordinate array.' });
          }
        } catch {
          return res.status(400).json({ error: 'Malformed route polyline JSON.' });
        }
      }

      const tripMember = db.tables.get('trip_members').find(tm => tm.trip_id === tripId && tm.user_id === userId);
      if (!tripMember) {
        return res.status(404).json({ error: 'User is not a part of this trip.' });
      }

      const updated = db.tables.update('trip_members', tm => tm.id === tripMember.id, {
        assigned_route_polyline: route_polyline
      });

      return res.json({ message: 'Member route updated successfully', member: updated });
    } catch (err) {
      console.error('[Trip] Update member route error:', err);
      return res.status(500).json({ error: 'Failed to update member route.' });
    }
  },

  async getTripTimeline(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) return res.status(auth.errorStatus).json({ error: auth.errorMessage });

      const events = db.tables.get('trip_events')
        .filter(e => e.trip_id === tripId)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      return res.json({ events });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to fetch timeline.' });
    }
  },

  async getTripStops(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) return res.status(auth.errorStatus).json({ error: auth.errorMessage });

      const stops = db.tables.get('stops')
        .filter(s => s.trip_id === tripId)
        .sort((a, b) => new Date(b.started_at) - new Date(a.started_at));

      return res.json({ stops });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to fetch stops.' });
    }
  },

  async getTripLocations(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) return res.status(auth.errorStatus).json({ error: auth.errorMessage });

      const liveLocations = await redisStore.hgetall(`trip:${tripId}:locations`);
      return res.json({ locations: liveLocations });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to fetch locations.' });
    }
  },

  async getTripLocationHistory(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) return res.status(auth.errorStatus).json({ error: auth.errorMessage });

      const history = db.tables.get('locations')
        .filter(l => l.trip_id === tripId)
        .slice(-200); // Last 200 telemetry points

      return res.json({ history });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to fetch location history.' });
    }
  },

  async getUserActiveTrips(req, res) {
    try {
      const userGroupMemberships = db.tables.get('group_members').filter(m => m.user_id === req.user.id);
      const groupIds = userGroupMemberships.map(m => m.group_id);

      const allTrips = db.tables.get('trips').filter(t =>
        groupIds.includes(t.group_id) ||
        ((t.trip_type === 'solo' || t.tripType === 'solo' || !t.group_id) && (t.created_by === req.user.id || t.owner_id === req.user.id))
      );
      const allGroups = db.tables.get('groups');

      const enriched = allTrips.map(trip => {
        const isSolo = trip.trip_type === 'solo' || trip.tripType === 'solo' || !trip.group_id;
        const group = isSolo ? null : allGroups.find(g => g.id === trip.group_id);
        return {
          ...trip,
          tripType: isSolo ? 'solo' : 'group',
          group_name: isSolo ? 'Solo Trip' : (group ? group.name : 'Group')
        };
      });

      return res.json({
        activeTrips: enriched.filter(t => t.status === 'ACTIVE'),
        recentTrips: enriched.filter(t => t.status !== 'ACTIVE').slice(-10)
      });
    } catch (err) {
      return res.status(500).json({ error: 'Failed to fetch user trips.' });
    }
  },

  async getRecommendedTrips(req, res) {
    try {
      const userGroupIds = new Set(
        db.tables.get('group_members')
          .filter(m => m.user_id === req.user.id)
          .map(m => m.group_id)
      );
      const cutoff = Date.now() - (30 * 24 * 60 * 60 * 1000);
      const routeMap = new Map();

      db.tables.get('trips')
        .filter(trip => {
          const isOwnSolo = (trip.trip_type === 'solo' || trip.tripType === 'solo' || !trip.group_id) && (trip.created_by === req.user.id || trip.owner_id === req.user.id);
          if (!userGroupIds.has(trip.group_id) && !isOwnSolo) return false;
          const createdAt = new Date(trip.created_at || trip.started_at || 0).getTime();
          return Number.isFinite(createdAt) && createdAt >= cutoff;
        })
        .sort((a, b) => new Date(b.created_at || b.started_at) - new Date(a.created_at || a.started_at))
        .forEach(trip => {
          const routeKey = `${trip.origin}|${trip.destination}`.toLowerCase();
          if (!routeMap.has(routeKey)) {
            routeMap.set(routeKey, {
              id: trip.id,
              name: trip.name,
              origin: trip.origin,
              destination: trip.destination,
              origin_lat: trip.origin_lat,
              origin_lng: trip.origin_lng,
              destination_lat: trip.destination_lat,
              destination_lng: trip.destination_lng,
              distance: trip.distance,
              estimated_duration: trip.estimated_duration,
              created_at: trip.created_at
            });
          }
        });

      return res.json({ recommendations: Array.from(routeMap.values()).slice(0, 6) });
    } catch (err) {
      console.error('[Trip] Recommendations error:', err);
      return res.status(500).json({ error: 'Failed to fetch trip recommendations.' });
    }
  },

  async getTripPOIs(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) {
        return res.status(auth.errorStatus).json({ error: auth.errorMessage });
      }
      const { trip } = auth;

      const pois = await mapService.searchRouteCorridorPOIs(
        trip.origin_lat,
        trip.origin_lng,
        trip.destination_lat,
        trip.destination_lng,
        trip.route_polyline
      );
      return res.json({ pois });
    } catch (err) {
      console.error('[Trip] Get POIs error:', err);
      return res.status(500).json({ error: 'Failed to fetch trip POIs.' });
    }
  },

  async syncLocations(req, res) {
    try {
      const { tripId } = req.params;
      const auth = authorizeTripAccess(tripId, req.user.id);
      if (auth.errorStatus) {
        return res.status(auth.errorStatus).json({ error: auth.errorMessage });
      }
      const { trip } = auth;

      const tripMember = db.tables.get('trip_members').find(
        member => member.trip_id === tripId && member.user_id === req.user.id
      );
      if (!tripMember || tripMember.location_sharing === false) {
        return res.status(403).json({ error: 'Location sharing is disabled for this trip.' });
      }

      if (trip.status !== 'ACTIVE') {
        return res.status(409).json({ error: 'Location updates are only accepted for active trips.' });
      }

      const rawLocations = Array.isArray(req.body) ? req.body : req.body?.locations;
      if (!rawLocations || !Array.isArray(rawLocations) || rawLocations.length === 0) {
        return res.status(400).json({ error: 'Batch must contain at least 1 location.' });
      }

      if (rawLocations.length > 200) {
        return res.status(400).json({ error: 'Batch size exceeds maximum limit of 200 locations.' });
      }

      // Normalize and validate each location ping
      const normalizedPings = [];
      for (let i = 0; i < rawLocations.length; i++) {
        const ping = rawLocations[i];
        if (!ping || typeof ping !== 'object') {
          return res.status(400).json({ error: `Location ping at index ${i} is invalid.` });
        }

        const lat = ping.latitude !== undefined ? Number(ping.latitude) : Number(ping.lat);
        const lng = ping.longitude !== undefined ? Number(ping.longitude) : Number(ping.lng);
        const rawTs = ping.timestamp;

        if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
          return res.status(400).json({ error: `Invalid latitude at index ${i}: must be between -90 and 90.` });
        }
        if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
          return res.status(400).json({ error: `Invalid longitude at index ${i}: must be between -180 and 180.` });
        }

        const ts = typeof rawTs === 'number' ? rawTs : new Date(rawTs).getTime();
        if (!Number.isFinite(ts) || ts <= 0 || ts > Date.now() + 60_000) {
          return res.status(400).json({ error: `Invalid timestamp at index ${i}.` });
        }

        const accuracy = ping.accuracy !== undefined ? Number(ping.accuracy) : 10;
        const speed = ping.speed !== undefined ? Number(ping.speed) : 0;
        const heading = ping.heading !== undefined ? Number(ping.heading) : 0;

        if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000) {
          return res.status(400).json({ error: `Invalid accuracy at index ${i}.` });
        }
        if (!Number.isFinite(speed) || speed < 0 || speed > 300) {
          return res.status(400).json({ error: `Invalid speed at index ${i}: must be between 0 and 300 km/h.` });
        }
        if (!Number.isFinite(heading) || heading < 0 || heading > 360) {
          return res.status(400).json({ error: `Invalid heading at index ${i}.` });
        }

        normalizedPings.push({
          latitude: lat,
          longitude: lng,
          accuracy,
          speed,
          heading,
          timestamp: ts
        });
      }

      // Sort chronologically and deduplicate identical timestamps
      normalizedPings.sort((a, b) => a.timestamp - b.timestamp);
      const dedupedPings = [];
      const seenTimestamps = new Set();
      for (const ping of normalizedPings) {
        if (!seenTimestamps.has(ping.timestamp)) {
          seenTimestamps.add(ping.timestamp);
          dedupedPings.push(ping);
        }
      }

      // Skip pings older than the user's current latest live location so stale offline batches never overwrite newer live GPS
      const existingLive = await redisStore.hget(`trip:${tripId}:locations`, req.user.id);
      const existingTs = Number(existingLive?.timestamp || 0);
      const freshPings = existingTs > 0
        ? dedupedPings.filter(p => p.timestamp > existingTs)
        : dedupedPings;

      // Replay each fresh ping sequentially through the exact same eventEngine pipeline
      let finalResult = null;
      const allGeneratedEvents = [];

      for (const ping of freshPings) {
        const result = await eventEngine.processLocationUpdate({
          tripId,
          userId: req.user.id,
          latitude: ping.latitude,
          longitude: ping.longitude,
          accuracy: ping.accuracy,
          speed: ping.speed,
          heading: ping.heading,
          timestamp: ping.timestamp
        });
        finalResult = result;
        if (result.events && result.events.length > 0) {
          allGeneratedEvents.push(...result.events);
        }
      }

      // Broadcast resulting state to the trip room via socket
      const io = req.app.get('io');
      if (io && finalResult) {
        broadcastTripTelemetry(io, tripId, finalResult, allGeneratedEvents);
      }

      return res.json({
        success: true,
        syncedCount: freshPings.length,
        latestLocation: finalResult?.updatedLocation || existingLive || null,
        groupCenter: finalResult?.groupCenter,
        groupEta: finalResult?.groupEta,
        events: allGeneratedEvents
      });
    } catch (err) {
      console.error('[TripController] syncLocations error:', err);
      return res.status(500).json({ error: 'Failed to sync offline locations.' });
    }
  },

  async getTripHistory(req, res) {
    try {
      const allTripMembers = db.tables.get('trip_members');
      const allTrips = db.tables.get('trips');
      const allGroups = db.tables.get('groups');
      const allStops = db.tables.get('stops');
      const allEvents = db.tables.get('trip_events');

      // Scope to completed trips the user actually took part in (via trip_members)
      const userTripMemberEntries = allTripMembers.filter(tm => tm.user_id === req.user.id);
      const joinedTripIds = new Set(userTripMemberEntries.map(tm => tm.trip_id));

      const completedTrips = allTrips
        .filter(t => joinedTripIds.has(t.id) && t.status === 'COMPLETED')
        .map(t => {
          const group = allGroups.find(g => g.id === t.group_id);
          const tripStops = allStops.filter(s => s.trip_id === t.id && (s.duration_seconds || 0) > 0);
          const totalStopSeconds = tripStops.reduce((sum, s) => sum + (s.duration_seconds || 0), 0);
          const longestStopRaw = tripStops.reduce((best, s) => (!best || (s.duration_seconds || 0) > (best.duration_seconds || 0) ? s : best), null);
          const arrivalOrder = allEvents
            .filter(e => e.trip_id === t.id && e.event_type === 'MEMBER_ARRIVED')
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
            .map((e, idx) => ({
              order: idx + 1,
              userId: e.user_id,
              userName: e.user_name || 'Traveler',
              arrivedAt: e.metadata?.arrivedAt || e.created_at
            }));

          const isSolo = t.trip_type === 'solo' || t.tripType === 'solo' || !t.group_id;
          return {
            ...t,
            group_name: isSolo ? 'Solo Trip' : (group?.name || 'Group'),
            distanceKm: parseDistanceKm(t.distance),
            summary: {
              totalStopSeconds,
              stopCount: tripStops.length,
              longestStop: longestStopRaw ? {
                locationName: longestStopRaw.location_name || 'Rest Stop',
                durationSeconds: longestStopRaw.duration_seconds || 0
              } : null,
              arrivalOrder
            }
          };
        })
        .sort((a, b) => {
          const timeA = new Date(a.ended_at || a.created_at || 0).getTime();
          const timeB = new Date(b.ended_at || b.created_at || 0).getTime();
          return timeB - timeA;
        });

      return res.json({ trips: completedTrips });
    } catch (err) {
      console.error('[Trip] Get history error:', err);
      return res.status(500).json({ error: 'Failed to fetch trip history.' });
    }
  },

  async getTripStats(req, res) {
    try {
      const allTripMembers = db.tables.get('trip_members');
      const allTrips = db.tables.get('trips');
      const allUsers = db.tables.get('users');

      // Scope to completed trips the user actually took part in (via trip_members)
      const userTripMemberEntries = allTripMembers.filter(tm => tm.user_id === req.user.id);
      const joinedTripIds = new Set(userTripMemberEntries.map(tm => tm.trip_id));

      const completedTrips = allTrips.filter(t => joinedTripIds.has(t.id) && t.status === 'COMPLETED');

      // Handle zero-trips case cleanly
      if (completedTrips.length === 0) {
        return res.json({
          tripsCompleted: 0,
          totalDistanceKm: 0,
          longestTrip: null,
          topCompanion: null
        });
      }

      const tripsCompleted = completedTrips.length;
      let totalDistance = 0;
      let longestTrip = null;
      let maxDist = -1;

      for (const trip of completedTrips) {
        const dist = parseDistanceKm(trip.distance);
        totalDistance += dist;
        if (dist > maxDist) {
          maxDist = dist;
          longestTrip = {
            id: trip.id,
            name: trip.name,
            distanceKm: Math.round(dist * 10) / 10,
            origin: trip.origin,
            destination: trip.destination
          };
        }
      }

      // Compute top companion across all completed trips this user participated in
      const completedTripIdSet = new Set(completedTrips.map(t => t.id));
      const companionCounts = new Map();

      for (const tm of allTripMembers) {
        if (completedTripIdSet.has(tm.trip_id) && tm.user_id !== req.user.id) {
          companionCounts.set(tm.user_id, (companionCounts.get(tm.user_id) || 0) + 1);
        }
      }

      let topCompanion = null;
      if (companionCounts.size > 0) {
        let maxTripsTogether = 0;
        let bestCompanionId = null;

        for (const [companionId, count] of companionCounts.entries()) {
          if (count > maxTripsTogether) {
            maxTripsTogether = count;
            bestCompanionId = companionId;
          }
        }

        if (bestCompanionId) {
          const companionUser = allUsers.find(u => u.id === bestCompanionId);
          topCompanion = {
            userId: bestCompanionId,
            name: companionUser ? companionUser.name : 'Companion',
            profile_image: companionUser?.profile_image || `https://api.dicebear.com/7.x/avataaars/svg?seed=${companionUser?.name || bestCompanionId}`,
            tripsTogether: maxTripsTogether
          };
        }
      }

      return res.json({
        tripsCompleted,
        totalDistanceKm: Math.round(totalDistance * 10) / 10,
        longestTrip,
        topCompanion
      });
    } catch (err) {
      console.error('[Trip] Get stats error:', err);
      return res.status(500).json({ error: 'Failed to fetch trip statistics.' });
    }
  }
};

export default tripController;

