import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Sliders,
  ChevronUp,
  ChevronDown,
  OctagonAlert,
  Clock,
  AlertTriangle,
  GitBranch,
  Flag,
  CheckCircle2
} from 'lucide-react';
import { getSocket } from '../../services/socket.js';
import { useShallow } from 'zustand/react/shallow';
import useTripStore from '../../store/tripStore.js';
import useAuthStore from '../../store/authStore.js';

// Helper for distance in meters (Haversine formula)
function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) *
    Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Fallback route waypoints from Delhi to Manali along NH44 / NH21 if no trip is active
const fallbackRouteWaypoints = [
  { lat: 28.6315, lng: 77.2167, name: 'Connaught Place, Delhi' },
  { lat: 28.7365, lng: 77.1510, name: 'Mukarba Chowk, Delhi' },
  { lat: 29.0264, lng: 77.0700, name: 'Murthal (Sukhdev Dhaba), Haryana' },
  { lat: 29.2330, lng: 77.0120, name: 'Samalkha, Haryana' },
  { lat: 29.3909, lng: 76.9635, name: 'Panipat Toll Plaza' },
  { lat: 29.6857, lng: 76.9905, name: 'Karnal Oasis Resort' },
  { lat: 29.9695, lng: 76.8783, name: 'Kurukshetra Highway' },
  { lat: 30.3782, lng: 76.7767, name: 'Ambala Cantt' },
  { lat: 30.6425, lng: 76.8173, name: 'Zirakpur Junction' },
  { lat: 30.7333, lng: 76.7794, name: 'Chandigarh Bypass' },
  { lat: 30.9664, lng: 76.5331, name: 'Rupnagar, Punjab' },
  { lat: 31.1812, lng: 76.5684, name: 'Kiratpur Sahib' },
  { lat: 31.2333, lng: 76.7167, name: 'Swarghat, Himachal' },
  { lat: 31.3400, lng: 76.7600, name: 'Bilaspur Lake View' },
  { lat: 31.5333, lng: 76.9000, name: 'Sundernagar' },
  { lat: 31.7087, lng: 76.9320, name: 'Mandi Town' },
  { lat: 31.8764, lng: 77.1541, name: 'Bhuntar Airport, Kullu' },
  { lat: 31.9579, lng: 77.1095, name: 'Kullu Valley' },
  { lat: 32.2396, lng: 77.1887, name: 'Manali Mall Road' }
];

const defaultCohorts = [
  { key: 'leader', name: 'Rahul (Convoy Leader)', offset: 0, baseSpeed: 55, seed: 'Rahul' },
  { key: 'aman', name: 'Aman', offset: -0.015, baseSpeed: 50, seed: 'Aman' },
  { key: 'priya', name: 'Priya', offset: -0.005, baseSpeed: 52, seed: 'Priya' },
  { key: 'karan', name: 'Karan', offset: -0.060, baseSpeed: 45, seed: 'Karan' },
  { key: 'neha', name: 'Neha (Scout)', offset: 0.025, baseSpeed: 60, seed: 'Neha' },
];

