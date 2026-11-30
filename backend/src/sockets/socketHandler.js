import jwt from 'jsonwebtoken';
import db from '../models/db.js';
import redisStore from '../services/redisStore.js';
import eventEngine from '../services/eventEngine.js';
import mapService from '../services/mapService.js';
import { calculateCentroid } from '../utils/geo.js';
import { v4 as uuidv4 } from 'uuid';

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET must be configured before starting GroupRoute.');
}
const isDemoModeEnabled = () => process.env.DEMO_MODE === 'true';

// In-memory presence map: tripId -> Map<userId, Set<socketId>>
const tripOnlineUsers = new Map();

function getTripOnlineUserIds(tripId) {
  const usersMap = tripOnlineUsers.get(tripId);
  return usersMap ? Array.from(usersMap.keys()) : [];
}

function addTripPresence(tripId, userId, socketId) {
  if (!tripOnlineUsers.has(tripId)) {
    tripOnlineUsers.set(tripId, new Map());
  }
  const usersMap = tripOnlineUsers.get(tripId);
  const becameOnline = !usersMap.has(userId) || usersMap.get(userId).size === 0;
  if (!usersMap.has(userId)) {
    usersMap.set(userId, new Set());
  }
  usersMap.get(userId).add(socketId);
  return { onlineUserIds: Array.from(usersMap.keys()), becameOnline };
}

function removeTripPresence(tripId, userId, socketId) {
  const usersMap = tripOnlineUsers.get(tripId);
  if (!usersMap) return { onlineUserIds: [], becameOffline: false };

  const sockets = usersMap.get(userId);
  if (sockets) {
    sockets.delete(socketId);
    if (sockets.size === 0) {
      usersMap.delete(userId);
    }
  }
  if (usersMap.size === 0) {
    tripOnlineUsers.delete(tripId);
  }

  const remainingForUser = usersMap.get(userId);
  const becameOffline = !remainingForUser || remainingForUser.size === 0;
  return { onlineUserIds: getTripOnlineUserIds(tripId), becameOffline };
}

function isTripMemberAuthorized(trip, userId) {
  if (!trip || !userId) return false;
  const isSolo = trip.trip_type === 'solo' || trip.tripType === 'solo' || !trip.group_id;
  if (isSolo) {
    return trip.created_by === userId || trip.owner_id === userId;
  }
  return db.tables.get('group_members').some(
    member => member.group_id === trip.group_id && member.user_id === userId
  );
}

function getAuthorizedTrip(socket, tripId) {
  if (!tripId || socket.currentTripId !== tripId) return null;

  const trip = db.tables.get('trips').find(t => t.id === tripId);
  if (!trip || trip.status !== 'ACTIVE') return null;

  return isTripMemberAuthorized(trip, socket.user.id) ? trip : null;
}

