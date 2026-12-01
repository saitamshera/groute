import { useState, useEffect, useRef } from 'react';
import { getSocket } from '../services/socket.js';
import { useTripStore } from '../store/tripStore.js';
import { useAuthStore } from '../store/authStore.js';
import { enqueueLocation, flushQueue, initQueueCount } from '../utils/locationQueue.js';

export function useGeolocation(tripId) {
  const [gpsStatus, setGpsStatus] = useState('idle'); // 'idle' | 'tracking' | 'error' | 'denied'
  const [gpsError, setGpsError] = useState(null);
  const lastSentTimeRef = useRef(0);
  const watchIdRef = useRef(null);

  const tripStatus = useTripStore((s) => s.trip?.status);
  const isSharingLocation = useTripStore((s) => s.isSharingLocation);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    const setGpsWarning = useTripStore.getState().setGpsWarning;
    // Only track if trip is ACTIVE and user has sharing enabled
    const shouldTrack = tripStatus === 'ACTIVE' && isSharingLocation && Boolean(userId);

    if (!shouldTrack) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
        setGpsStatus('idle');
      }
      setGpsWarning(null);
      return;
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      const httpsMsg = 'GPS requires HTTPS on mobile';
      setGpsStatus('error');
      setGpsError(httpsMsg);
      setGpsWarning(httpsMsg);
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsStatus('error');
      setGpsError('Geolocation is not supported by your browser.');
      setGpsWarning('Geolocation is not supported');
      return;
    }

    const socket = getSocket();

    // 1. Initialize queue count in store & attempt flush for leftover previous session data
    initQueueCount(tripId);
    flushQueue(tripId);

    // 2. Setup auto-flush listeners on socket connect and browser online
    const handleSocketConnect = () => {
      flushQueue(tripId);
    };

    const handleBrowserOnline = () => {
      flushQueue(tripId);
    };

    socket.on('connect', handleSocketConnect);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleBrowserOnline);
    }

    const options = {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 10000
    };

    const handleSuccess = (position) => {
      setGpsStatus('tracking');
      setGpsError(null);
      setGpsWarning(null);

      const now = Date.now();
      // Throttle: Send at most once every 3.5 seconds
      if (now - lastSentTimeRef.current < 3500) {
        return;
      }
      lastSentTimeRef.current = now;

      const { latitude, longitude, accuracy, speed, heading } = position.coords;

      // Convert speed from m/s to km/h (if available)
      const speedKmh = speed !== null && speed >= 0 ? (speed * 3.6) : 0;

      const pingData = {
        tripId,
        latitude,
        longitude,
        accuracy: accuracy || 10,
        speed: speedKmh,
        heading: heading || 0,
        timestamp: position.timestamp || now
      };

      const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      const isSocketConnected = socket && socket.connected;

      // When the socket is disconnected or browser is offline, save to persistent queue
      if (!isSocketConnected || !isOnline) {
        enqueueLocation(tripId, pingData);
      } else {
        // Connected: stream live via socket and flush any pending queue
        socket.emit('location:update', pingData);
        flushQueue(tripId);
      }
    };

    const handleError = (error) => {
      console.warn('[Geolocation] Error:', error.message);
      if (error.code === error.PERMISSION_DENIED) {
        setGpsStatus('denied');
        setGpsError('Location permission denied. Please allow location access to share live GPS.');
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        setGpsStatus('error');
        setGpsError('GPS signal unavailable. Trying to acquire fix...');
      } else if (error.code === error.TIMEOUT) {
        setGpsStatus('error');
        setGpsError('GPS acquisition timed out. Retrying...');
      }
    };

    setGpsStatus('tracking');
    watchIdRef.current = navigator.geolocation.watchPosition(handleSuccess, handleError, options);

    // Screen Wake Lock to prevent mobile browsers from killing GPS when screen dims
    let isUnmounted = false;
    let wakeLockSentinel = null;
    const acquireWakeLock = async () => {
      try {
        if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && document.visibilityState === 'visible') {
          const sentinel = await navigator.wakeLock.request('screen');
          if (isUnmounted) {
            sentinel.release().catch(() => {});
            return;
          }
          sentinel.addEventListener('release', () => {
            if (wakeLockSentinel === sentinel) {
              wakeLockSentinel = null;
            }
          });
          wakeLockSentinel = sentinel;
        }
      } catch {
        // Wake Lock not supported or denied (safe fallback)
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !wakeLockSentinel) {
        acquireWakeLock();
      }
    };
    acquireWakeLock();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      isUnmounted = true;
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (wakeLockSentinel) {
        wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      socket.off('connect', handleSocketConnect);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleBrowserOnline);
      }
    };
  }, [tripId, tripStatus, isSharingLocation, userId]);

  return { gpsStatus, gpsError };
}

export default useGeolocation;
