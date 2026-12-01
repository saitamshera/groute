import { useEffect, useRef } from 'react';
import { getSocket, connectSocket } from '../services/socket.js';
import { useTripStore } from '../store/tripStore.js';

export function useSocket(tripId) {
  const pendingUpdateRef = useRef({ location: null, allLocations: null, rafId: null });

  useEffect(() => {
    if (!tripId) return;

    const socket = getSocket();

    function onConnect() {
      useTripStore.getState().setConnectionStatus('connected');
      socket.emit('join_trip', { tripId });
    }

    function onDisconnect(reason) {
      const store = useTripStore.getState();
      if (reason === 'io server disconnect' || reason === 'io client disconnect') {
        store.setConnectionStatus('disconnected');
      } else {
        store.setConnectionStatus('reconnecting');
      }
    }

    function onReconnectAttempt() {
      useTripStore.getState().setConnectionStatus('reconnecting');
    }

    function onReconnectFailed() {
      useTripStore.getState().setConnectionStatus('disconnected');
    }

    function onLocationsSnapshot(data) {
      const store = useTripStore.getState();
      if (data && data.locations) {
        store.setLiveLocations(data.locations);
      }
      if (data && (data.groupCenter !== undefined || data.groupEta !== undefined)) {
        store.setGroupCenterAndEta(data.groupCenter ?? null, data.groupEta ?? null);
      }
      if (data && Array.isArray(data.onlineUserIds)) {
        store.setOnlineUserIds(data.onlineUserIds);
      }
    }

    function onLocationUpdate(data) {
      if (!data) return;
      const pending = pendingUpdateRef.current;
      if (data.location) {
        pending.location = data.location;
      }
      if (data.allLocations) {
        pending.allLocations = data.allLocations;
      }
      if (pending.rafId === null) {
        pending.rafId = requestAnimationFrame(() => {
          const { location, allLocations } = pending;
          pending.location = null;
          pending.allLocations = null;
          pending.rafId = null;
          useTripStore.getState().applyLocationBatch(location, allLocations);
        });
      }
    }

    function onTripState(data) {
      if (data) {
        const store = useTripStore.getState();
        store.setGroupCenterAndEta(data.groupCenter, data.groupEta);
        if (Array.isArray(data.onlineUserIds)) {
          store.setOnlineUserIds(data.onlineUserIds);
        }
      }
    }

    function onTripPresence(data) {
      if (data && Array.isArray(data.onlineUserIds)) {
        useTripStore.getState().setOnlineUserIds(data.onlineUserIds);
      }
    }

    function onTripEvent(event) {
      if (event) {
        useTripStore.getState().addEvent(event);
      }
    }

    function onStopStarted(event) {
      if (event) {
        useTripStore.getState().addStop({
          id: event.metadata?.stopId || `stop-${Date.now()}`,
          trip_id: tripId,
          user_id: event.user_id,
          user_name: event.user_name,
          latitude: event.latitude,
          longitude: event.longitude,
          location_name: event.location_name || event.metadata?.locationName || 'Rest Stop',
          started_at: event.metadata?.startedAt || event.created_at,
          duration_seconds: 0
        });
      }
    }

    function onStopEnded(event) {
      if (event) {
        useTripStore.getState().updateStop({
          id: event.metadata?.stopId,
          user_id: event.user_id,
          location_name: event.location_name || event.metadata?.locationName,
          ended_at: event.metadata?.endedAt || event.created_at,
          duration_seconds: event.metadata?.durationSeconds || 0
        });
      }
    }

    function onMemberStatusChanged(data) {
      if (data && data.userId) {
        useTripStore.getState().updateMemberStatus(data.userId, data.status, data.locationSharing);
      }
    }

    function onTripStatusChanged(data) {
      if (!data) return;
      const store = useTripStore.getState();
      if (data.trip) {
        store.setTripData({ trip: data.trip });
      } else if (data.status && store.trip) {
        store.setTripData({ trip: { ...store.trip, status: data.status } });
      }
      if (data.event) {
        store.addEvent(data.event);
      }
    }

    function onTripPlannedStop(data) {
      if (data && data.stop) {
        useTripStore.getState().addStop(data.stop);
      }
    }

    function onChatMessage(message) {
      if (message) useTripStore.getState().addChatMessage(message);
    }

    function onChatHistory(data) {
      if (data && Array.isArray(data.messages)) useTripStore.getState().setChatMessages(data.messages);
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('reconnect_attempt', onReconnectAttempt);
    socket.on('reconnect_failed', onReconnectFailed);
    socket.on('locations:snapshot', onLocationsSnapshot);
    socket.on('location:update', onLocationUpdate);
    socket.on('trip:state', onTripState);
    socket.on('trip:presence', onTripPresence);
    socket.on('trip:event', onTripEvent);
    socket.on('stop:started', onStopStarted);
    socket.on('stop:ended', onStopEnded);
    socket.on('member:status_changed', onMemberStatusChanged);
    socket.on('trip:status_changed', onTripStatusChanged);
    socket.on('trip:planned_stop', onTripPlannedStop);
    socket.on('chat:message', onChatMessage);
    socket.on('chat:history', onChatHistory);

    if (socket.connected) {
      socket.emit('join_trip', { tripId });
    } else {
      connectSocket();
    }

    return () => {
      if (pendingUpdateRef.current.rafId !== null) {
        cancelAnimationFrame(pendingUpdateRef.current.rafId);
        pendingUpdateRef.current.rafId = null;
      }
      socket.emit('leave_trip', { tripId });
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('reconnect_attempt', onReconnectAttempt);
      socket.off('reconnect_failed', onReconnectFailed);
      socket.off('locations:snapshot', onLocationsSnapshot);
      socket.off('location:update', onLocationUpdate);
      socket.off('trip:state', onTripState);
      socket.off('trip:presence', onTripPresence);
      socket.off('trip:event', onTripEvent);
      socket.off('stop:started', onStopStarted);
      socket.off('stop:ended', onStopEnded);
      socket.off('member:status_changed', onMemberStatusChanged);
      socket.off('trip:status_changed', onTripStatusChanged);
      socket.off('trip:planned_stop', onTripPlannedStop);
      socket.off('chat:message', onChatMessage);
      socket.off('chat:history', onChatHistory);
    };
  }, [tripId]);
}

export default useSocket;