export function setupSockets(io) {
  // Authentication Middleware for Socket.IO
  io.use((socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.query.token;

    if (!token) {
      return next(new Error('Authentication error: Token required'));
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = db.tables.get('users').find(u => u.id === decoded.userId);
      if (!user) {
        return next(new Error('Authentication error: User not found'));
      }

      socket.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        profile_image: user.profile_image
      };
      next();
    } catch (err) {
      return next(new Error('Authentication error: Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    console.log(`[Socket] User connected: ${user.name} (${user.id})`);

    const handleJoinTrip = async ({ tripId } = {}) => {
      if (!tripId) return;

      const trip = db.tables.get('trips').find(t => t.id === tripId);
      if (!trip) {
        socket.emit('error', { message: 'Trip not found' });
        return;
      }

      // Check solo owner or group membership
      if (!isTripMemberAuthorized(trip, user.id)) {
        socket.emit('error', { message: 'Unauthorized: Not a trip member' });
        return;
      }

      if (socket.currentTripId && socket.currentTripId !== tripId) {
        handleLeaveTrip({ tripId: socket.currentTripId });
      }

      const roomName = `trip:${tripId}`;
      socket.join(roomName);
      socket.currentTripId = tripId;

      const { onlineUserIds } = addTripPresence(tripId, user.id, socket.id);

      console.log(`[Socket] ${user.name} joined room ${roomName}`);

      // Send initial locations snapshot from Redis along with initial groupEta, groupCenter & onlineUserIds
      const currentLocations = await redisStore.hgetall(`trip:${tripId}:locations`);
      const activeLocs = Object.values(currentLocations || {}).filter(
        loc => loc && loc.locationSharing !== false && loc.latitude && loc.longitude
      );
      const groupCenter = activeLocs.length > 0
        ? calculateCentroid(activeLocs.map(l => ({ latitude: l.latitude, longitude: l.longitude })))
        : null;
      const groupEta = mapService.calculateGroupEta(activeLocs, trip.destination_lat, trip.destination_lng, {
        routePolyline: trip.route_polyline
      });

      socket.emit('locations:snapshot', {
        locations: currentLocations,
        groupCenter,
        groupEta,
        onlineUserIds
      });
      socket.emit('trip:state', {
        groupCenter,
        groupEta,
        onlineUserIds
      });

      const chatMessages = db.tables.get('chat_messages')
        .filter(message => message.trip_id === tripId)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
        .slice(-100)
        .map(message => ({
          id: message.id,
          userId: message.user_id,
          userName: message.user_name,
          text: message.text,
          createdAt: message.created_at
        }));
      socket.emit('chat:history', { messages: chatMessages });

      // Broadcast updated room presence to all members in the room
      io.to(roomName).emit('trip:presence', {
        tripId,
        onlineUserIds,
        userId: user.id,
        isOnline: true
      });

      // Notify others in the room
      socket.to(roomName).emit('member:joined', {
        user: {
          id: user.id,
          name: user.name,
          profile_image: user.profile_image
        },
        timestamp: new Date().toISOString()
      });
    };

    const handleLeaveTrip = ({ tripId } = {}) => {
      if (!tripId) return;
      const roomName = `trip:${tripId}`;
      socket.leave(roomName);
      if (socket.currentTripId === tripId) {
        socket.currentTripId = null;
      }

      const { onlineUserIds, becameOffline } = removeTripPresence(tripId, user.id, socket.id);
      io.to(roomName).emit('trip:presence', {
        tripId,
        onlineUserIds,
        userId: user.id,
        isOnline: !becameOffline
      });

      socket.to(roomName).emit('member:left', {
        userId: user.id,
        name: user.name,
        timestamp: new Date().toISOString()
      });
    };

    // Handle Join Trip Room (support both join_trip and trip:join)
    socket.on('join_trip', handleJoinTrip);
    socket.on('trip:join', handleJoinTrip);

    // Handle Leave Trip Room (support both leave_trip and trip:leave)
    socket.on('leave_trip', handleLeaveTrip);
    socket.on('trip:leave', handleLeaveTrip);

    socket.on('chat:send', ({ tripId, text, clientTempId }) => {
      const cleanText = typeof text === 'string' ? text.trim() : '';
      if (!tripId || !getAuthorizedTrip(socket, tripId) || !cleanText) return;

      const message = {
        id: `${socket.id}-${Date.now()}`,
        trip_id: tripId,
        user_id: user.id,
        user_name: user.name,
        text: cleanText.slice(0, 500),
        created_at: new Date().toISOString()
      };
      db.tables.insert('chat_messages', message);

      io.to(`trip:${tripId}`).emit('chat:message', {
        id: message.id,
        clientTempId: typeof clientTempId === 'string' ? clientTempId : undefined,
        userId: user.id,
        userName: user.name,
        text: message.text,
        createdAt: message.created_at
      });
    });

    // Handle SOS / Need Help Alert
    socket.on('trip:sos', async ({ tripId, latitude, longitude, message } = {}) => {
      try {
        if (!getAuthorizedTrip(socket, tripId)) {
          socket.emit('error', { message: 'Unauthorized SOS alert.' });
          return;
        }

        let lat = Number.isFinite(Number(latitude)) ? Number(latitude) : null;
        let lng = Number.isFinite(Number(longitude)) ? Number(longitude) : null;

        if (lat === null || lng === null) {
          const existing = await redisStore.hget(`trip:${tripId}:locations`, user.id);
          if (existing && Number.isFinite(Number(existing.latitude)) && Number.isFinite(Number(existing.longitude))) {
            lat = Number(existing.latitude);
            lng = Number(existing.longitude);
          }
        }

        const cleanMsg = typeof message === 'string' && message.trim()
          ? message.trim().slice(0, 200)
          : `${user.name} needs help!`;

        const sosEvent = {
          id: uuidv4(),
          trip_id: tripId,
          user_id: user.id,
          user_name: user.name,
          user_image: user.profile_image,
          event_type: 'SOS_ALERT',
          latitude: lat,
          longitude: lng,
          location_name: lat !== null && lng !== null ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : 'Location unavailable',
          metadata: {
            message: cleanMsg,
            locationCoords: lat !== null && lng !== null ? { lat, lng } : null
          },
          created_at: new Date().toISOString()
        };

        db.tables.insert('trip_events', sosEvent);
        io.to(`trip:${tripId}`).emit('trip:event', sosEvent);
      } catch (err) {
        console.error('[Socket] trip:sos error:', err.message);
      }
    });

    // Handle Live Location Update
    socket.on('location:update', async (payload) => {
      try {
        const { tripId, latitude, longitude, accuracy = 10, speed = 0, heading = 0, timestamp = Date.now(), isSimulated = false, simulatedUserId, simulatedUserName, simulatedUserImage } = payload;

        const numericLatitude = Number(latitude);
        const numericLongitude = Number(longitude);
        const numericAccuracy = Number(accuracy);
        const numericSpeed = Number(speed);
        const numericHeading = Number(heading);
        const numericTimestamp = Number(timestamp);

        if (!getAuthorizedTrip(socket, tripId)) {
          socket.emit('error', { message: 'Unauthorized location update.' });
          return;
        }

        if (
          !Number.isFinite(numericLatitude) || !Number.isFinite(numericLongitude) ||
          !Number.isFinite(numericAccuracy) || !Number.isFinite(numericSpeed) ||
          !Number.isFinite(numericHeading) || !Number.isFinite(numericTimestamp) ||
          numericLatitude < -90 || numericLatitude > 90 ||
          numericLongitude < -180 || numericLongitude > 180 ||
          numericAccuracy < 0 || numericSpeed < 0 || numericTimestamp <= 0
        ) {
          socket.emit('error', { message: 'Invalid location update.' });
          return;
        }

        if (!isSimulated && numericTimestamp > Date.now() + 60_000) {
          socket.emit('error', { message: 'Location timestamp cannot be in the future.' });
          return;
        }

        if (isSimulated && !isDemoModeEnabled()) {
          socket.emit('error', { message: 'Simulation is disabled.' });
          return;
        }

        const effectiveUserId = isSimulated && simulatedUserId ? simulatedUserId : user.id;

        const tripMember = db.tables.get('trip_members').find(
          member => member.trip_id === tripId && member.user_id === user.id
        );
        if (!tripMember || tripMember.location_sharing === false) {
          socket.emit('error', { message: 'Location sharing is disabled for this trip.' });
          return;
        }

        if (isSimulated && (typeof simulatedUserId !== 'string' || !simulatedUserId.startsWith('sim-'))) {
          socket.emit('error', { message: 'Invalid simulated user.' });
          return;
        }

        // If simulated user doesn't exist in users table, insert a temporary record so foreign keys resolve
        if (isSimulated && simulatedUserId) {
          const exists = db.tables.get('users').find(u => u.id === simulatedUserId);
          if (!exists) {
            db.tables.insert('users', {
              id: simulatedUserId,
              name: simulatedUserName || 'Simulated User',
              email: `sim_${simulatedUserId}@grouproute.internal`,
              password_hash: 'sim_hash',
              profile_image: simulatedUserImage || `https://api.dicebear.com/7.x/avataaars/svg?seed=${simulatedUserId}`
            });
          }
        }

        // Process telemetry through Location Intelligence Engine
        const result = await eventEngine.processLocationUpdate({
          tripId,
          userId: effectiveUserId,
          latitude: numericLatitude,
          longitude: numericLongitude,
          accuracy: numericAccuracy,
          speed: numericSpeed,
          heading: numericHeading,
          timestamp: numericTimestamp
        });

        // Broadcast via reusable telemetry broadcaster
        broadcastTripTelemetry(io, tripId, result, result.events);
      } catch (err) {
        console.error('[Socket] location:update error:', err.message);
      }
    });

    const handleSharingToggle = async (tripId, enabled) => {
      if (!getAuthorizedTrip(socket, tripId)) {
        socket.emit('error', { message: 'Unauthorized location sharing update.' });
        return;
      }
      db.tables.update('trip_members', tm => tm.trip_id === tripId && tm.user_id === user.id, {
        location_sharing: enabled,
        ...(enabled
          ? { sharing_started_at: new Date().toISOString() }
          : { sharing_ended_at: new Date().toISOString() })
      });

      // Update redis status
      let existing = await redisStore.hget(`trip:${tripId}:locations`, user.id);
      if (typeof existing === 'string') {
        try { existing = JSON.parse(existing); } catch (e) { existing = null; }
      }
      if (existing && typeof existing === 'object') {
        existing.locationSharing = enabled;
        existing.status = enabled ? 'MOVING' : 'LOCATION_OFF';
        await redisStore.hset(`trip:${tripId}:locations`, user.id, existing);
      }

      const roomName = `trip:${tripId}`;
      io.to(roomName).emit('member:status_changed', {
        userId: user.id,
        locationSharing: enabled,
        sharingEnabled: enabled,
        status: enabled ? 'MOVING' : 'LOCATION_OFF'
      });
    };

    // Handle Location Sharing Toggle ON / OFF & unified event
    socket.on('location:sharing:start', ({ tripId } = {}) => handleSharingToggle(tripId, true));
    socket.on('location:sharing:stop', ({ tripId } = {}) => handleSharingToggle(tripId, false));
    socket.on('location:sharing', ({ tripId, sharingEnabled } = {}) => handleSharingToggle(tripId, Boolean(sharingEnabled)));

    // Disconnect handler
    socket.on('disconnect', () => {
      console.log(`[Socket] User disconnected: ${user.name} (${user.id})`);
      if (socket.currentTripId) {
        const tripId = socket.currentTripId;
        const roomName = `trip:${tripId}`;
        const { onlineUserIds, becameOffline } = removeTripPresence(tripId, user.id, socket.id);

        io.to(roomName).emit('trip:presence', {
          tripId,
          onlineUserIds,
          userId: user.id,
          isOnline: !becameOffline
        });

        if (becameOffline) {
          socket.to(roomName).emit('member:status_changed', {
            userId: user.id,
            status: 'OFFLINE'
          });
        }
      }
    });
  });
}

/**
 * Reusable broadcast function for trip telemetry updates.
 * Dispatches location:update, trip:state, and generated travel events (stops, splits, rejoins, arrivals)
 * to the trip room.
 */
export function broadcastTripTelemetry(io, tripId, result, events = []) {
  if (!io || !tripId || !result) return;
  const roomName = `trip:${tripId}`;

  // Broadcast single location update
  if (result.updatedLocation && result.allLocations) {
    io.to(roomName).emit('location:update', {
      location: result.updatedLocation,
      allLocations: result.allLocations
    });
  }

  // Broadcast group state (center, ETA)
  if (result.groupCenter !== undefined) {
    io.to(roomName).emit('trip:state', {
      groupCenter: result.groupCenter,
      groupEta: result.groupEta
    });
  }

  // Broadcast any generated travel events (Stop Started/Ended, Split, Rejoin, Arrived)
  const evList = events && events.length > 0 ? events : (result.events || []);
  if (evList.length > 0) {
    for (const ev of evList) {
      io.to(roomName).emit('trip:event', ev);

      if (ev.event_type === 'STOP_STARTED') {
        io.to(roomName).emit('stop:started', ev);
      } else if (ev.event_type === 'STOP_ENDED') {
        io.to(roomName).emit('stop:ended', ev);
      } else if (ev.event_type === 'MEMBER_FELL_BEHIND' || ev.event_type === 'GROUP_SPLIT') {
        io.to(roomName).emit('member:behind', ev);
        io.to(roomName).emit('group:split', ev);
      } else if (ev.event_type === 'MEMBER_REJOINED') {
        io.to(roomName).emit('member:rejoined', ev);
      }
    }
  }
}

export default setupSockets;