export function DemoController() {
  const { trip, isSimulationActive, setSimulationActive, routeCoords, members } = useTripStore(
    useShallow((s) => ({
      trip: s.trip,
      isSimulationActive: s.isSimulationActive,
      setSimulationActive: s.setSimulationActive,
      routeCoords: s.routeCoords,
      members: s.members
    }))
  );
  const currentUser = useAuthStore((s) => s.user);
  const [speedMultiplier, setSpeedMultiplier] = useState(2); // 1x, 2x, 5x, 10x
  const [stepIndex, setStepIndex] = useState(0);
  const [simAmanStopped, setSimAmanStopped] = useState(false);
  const [simAmanLongStop, setSimAmanLongStop] = useState(false);
  const [simKaranSplit, setSimKaranSplit] = useState(false);
  const [simPriyaDeviation, setSimPriyaDeviation] = useState(false);
  const [simRahulArrived, setSimRahulArrived] = useState(false);
  const [simAllArrived, setSimAllArrived] = useState(false);
  const [isMinimized, setIsMinimized] = useState(true); // Minimized by default
  const timerRef = useRef(null);
  const amanLongStopAnchorRef = useRef(false);

  // Dynamically map cohorts to prevent generating a second instance of the logged-in user
  const simulatedMembers = useMemo(() => {
    const userNameLower = (currentUser?.name || '').toLowerCase();
    let matchedKey = null;

    if (userNameLower.includes('aman')) matchedKey = 'aman';
    else if (userNameLower.includes('rahul')) matchedKey = 'leader';
    else if (userNameLower.includes('priya')) matchedKey = 'priya';
    else if (userNameLower.includes('karan')) matchedKey = 'karan';
    else if (userNameLower.includes('neha')) matchedKey = 'neha';
    else if (currentUser) matchedKey = 'leader';

    return defaultCohorts.map((cohort) => {
      if (cohort.key === matchedKey && currentUser) {
        return {
          id: currentUser.id,
          key: cohort.key,
          name: currentUser.name || cohort.name,
          offset: cohort.offset,
          baseSpeed: cohort.baseSpeed,
          img: currentUser.profile_image || `https://api.dicebear.com/7.x/avataaars/svg?seed=${currentUser.name}`,
          isCurrentUser: true
        };
      }

      return {
        id: `sim-${cohort.key}`,
        key: cohort.key,
        name: cohort.name,
        offset: cohort.offset,
        baseSpeed: cohort.baseSpeed,
        img: `https://api.dicebear.com/7.x/avataaars/svg?seed=${cohort.seed}`,
        isCurrentUser: false
      };
    });
  }, [currentUser?.id, currentUser?.name]);

  // Generate dynamic waypoints based on the actual trip origin and destination
  const dynamicWaypoints = useMemo(() => {
    if (trip && trip.origin_lat && trip.destination_lat) {
      const points = [];
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const fraction = i / steps;
        points.push({
          lat: trip.origin_lat + (trip.destination_lat - trip.origin_lat) * fraction,
          lng: trip.origin_lng + (trip.destination_lng - trip.origin_lng) * fraction,
          name: i === 0 ? 'Start' : i === steps ? 'End' : `Waypoint ${i}`
        });
      }
      return points;
    }
    return fallbackRouteWaypoints;
  }, [trip]);

  // Precompute cumulative distances along the actual polyline
  const { polylineData, totalDistance } = useMemo(() => {
    if (routeCoords && routeCoords.length >= 2) {
      let cumDist = 0;
      const data = [{ lat: routeCoords[0][0], lng: routeCoords[0][1], dist: 0 }];
      for (let i = 1; i < routeCoords.length; i++) {
        const p1 = routeCoords[i - 1];
        const p2 = routeCoords[i];
        const d = getDistance(p1[0], p1[1], p2[0], p2[1]);
        cumDist += d;
        data.push({ lat: p2[0], lng: p2[1], dist: cumDist });
      }
      return { polylineData: data, totalDistance: cumDist };
    }

    // Fallback: use dynamic waypoints if no routeCoords available
    let cumDist = 0;
    const data = [{ lat: dynamicWaypoints[0].lat, lng: dynamicWaypoints[0].lng, dist: 0 }];
    for (let i = 1; i < dynamicWaypoints.length; i++) {
      const p1 = dynamicWaypoints[i - 1];
      const p2 = dynamicWaypoints[i];
      const d = getDistance(p1.lat, p1.lng, p2.lat, p2.lng);
      cumDist += d;
      data.push({ lat: p2.lat, lng: p2.lng, dist: cumDist });
    }
    return { polylineData: data, totalDistance: cumDist };
  }, [routeCoords, dynamicWaypoints]);

  // Helper interpolation between polyline vertices
  const getSimCoords = (index, offsetFraction, targetPolylineData, targetTotalDistance) => {
    if (!targetPolylineData || targetPolylineData.length < 2) {
      return { lat: trip?.origin_lat || 0, lng: trip?.origin_lng || 0 };
    }

    // Total steps for a full trip simulation = 180
    const progressFraction = Math.max(0, Math.min(1, index / 180));
    const targetFraction = Math.max(0, Math.min(1, progressFraction + offsetFraction));
    const targetDist = targetFraction * targetTotalDistance;

    // Linear scan to find the current segment
    let lowerIdx = 0;
    for (let i = 0; i < targetPolylineData.length - 1; i++) {
      if (targetPolylineData[i + 1].dist >= targetDist) {
        lowerIdx = i;
        break;
      }
    }

    const p1 = targetPolylineData[lowerIdx];
    const p2 = targetPolylineData[lowerIdx + 1];

    if (p1.dist === p2.dist) {
      return { lat: p1.lat, lng: p1.lng };
    }

    const fractionInSegment = (targetDist - p1.dist) / (p2.dist - p1.dist);
    const lat = p1.lat + (p2.lat - p1.lat) * fractionInSegment;
    const lng = p1.lng + (p2.lng - p1.lng) * fractionInSegment;

    // Add tiny lat/lng jitter so overlapping markers (like those traveling together)
    // don't perfectly eclipse each other, giving a slight "convoy lane" look
    const jitterLat = offsetFraction !== 0 ? (offsetFraction * 0.005) : 0;
    const jitterLng = offsetFraction !== 0 ? (offsetFraction * 0.005) : 0;

    return { lat: lat + jitterLat, lng: lng + jitterLng };
  };

  const emitSimulatedStep = (
    currentStep,
    forceAmanStop = simAmanStopped,
    forceAmanLong = simAmanLongStop,
    forceKaranSplit = simKaranSplit,
    forcePriyaDeviate = simPriyaDeviation,
    forceRahulArrived = simRahulArrived,
    forceAllArrived = simAllArrived
  ) => {
    if (!trip) return;
    const socket = getSocket();

    simulatedMembers.forEach((member) => {
      const simulatedUserId = member.isCurrentUser ? 'sim-current-user' : member.id;
      let speed = member.baseSpeed + (Math.random() * 6 - 3);
      let offset = member.offset;

      // Extract per-traveler specific assigned route if it exists
      const storeMember = members.find(m => m.id === member.id);
      let mPolylineData = polylineData;
      let mTotalDistance = totalDistance;

      if (storeMember && storeMember.assigned_route_polyline) {
        try {
          const coordsArr = JSON.parse(storeMember.assigned_route_polyline);
          if (Array.isArray(coordsArr) && coordsArr.length >= 2) {
            let cumDist = 0;
            const data = [{ lat: coordsArr[0][0], lng: coordsArr[0][1], dist: 0 }];
            for (let i = 1; i < coordsArr.length; i++) {
              const p1 = coordsArr[i - 1];
              const p2 = coordsArr[i];
              const d = getDistance(p1[0], p1[1], p2[0], p2[1]);
              cumDist += d;
              data.push({ lat: p2[0], lng: p2[1], dist: cumDist });
            }
            mPolylineData = data;
            mTotalDistance = cumDist;
          }
        } catch (e) {
          // ignore and fallback to primary group polylineData
        }
      }

      // Special Scenario: ALL TRAVELERS ARRIVED AT DESTINATION
      if (forceAllArrived) {
        const dest = mPolylineData[mPolylineData.length - 1];
        socket.emit('location:update', {
          tripId: trip.id,
          isSimulated: true,
          simulatedUserId,
          simulatedUserName: member.name,
          simulatedUserImage: member.img,
          latitude: dest.lat + (Math.random() * 0.002 - 0.001),
          longitude: dest.lng + (Math.random() * 0.002 - 0.001),
          accuracy: 5,
          speed: 0,
          heading: 0,
          timestamp: Date.now()
        });
        return;
      }

      // Special Scenario: RAHUL ARRIVED AT DESTINATION
      if (member.key === 'leader' && forceRahulArrived) {
        const dest = mPolylineData[mPolylineData.length - 1];
        socket.emit('location:update', {
          tripId: trip.id,
          isSimulated: true,
          simulatedUserId,
          simulatedUserName: member.name,
          simulatedUserImage: member.img,
          latitude: dest.lat,
          longitude: dest.lng,
          accuracy: 5,
          speed: 0,
          heading: 0,
          timestamp: Date.now()
        });
        return;
      }

      // Special Scenario: Aman stopped / 10-min long stop
      if (member.key === 'aman') {
        if (forceAmanLong || forceAmanStop) {
          // Stop at ~15% along the route
          const murthal = getSimCoords(27, 0, mPolylineData, mTotalDistance);
          let simulatedTimestamp = Date.now();
          if (forceAmanLong && !amanLongStopAnchorRef.current) {
            amanLongStopAnchorRef.current = true;
            simulatedTimestamp = Date.now() - 660000; // Initial stationary anchor 11 min ago
          }
          socket.emit('location:update', {
            tripId: trip.id,
            isSimulated: true,
            simulatedUserId,
            simulatedUserName: member.name,
            simulatedUserImage: member.img,
            latitude: murthal.lat,
            longitude: murthal.lng,
            accuracy: 5,
            speed: 0,
            heading: 0,
            timestamp: simulatedTimestamp
          });
          return;
        }
      }

      // Special Scenario: Karan falling 7.8 km behind convoy
      if (member.key === 'karan') {
        if (forceKaranSplit) {
          offset = -0.15; // 8+ km behind
          speed = 25;
        } else {
          offset = -0.01; // rejoined convoy
          speed = 58;
        }
      }

      let coords = getSimCoords(currentStep, offset, mPolylineData, mTotalDistance);

      // Special Scenario: Priya goes off-route (Deviation test)
      if (member.key === 'priya' && forcePriyaDeviate) {
        coords.lat += 0.008; // Roughly 800m-1km deviation
        coords.lng += 0.008;
      }

      socket.emit('location:update', {
        tripId: trip.id,
        isSimulated: true,
        simulatedUserId,
        simulatedUserName: member.name,
        simulatedUserImage: member.img,
        latitude: coords.lat,
        longitude: coords.lng,
        accuracy: 8,
        speed,
        heading: 350,
        timestamp: Date.now()
      });
    });
  };

  // Simulation Loop
  useEffect(() => {
    if (isSimulationActive) {
      const intervalMs = Math.max(800, 3000 / speedMultiplier);
      timerRef.current = setInterval(() => {
        setStepIndex((prev) => {
          const next = prev + 1;
          emitSimulatedStep(next);
          return next;
        });
      }, intervalMs);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [isSimulationActive, speedMultiplier, simAmanStopped, simAmanLongStop, simKaranSplit, simPriyaDeviation, simRahulArrived, simAllArrived, trip?.id, simulatedMembers, polylineData, totalDistance]);

  const handleTogglePlay = () => {
    const nextState = !isSimulationActive;
    setSimulationActive(nextState);
    if (nextState) {
      emitSimulatedStep(stepIndex);
    }
  };

  const handleReset = () => {
    amanLongStopAnchorRef.current = false;
    setSimulationActive(false);
    setStepIndex(0);
    setSimAmanStopped(false);
    setSimAmanLongStop(false);
    setSimKaranSplit(false);
    setSimPriyaDeviation(false);
    setSimRahulArrived(false);
    setSimAllArrived(false);
    emitSimulatedStep(0, false, false, false, false, false, false);
  };

  const triggerAmanStop = () => {
    amanLongStopAnchorRef.current = false;
    const next = !simAmanStopped;
    setSimAmanStopped(next);
    setSimAmanLongStop(false);
    emitSimulatedStep(stepIndex, next, false, simKaranSplit, simPriyaDeviation, simRahulArrived, simAllArrived);
  };

  const triggerAmanLongStop = () => {
    const next = !simAmanLongStop;
    amanLongStopAnchorRef.current = false;
    setSimAmanLongStop(next);
    setSimAmanStopped(next);
    if (next) {
      // Emit initial 11-min-ago anchor ping then immediate current ping so duration >= 10m computes immediately
      emitSimulatedStep(stepIndex, true, true, simKaranSplit, simPriyaDeviation, simRahulArrived, simAllArrived);
      emitSimulatedStep(stepIndex, true, true, simKaranSplit, simPriyaDeviation, simRahulArrived, simAllArrived);
    } else {
      emitSimulatedStep(stepIndex, false, false, simKaranSplit, simPriyaDeviation, simRahulArrived, simAllArrived);
    }
  };

  const triggerKaranSplit = () => {
    const next = !simKaranSplit;
    setSimKaranSplit(next);
    emitSimulatedStep(stepIndex, simAmanStopped, simAmanLongStop, next, simPriyaDeviation, simRahulArrived, simAllArrived);
  };

  const triggerPriyaDeviation = () => {
    const next = !simPriyaDeviation;
    setSimPriyaDeviation(next);
    emitSimulatedStep(stepIndex, simAmanStopped, simAmanLongStop, simKaranSplit, next, simRahulArrived, simAllArrived);
  };

  const triggerRahulArrival = () => {
    const next = !simRahulArrived;
    setSimRahulArrived(next);
    emitSimulatedStep(stepIndex, simAmanStopped, simAmanLongStop, simKaranSplit, simPriyaDeviation, next, simAllArrived);
  };

  const triggerAllArrival = () => {
    const next = !simAllArrived;
    setSimAllArrived(next);
    emitSimulatedStep(stepIndex, simAmanStopped, simAmanLongStop, simKaranSplit, simPriyaDeviation, simRahulArrived, next);
  };

  if (isMinimized) {
    return (
      <div className="flex items-center gap-1 h-10 px-2 rounded-full bg-white text-[#202124] text-xs font-medium shadow-gmap pointer-events-auto">
        <button
          type="button"
          onClick={handleTogglePlay}
          className={`flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-medium transition-colors ${isSimulationActive
              ? 'bg-[#FEF7E0] text-[#E37400]'
              : 'bg-[#1A73E8] text-white hover:bg-[#1557D0]'
            }`}
        >
          {isSimulationActive ? (
            <Pause className="w-3.5 h-3.5" strokeWidth={1.75} />
          ) : (
            <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
          <span>{isSimulationActive ? 'Pause' : 'Simulate'}</span>
        </button>

        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-1 h-7 px-2.5 rounded-full text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4] transition-colors"
          title="Expand Demo Controls"
        >
          <Sliders className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Demo Controls</span>
          <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl p-3.5 shadow-gmap border border-[#E8EAED] max-w-[92vw] sm:max-w-md w-full pointer-events-auto">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[#E8EAED]">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${isSimulationActive ? 'bg-[#188038] animate-pulse' : 'bg-[#80868B]'}`} />
          <span className="text-xs font-medium text-[#202124] truncate">
            Demo Controls
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Speed Multipliers */}
          <div className="flex items-center gap-0.5 bg-[#F1F3F4] p-0.5 rounded-full text-[11px]">
            {[1, 2, 5, 10].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeedMultiplier(s)}
                className={`px-2 py-0.5 rounded-full font-medium tabular-nums transition-colors ${speedMultiplier === s
                    ? 'bg-white text-[#1A73E8] shadow-gmap-sm'
                    : 'text-[#5F6368] hover:text-[#202124]'
                  }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="p-1 rounded-full text-[#5F6368] hover:text-[#202124] hover:bg-[#F1F3F4]"
            title="Minimize"
          >
            <ChevronDown className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Main Action Bar */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${isSimulationActive
                ? 'bg-[#FEF7E0] text-[#E37400]'
                : 'bg-[#1A73E8] hover:bg-[#1557D0] text-white'
              }`}
          >
            {isSimulationActive ? <Pause className="w-3.5 h-3.5" strokeWidth={1.75} /> : <Play className="w-3.5 h-3.5" strokeWidth={1.75} />}
            <span>{isSimulationActive ? 'Pause' : 'Start'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            title="Reset Simulation"
            className="p-1.5 rounded-full bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#5F6368] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Quick Scenario Triggers */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={triggerAmanStop}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium transition-colors ${simAmanStopped && !simAmanLongStop
                ? 'bg-[#FCE8E6] text-[#D93025]'
                : 'bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124]'
              }`}
          >
            <OctagonAlert className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{simAmanStopped && !simAmanLongStop ? 'Resume Aman' : 'Stop Aman'}</span>
          </button>

          <button
            type="button"
            onClick={triggerAmanLongStop}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium transition-colors ${simAmanLongStop
                ? 'bg-[#FCE8E6] text-[#D93025]'
                : 'bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124]'
              }`}
            title="Trigger 10-Minute Stationary Stop at Murthal"
          >
            <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{simAmanLongStop ? 'End Stop' : '10m Stop (Aman)'}</span>
          </button>

          <button
            type="button"
            onClick={triggerKaranSplit}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium transition-colors ${simKaranSplit
                ? 'bg-[#FEF7E0] text-[#E37400]'
                : 'bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124]'
              }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{simKaranSplit ? 'Rejoin Karan' : 'Split Karan'}</span>
          </button>

          <button
            type="button"
            onClick={triggerPriyaDeviation}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium transition-colors ${simPriyaDeviation
                ? 'bg-[#FCE8E6] text-[#D93025]'
                : 'bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124]'
              }`}
          >
            <GitBranch className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{simPriyaDeviation ? 'Snap Priya Back' : 'Off-Route Priya'}</span>
          </button>

          <button
            type="button"
            onClick={triggerRahulArrival}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium transition-colors ${simRahulArrived
                ? 'bg-[#E6F4EA] text-[#188038]'
                : 'bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124]'
              }`}
          >
            <Flag className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{simRahulArrived ? 'Reset' : 'Arrive (Rahul)'}</span>
          </button>

          <button
            type="button"
            onClick={triggerAllArrival}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium transition-colors ${simAllArrived
                ? 'bg-[#E6F4EA] text-[#188038]'
                : 'bg-[#F1F3F4] hover:bg-[#E8EAED] text-[#202124]'
              }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{simAllArrived ? 'Reset' : 'All Arrive'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default DemoController;
