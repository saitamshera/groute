import 'dotenv/config';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-eta-verify';

const {
  haversineDistanceKm,
  remainingDistanceAlongPolylineKm,
  progressAlongPolyline
} = await import('../src/utils/geo.js');
const { default: mapService } = await import('../src/services/mapService.js');
const { default: eventEngine } = await import('../src/services/eventEngine.js');
const { default: db, initDb } = await import('../src/models/db.js');
const { setupSockets } = await import('../src/sockets/socketHandler.js');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

async function run() {
  console.log('\n================================================');
  console.log('🧪 VERIFY ETA ENGINE, POLYLINE & ARRIVAL TDZ FIX');
  console.log('================================================\n');

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-eta-verify';
  await initDb();

  // 1. Road-polyline remaining distance & progress (no straight-line fallback when polyline exists)
  // Build an L-shaped polyline: (28.0, 77.0) -> (28.5, 77.0) -> (28.5, 77.5)
  // Straight-line from start to end is ~73 km, while road polyline is ~55.6 + 48.9 = ~104.5 km.
  const lPolyline = [
    [28.0, 77.0],
    [28.5, 77.0],
    [28.5, 77.5]
  ];
  const polyRemStart = remainingDistanceAlongPolylineKm(28.0, 77.0, lPolyline);
  const straightStart = haversineDistanceKm(28.0, 77.0, 28.5, 77.5);
  assert(
    polyRemStart > straightStart + 20,
    `Road-polyline remaining distance (${polyRemStart.toFixed(1)} km) follows polyline instead of straight line (${straightStart.toFixed(1)} km)`
  );

  const midProgress = progressAlongPolyline(28.5, 77.0, lPolyline);
  assert(
    midProgress > 45 && midProgress < 60,
    `Progress at elbow of L-polyline is ~53% (got ${midProgress}%)`
  );

  const polyEta = mapService.calculateIndividualEta(28.0, 77.0, 28.5, 77.5, {
    currentSpeedKmh: 50,
    routePolyline: lPolyline
  });
  assert(polyEta.isEstimate === false, 'Polyline-based ETA sets isEstimate = false');
  assert(
    Math.abs(polyEta.distanceKm - polyRemStart) < 0.2,
    `calculateIndividualEta uses polyline distance (${polyEta.distanceKm} km)`
  );

  // 2. Legacy empty-polyline estimate flag
  const legacyEta = mapService.calculateIndividualEta(28.0, 77.0, 28.5, 77.5, {
    currentSpeedKmh: 50,
    routePolyline: ''
  });
  assert(legacyEta.isEstimate === true, 'Legacy empty-polyline ETA sets isEstimate = true');

  // 3. Smoothed speed calculation & 20-90 km/h clamping + Himachal hack removed
  const smoothedNormal = mapService.computeSmoothedSpeedKmh([40, 60, 80]);
  assert(smoothedNormal === 60, `Smoothed speed averages history [40,60,80] -> 60 km/h (got ${smoothedNormal})`);

  const clampedLow = mapService.computeSmoothedSpeedKmh([5, 8]);
  assert(clampedLow === 20, `Smoothed speed clamps low speeds [5,8] to 20 km/h (got ${clampedLow})`);

  const clampedHigh = mapService.computeSmoothedSpeedKmh([120, 140]);
  assert(clampedHigh === 90, `Smoothed speed clamps high speeds [120,140] to 90 km/h (got ${clampedHigh})`);

  const singleSampleSpeed = mapService.computeSmoothedSpeedKmh([], 55, 45);
  assert(singleSampleSpeed === 55, `Single moving sample >= 5 km/h (55) is used immediately (got ${singleSampleSpeed})`);

  const baselineFromRoute = mapService.getRouteBaselineSpeedKmh('500 km', '10h 0m');
  assert(baselineFromRoute === 50, `Route baseline speed parses 500 km / 10h -> 50 km/h (got ${baselineFromRoute})`);

  const stationaryBaselineSpeed = mapService.computeSmoothedSpeedKmh([0, 0], 0, baselineFromRoute);
  assert(stationaryBaselineSpeed === 50, `Zero speed with 0 moving samples falls back immediately to route baseline 50 km/h (got ${stationaryBaselineSpeed})`);

  const instantInitialEta = mapService.calculateIndividualEta(28.0, 77.0, 28.5, 77.5, {
    currentSpeedKmh: 0,
    routePolyline: lPolyline,
    tripDistance: '500 km',
    tripDuration: '10 hours'
  });
  assert(
    typeof instantInitialEta.etaAt === 'string' && instantInitialEta.totalMinutes > 0 && instantInitialEta.smoothedSpeedKmh === 50,
    `Instant initial ETA computed immediately from route baseline (eta: ${instantInitialEta.formattedEta}, speed: ${instantInitialEta.smoothedSpeedKmh} km/h)`
  );

  // Verify Himachal lat > 31.2 hack is gone: same distance & 70 km/h speed gives same speed above lat 31.2
  const himachalEta = mapService.calculateIndividualEta(32.0, 77.1, 32.5, 77.1, {
    currentSpeedKmh: 70,
    routePolyline: [[32.0, 77.1], [32.5, 77.1]]
  });
  assert(
    himachalEta.smoothedSpeedKmh === 70,
    `Himachal lat > 31.2 does NOT cap speed at 35 km/h (got ${himachalEta.smoothedSpeedKmh} km/h)`
  );

  // 4. calculateGroupEta 80th percentile & exclusion of ARRIVED members
  const groupEta = mapService.calculateGroupEta([
    { userId: 'u1', status: 'ARRIVED', etaMinutes: 0 },
    { userId: 'u2', status: 'MOVING', etaMinutes: 10 },
    { userId: 'u3', status: 'MOVING', etaMinutes: 20 },
    { userId: 'u4', status: 'MOVING', etaMinutes: 30 },
    { userId: 'u5', status: 'MOVING', etaMinutes: 40 },
    { userId: 'u6', status: 'MOVING', etaMinutes: 100 }
  ], 32.2396, 77.1887);
  // Active non-arrived sorted: [10, 20, 30, 40, 100] -> floor(5 * 0.8) = index 4 -> 100? Wait: floor(5*0.8)=4 -> 100.
  // If ARRIVED was NOT excluded, length 6 -> [0, 10, 20, 30, 40, 100] -> floor(6*0.8)=4 -> 40!
  // So index 4 gives 100 when ARRIVED is excluded vs 40 when ARRIVED is wrongly included!
  assert(
    groupEta.totalMinutes === 100,
    `calculateGroupEta excludes ARRIVED members and picks 80th percentile (expected 100m, got ${groupEta.totalMinutes}m)`
  );
  assert(typeof groupEta.etaAt === 'string' && !isNaN(Date.parse(groupEta.etaAt)), 'calculateGroupEta includes valid ISO etaAt');

  // 5. EventEngine: etaAt presence, server receivedAt staleness immunity, and TDZ crash regression
  const user1 = db.tables.insert('users', { name: 'SkewedUser', email: 'skew@test.com', password_hash: 'h' });
  const group1 = db.tables.insert('groups', { name: 'ETA Test Group', invite_code: 'ETA123', owner_id: user1.id });
  db.tables.insert('group_members', { group_id: group1.id, user_id: user1.id, role: 'OWNER' });

  const trip1 = db.tables.insert('trips', {
    group_id: group1.id,
    name: 'ETA & TDZ Regression Trip',
    origin: 'Start',
    destination: 'Manali',
    origin_lat: 32.0,
    origin_lng: 77.1,
    destination_lat: 32.2396,
    destination_lng: 77.1887,
    route_polyline: JSON.stringify([[32.0, 77.1], [32.1, 77.15], [32.2396, 77.1887]]),
    status: 'ACTIVE'
  });
  db.tables.insert('trip_members', { trip_id: trip1.id, user_id: user1.id, location_sharing: true });

  // Skewed client clock: 10 minutes in the past
  const skewedPastTimestamp = Date.now() - 10 * 60 * 1000;
  const upd1 = await eventEngine.processLocationUpdate({
    tripId: trip1.id,
    userId: user1.id,
    latitude: 32.05,
    longitude: 77.12,
    speed: 60,
    timestamp: skewedPastTimestamp
  });

  assert(typeof upd1.updatedLocation.etaAt === 'string' && !isNaN(Date.parse(upd1.updatedLocation.etaAt)), 'eventEngine emits valid ISO etaAt on updatedLocation');
  assert(typeof upd1.updatedLocation.receivedAt === 'number', 'eventEngine records server-side receivedAt');
  assert(upd1.allLocations[user1.id] !== undefined, 'Skewed client clock (10m behind) is NOT falsely marked stale because staleness uses server receivedAt');

  // 6. TDZ Crash Regression: Reach ARRIVED, then jump GPS away from destination
  const arrivedUpd = await eventEngine.processLocationUpdate({
    tripId: trip1.id,
    userId: user1.id,
    latitude: 32.2396,
    longitude: 77.1887,
    speed: 0,
    timestamp: Date.now()
  });
  assert(arrivedUpd.updatedLocation.status === 'ARRIVED', 'User transitions to ARRIVED near destination');

  let tdzThrew = false;
  let jumpAwayUpd = null;
  try {
    jumpAwayUpd = await eventEngine.processLocationUpdate({
      tripId: trip1.id,
      userId: user1.id,
      latitude: 32.05,
      longitude: 77.12,
      speed: 55,
      timestamp: Date.now() + 1000
    });
  } catch (err) {
    tdzThrew = true;
    console.error('TDZ regression error:', err);
  }
  assert(!tdzThrew && jumpAwayUpd?.updatedLocation?.status === 'MOVING', 'TDZ regression: jumping away from ARRIVED does not throw and reverts cleanly to MOVING');

  // 7. SocketHandler initial snapshot & presence tracking on join/disconnect
  const emitted = [];
  const roomEmitted = [];
  let connectionHandler = null;
  const mockIo = {
    use: () => {},
    on: (ev, cb) => { if (ev === 'connection') connectionHandler = cb; },
    to: () => ({ emit: (event, payload) => roomEmitted.push({ event, payload }) })
  };
  setupSockets(mockIo);
  const mockSocket = {
    id: 'sock-1',
    user: user1,
    join: () => {},
    leave: () => {},
    to: () => ({ emit: () => {} }),
    emit: (event, payload) => emitted.push({ event, payload }),
    on: (ev, cb) => { mockSocket._handlers[ev] = cb; },
    _handlers: {}
  };
  connectionHandler(mockSocket);
  await mockSocket._handlers['join_trip']({ tripId: trip1.id });
  const snapshotEvt = emitted.find(e => e.event === 'locations:snapshot');
  assert(
    snapshotEvt && snapshotEvt.payload?.groupEta && 'etaAt' in snapshotEvt.payload.groupEta,
    'Socket locations:snapshot includes groupEta with etaAt'
  );
  assert(
    Array.isArray(snapshotEvt?.payload?.onlineUserIds) && snapshotEvt.payload.onlineUserIds.includes(user1.id),
    'Socket locations:snapshot includes onlineUserIds with joined user'
  );

  const joinPresenceEvt = roomEmitted.find(e => e.event === 'trip:presence' && e.payload?.isOnline === true);
  assert(
    joinPresenceEvt && joinPresenceEvt.payload.onlineUserIds.includes(user1.id),
    'Socket broadcasts trip:presence (isOnline: true) on join'
  );

  mockSocket._handlers['disconnect']();
  const leavePresenceEvt = roomEmitted.find(e => e.event === 'trip:presence' && e.payload?.isOnline === false);
  assert(
    leavePresenceEvt && !leavePresenceEvt.payload.onlineUserIds.includes(user1.id),
    'Socket broadcasts trip:presence (isOnline: false) and removes userId on disconnect'
  );

  // Solo trip creation and start without group_id
  const { default: tripController } = await import('../src/controllers/tripController.js');
  const makeMockRes = () => {
    const res = { statusCode: 200, body: null };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (data) => { res.body = data; return res; };
    return res;
  };
  const createSoloRes = makeMockRes();
  await tripController.createTrip({
    body: {
      tripType: 'solo',
      name: 'Solo Highway Run',
      origin: 'Delhi',
      destination: 'Jaipur',
      origin_lat: 28.6139,
      origin_lng: 77.2090,
      destination_lat: 26.9124,
      destination_lng: 75.7873,
      distance: 280000,
      estimated_duration: 18000,
    },
    user: user1,
  }, createSoloRes);
  assert(
    createSoloRes.statusCode === 201 && createSoloRes.body?.trip?.id && !createSoloRes.body.trip.group_id,
    'Solo trip can be created without group_id'
  );

  const startSoloRes = makeMockRes();
  await tripController.startTrip({
    params: { tripId: createSoloRes.body.trip.id },
    user: user1,
  }, startSoloRes);
  assert(
    startSoloRes.statusCode === 200 && startSoloRes.body?.trip?.status === 'ACTIVE',
    'Solo trip can be started by its owner'
  );

  console.log('\n================================================');
  console.log(`RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================\n');

  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('Fatal error in verify-eta-and-arrival:', err);
  process.exit(1);
});
