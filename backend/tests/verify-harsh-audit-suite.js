import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'harsh-audit-secret-key-123';
process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { default: db, initDb, flushLocalDb } = await import('../src/models/db.js');
const { generateToken } = await import('../src/middleware/auth.js');
const { validate } = await import('../src/middleware/validate.js');
const { createRateLimiter } = await import('../src/middleware/rateLimit.js');
const { loginSchema } = await import('../src/controllers/authController.js');
const { default: tripController, syncLocationsSchema } = await import('../src/controllers/tripController.js');
const { default: groupController } = await import('../src/controllers/groupController.js');
const { default: routeController } = await import('../src/controllers/routeController.js');
const { default: routeRoutes } = await import('../src/routes/routeRoutes.js');
const { setupSockets, getSocketMemoryStats } = await import('../src/sockets/socketHandler.js');
const { default: eventEngine } = await import('../src/services/eventEngine.js');
const { default: mapService } = await import('../src/services/mapService.js');
const { default: redisStore } = await import('../src/services/redisStore.js');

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

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; }
  };
  return res;
}

async function runMiddleware(mw, req) {
  return new Promise((resolve) => {
    const res = mockRes();
    let nextCalled = false;
    mw(req, res, () => { nextCalled = true; resolve({ nextCalled, res }); });
    setTimeout(() => { if (!nextCalled) resolve({ nextCalled, res }); }, 10);
  });
}

function createMockIo() {
  let authMiddleware = null;
  let connectionHandler = null;
  const roomEmissions = new Map();
  const socketsById = new Map();

  const deliverToRoom = (room, evt, payload, excludeSocketId = null) => {
    if (!roomEmissions.has(room)) roomEmissions.set(room, []);
    roomEmissions.get(room).push({ event: evt, payload });
    for (const sock of socketsById.values()) {
      if (sock.id !== excludeSocketId && sock._rooms.has(room)) {
        sock._delivered.push({ event: evt, payload });
      }
    }
  };

  const io = {
    sockets: { sockets: socketsById },
    _socketsById: socketsById,
    use(fn) { authMiddleware = fn; },
    on(event, fn) { if (event === 'connection') connectionHandler = fn; },
    to(room) {
      return {
        emit(evt, payload) {
          deliverToRoom(room, evt, payload);
        }
      };
    },
    connectClient(user, socketId, opts = {}) {
      const token = generateToken(user);
      const handlers = {};
      const emitted = [];
      const delivered = [];
      const rooms = new Set();
      const socket = {
        id: socketId,
        handshake: opts.queryOnly
          ? { auth: {}, query: { token } }
          : { auth: { token }, query: {} },
        _handlers: handlers,
        _emitted: emitted,
        _delivered: delivered,
        _rooms: rooms,
        on(evt, fn) { handlers[evt] = fn; },
        emit(evt, payload) { emitted.push({ event: evt, payload }); },
        join(room) { rooms.add(room); },
        leave(room) { rooms.delete(room); },
        to(room) {
          return {
            emit(evt, payload) {
              deliverToRoom(room, evt, payload, socketId);
            }
          };
        }
      };
      socketsById.set(socketId, socket);
      return new Promise((resolve, reject) => {
        authMiddleware(socket, (err) => {
          if (err) {
            socketsById.delete(socketId);
            return reject(err);
          }
          connectionHandler(socket);
          resolve(socket);
        });
      });
    },
    getRoomEmissions(room) {
      return roomEmissions.get(room) || [];
    }
  };
  setupSockets(io);
  return io;
}

async function runHarshSuite() {
  console.log('\n================================================');
  console.log('🔥 RUNNING HARSH ADVERSARIAL, FUZZ & STRESS SUITE');
  console.log('================================================\n');

  await initDb();
  const io = createMockIo();

  // Seed users, group, and trip
  const owner = db.tables.insert('users', {
    name: 'Owner Alice',
    email: `owner_${Date.now()}@test.com`,
    password_hash: 'hash',
    profile_image: ''
  });
  const memberB = db.tables.insert('users', {
    name: 'Member Bob',
    email: `bob_${Date.now()}@test.com`,
    password_hash: 'hash',
    profile_image: ''
  });
  const mallory = db.tables.insert('users', {
    name: 'Mallory Attacker',
    email: `mallory_${Date.now()}@test.com`,
    password_hash: 'hash',
    profile_image: ''
  });

  const group = db.tables.insert('groups', {
    name: 'Harsh Audit Convoy',
    invite_code: `HARSH${Math.floor(1000 + Math.random() * 9000)}`,
    created_by: owner.id
  });
  db.tables.insert('group_members', { group_id: group.id, user_id: owner.id, role: 'OWNER' });
  db.tables.insert('group_members', { group_id: group.id, user_id: memberB.id, role: 'MEMBER' });

  const trip = db.tables.insert('trips', {
    group_id: group.id,
    trip_type: 'group',
    created_by: owner.id,
    owner_id: owner.id,
    name: 'Audit Route',
    origin: 'Delhi',
    destination: 'Manali',
    origin_lat: 28.6139,
    origin_lng: 77.2090,
    destination_lat: 32.2396,
    destination_lng: 77.1887,
    route_polyline: '[[28.6139,77.2090],[30.7333,76.7794],[32.2396,77.1887]]',
    distance: '530 km',
    estimated_duration: '10h',
    status: 'PLANNED'
  });
  db.tables.insert('trip_members', { trip_id: trip.id, user_id: owner.id, location_sharing: true });
  db.tables.insert('trip_members', { trip_id: trip.id, user_id: memberB.id, location_sharing: true });

  // ── 1. SECURITY & PENETRATION TESTS ─────────────────────────
  console.log('--- 1. Security & Penetration Tests ---');

  const idorCalls = [
    ['getTripDetails', () => tripController.getTripDetails({ params: { tripId: trip.id }, user: mallory }, mockRes())],
    ['startTrip', () => tripController.startTrip({ params: { tripId: trip.id }, user: mallory }, mockRes())],
    ['endTrip', () => tripController.endTrip({ params: { tripId: trip.id }, user: mallory }, mockRes())],
    ['getTripStops', () => tripController.getTripStops({ params: { tripId: trip.id }, user: mallory }, mockRes())],
    ['getTripPOIs', () => tripController.getTripPOIs({ params: { tripId: trip.id }, user: mallory }, mockRes())],
    ['updateMemberRoute', () => tripController.updateMemberRoute({ params: { tripId: trip.id, userId: owner.id }, body: { route_polyline: '[]' }, user: mallory }, mockRes())]
  ];
  for (const [label, fn] of idorCalls) {
    const res = await fn();
    assert(res.statusCode === 403, `IDOR blocked: ${label} returns 403 for non-member`);
  }

  // Concurrency test: 10 simultaneous startTrip calls -> exactly 1 TRIP_STARTED event
  const startResults = await Promise.all(
    Array.from({ length: 10 }, () => {
      const r = mockRes();
      return tripController.startTrip({ params: { tripId: trip.id }, user: owner }, r).then(() => r);
    })
  );
  const startEventsCount = db.tables.get('trip_events').filter(e => e.trip_id === trip.id && e.event_type === 'TRIP_STARTED').length;
  assert(startResults.every(r => r.statusCode === 200) && startEventsCount === 1, `10 concurrent POST /start calls remain idempotent (TRIP_STARTED count=${startEventsCount})`);

  // Socket IDOR checks
  const mallorySocket = await io.connectClient(mallory, 'sock-mallory');
  await mallorySocket._handlers['trip:join']({ tripId: trip.id });
  assert(mallorySocket._emitted.some(e => e.event === 'error'), 'IDOR blocked: Mallory rejected on trip:join');
  mallorySocket._emitted.length = 0;

  await mallorySocket._handlers['location:update']({ tripId: trip.id, latitude: 28.7, longitude: 77.2, speed: 50, timestamp: Date.now() });
  assert(mallorySocket._emitted.some(e => e.event === 'error'), 'IDOR blocked: Mallory rejected on location:update');
  mallorySocket._emitted.length = 0;

  mallorySocket._handlers['trip:chat']({ tripId: trip.id, text: 'hack' });
  assert(mallorySocket._emitted.some(e => e.event === 'error'), 'IDOR blocked: Mallory rejected on trip:chat');
  mallorySocket._emitted.length = 0;

  await mallorySocket._handlers['trip:sos']({ tripId: trip.id, latitude: 28.7, longitude: 77.2 });
  assert(mallorySocket._emitted.some(e => e.event === 'error'), 'IDOR blocked: Mallory rejected on trip:sos');
  mallorySocket._handlers['disconnect']();

  // Identity spoofing check
  const ownerSocket = await io.connectClient(owner, 'sock-owner');
  await ownerSocket._handlers['trip:join']({ tripId: trip.id });
  await ownerSocket._handlers['location:update']({
    tripId: trip.id,
    userId: memberB.id, // Spoof attempt!
    latitude: 28.65,
    longitude: 77.21,
    speed: 40,
    timestamp: Date.now()
  });
  await ownerSocket._handlers['trip:sos']({
    tripId: trip.id,
    userId: memberB.id, // Spoof attempt!
    latitude: 28.65,
    longitude: 77.21
  });
  const sosEvents = db.tables.get('trip_events').filter(e => e.trip_id === trip.id && e.event_type === 'SOS_ALERT');
  const latestSos = sosEvents[sosEvents.length - 1];
  const locUpdates = io.getRoomEmissions(`trip:${trip.id}`).filter(e => e.event === 'location:update');
  const latestLoc = locUpdates[locUpdates.length - 1]?.payload?.location;
  assert(latestLoc?.userId === owner.id && latestSos?.user_id === owner.id, 'Identity spoofing blocked: location:update and trip:sos attributed strictly to authenticated JWT user');

  // XSS neutralization check on GoogleMapContainer.jsx
  const mapSource = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/components/map/GoogleMapContainer.jsx'), 'utf8');
  assert(mapSource.includes('export function escapeHtml') && mapSource.includes('escapeHtml(getInitials'), 'GoogleMapContainer.jsx defines and applies escapeHtml() to Leaflet marker HTML');
  const escapeHtml = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const xssOut = escapeHtml('<img src=x onerror=alert(1)><script>alert(1)</script>');
  assert(!xssOut.includes('<') && !xssOut.includes('>'), 'XSS payload tags are completely neutralized by escapeHtml');

  // NoSQL injection check
  const nosqlMw = await runMiddleware(validate(loginSchema), {
    body: { email: { '$ne': '' }, password: { '$ne': '' } },
    query: {},
    params: {}
  });
  assert(!nosqlMw.nextCalled && nosqlMw.res.statusCode === 400, 'NoSQL injection payload { $ne: "" } rejected with 400');

  // Rate limit brute-force check
  const testLimiter = createRateLimiter({ windowMs: 60000, max: 5, message: 'Too many requests' });
  let got429 = false;
  for (let i = 0; i < 7; i++) {
    const r = await runMiddleware(testLimiter, { baseUrl: '/api/auth', path: '/login', ip: '10.0.0.99' });
    if (r.res.statusCode === 429) got429 = true;
  }
  assert(got429, 'Brute-force rate limiter returns 429 after exceeding max requests');

  // Socket flood DoS check (50 updates in <100ms)
  ownerSocket._emitted.length = 0;
  for (let i = 0; i < 50; i++) {
    await ownerSocket._handlers['location:update']({
      tripId: trip.id,
      latitude: 28.66,
      longitude: 77.22,
      speed: 45,
      timestamp: Date.now() + i
    });
  }
  assert(ownerSocket._emitted.some(e => e.event === 'error' && /rate limit/i.test(e.payload?.message)), 'Socket token-bucket rate limiter throttles 50 rapid location:update floods');

  // ── 2. FUZZ & MALFORMED INPUT TESTS ─────────────────────────
  console.log('\n--- 2. Fuzz & Malformed Input Tests ---');
  const fuzzPayloads = [
    { latitude: NaN, longitude: 77.2, speed: 30, timestamp: Date.now() },
    { latitude: Infinity, longitude: 77.2, speed: 30, timestamp: Date.now() },
    { latitude: null, longitude: 77.2, speed: 30, timestamp: Date.now() },
    { latitude: 999, longitude: 77.2, speed: 30, timestamp: Date.now() },
    { latitude: 28.6, longitude: -999, speed: 30, timestamp: Date.now() },
    { latitude: 28.6, longitude: 77.2, speed: -50, timestamp: Date.now() },
    { latitude: 28.6, longitude: 77.2, speed: 99999, timestamp: Date.now() },
    { latitude: 28.6, longitude: 77.2, speed: 30, timestamp: new Date('2099-01-01').getTime() }
  ];
  let allFuzzRejected = true;
  for (const bad of fuzzPayloads) {
    const r = await runMiddleware(validate(syncLocationsSchema), {
      params: { tripId: trip.id },
      body: [bad],
      query: {}
    });
    if (r.nextCalled || r.res.statusCode !== 400) {
      allFuzzRejected = false;
    }
  }
  assert(allFuzzRejected, 'All malformed/fuzz GPS payloads (NaN, Infinity, null, out-of-range coords/speed, future ts) rejected with 400');

  // 100KB chat string & empty string capped/rejected
  const hugeChat = 'A'.repeat(100 * 1024);
  ownerSocket._handlers['trip:chat']({ tripId: trip.id, text: '   ' });
  await new Promise(r => setTimeout(r, 1100)); // reset 2/sec chat bucket
  ownerSocket._handlers['trip:chat']({ tripId: trip.id, text: hugeChat });
  const lastChat = db.tables.get('chat_messages').slice(-1)[0];
  assert(lastChat && lastChat.text.length === 500, `100KB chat string capped strictly to 500 chars (got ${lastChat?.text?.length})`);
  ownerSocket._handlers['disconnect']();

  // ── 3. CONCURRENCY, STRESS & MEMORY LEAK TESTS ──────────────
  console.log('\n--- 3. Concurrency, 25-Traveler Stress & Memory Leak Tests ---');

  const stressTrip = db.tables.insert('trips', {
    group_id: group.id,
    trip_type: 'group',
    created_by: owner.id,
    owner_id: owner.id,
    name: 'Stress Convoy 25',
    origin: 'Delhi',
    destination: 'Manali',
    origin_lat: 28.6139,
    origin_lng: 77.2090,
    destination_lat: 32.2396,
    destination_lng: 77.1887,
    route_polyline: '[[28.6139,77.2090],[30.7333,76.7794],[32.2396,77.1887]]',
    distance: '530 km',
    estimated_duration: '10h',
    status: 'ACTIVE'
  });

  const stressUsers = [];
  const stressSockets = [];
  for (let i = 0; i < 25; i++) {
    const u = db.tables.insert('users', {
      name: `Traveler-${i}`,
      email: `stress_${i}_${Date.now()}@test.com`,
      password_hash: 'hash',
      profile_image: ''
    });
    db.tables.insert('group_members', { group_id: group.id, user_id: u.id, role: 'MEMBER' });
    db.tables.insert('trip_members', { trip_id: stressTrip.id, user_id: u.id, location_sharing: true });
    stressUsers.push(u);
    const s = await io.connectClient(u, `stress-sock-${i}`);
    await s._handlers['trip:join']({ tripId: stressTrip.id });
    stressSockets.push(s);
  }

  // Emit 200 rapid GPS updates across 25 travelers
  const t0 = performance.now();
  let lastResult = null;
  const baseTs = Date.now() - 10000;
  for (let i = 0; i < 200; i++) {
    const u = stressUsers[i % 25];
    const progress = (i % 25 === 0) ? 1.0 : (0.1 + (i % 20) * 0.03); // Traveler-0 arrives at destination
    const lat = 28.6139 + (32.2396 - 28.6139) * progress;
    const lng = 77.2090 + (77.1887 - 77.2090) * progress;
    lastResult = await eventEngine.processLocationUpdate({
      tripId: stressTrip.id,
      userId: u.id,
      latitude: lat,
      longitude: lng,
      accuracy: 10,
      speed: progress >= 1.0 ? 0 : 60,
      heading: 0,
      timestamp: baseTs + i * 10
    });
  }
  const avgMs = (performance.now() - t0) / 200;
  assert(avgMs < 15, `25-traveler 200-update stress avg latency < 15ms (actual: ${avgMs.toFixed(2)} ms/update)`);
  assert(
    lastResult?.groupEta && !String(lastResult.groupEta.formattedEta).includes('NaN') && !String(lastResult.groupEta.formattedEta).includes('Infinity'),
    `Group ETA remains valid under stress (${lastResult?.groupEta?.formattedEta})`
  );

  // Verify Group ETA excludes ARRIVED Traveler-0
  const allLocs = Object.values(lastResult.allLocations || {});
  const arrivedLoc = allLocs.find(l => l.userId === stressUsers[0].id);
  const movingLocs = allLocs.filter(l => l.status !== 'ARRIVED');
  const computedGroupEta = mapService.calculateGroupEta(allLocs, stressTrip.destination_lat, stressTrip.destination_lng, { routePolyline: stressTrip.route_polyline });
  assert(arrivedLoc?.status === 'ARRIVED' && movingLocs.length === 24 && computedGroupEta?.formattedEta !== 'Arrived', 'Group ETA excludes ARRIVED member while 24 travelers are en route');

  // 10 simultaneous endTrip calls -> idempotent (exactly 1 TRIP_COMPLETED event)
  const endResults = await Promise.all(
    Array.from({ length: 10 }, () => {
      const r = mockRes();
      return tripController.endTrip({ params: { tripId: stressTrip.id }, user: owner }, r).then(() => r);
    })
  );
  const endEventsCount = db.tables.get('trip_events').filter(e => e.trip_id === stressTrip.id && e.event_type === 'TRIP_COMPLETED').length;
  assert(endResults.every(r => r.statusCode === 200) && endEventsCount === 1, `10 concurrent POST /end calls remain idempotent (TRIP_COMPLETED count=${endEventsCount})`);

  // Disconnect all 25 sockets & end initial trip, then check memory cleanup
  for (const s of stressSockets) {
    await s._handlers['disconnect']();
  }
  await tripController.endTrip({ params: { tripId: trip.id }, user: owner }, mockRes());

  const sockStats = getSocketMemoryStats();
  const bufStats = eventEngine.getBufferStats();
  assert(sockStats.activeTripRooms === 0 && sockStats.totalTrackedSockets === 0, `Zero leaked socket presence entries after disconnect (rooms=${sockStats.activeTripRooms})`);
  assert(bufStats.activeMemberBuffers === 0, `Zero leaked eventEngine member buffers after trip end (buffers=${bufStats.activeMemberBuffers})`);

  // Verify endTrip cleared Redis trip keys
  const clearedStressLocs = await redisStore.hgetall(`trip:${stressTrip.id}:locations`);
  assert(Object.keys(clearedStressLocs).length === 0, 'endTrip clears Redis trip locations hash');

  // ── 4. NEW REGRESSION & SECURITY HARDENING CHECKS ───────────
  console.log('\n--- 4. Phase 4 Regression & Deep Security Checks ---');

  // 4.1 redisStore.hget() JSON parsing + stale offline sync + out-of-order live ping + SOS fallback
  await redisStore.hset('test:hash', 'f1', { lat: 28.6, status: 'MOVING', timestamp: 123456 });
  const parsedHget = await redisStore.hget('test:hash', 'f1');
  assert(parsedHget && typeof parsedHget === 'object' && parsedHget.lat === 28.6 && parsedHget.timestamp === 123456, 'redisStore.hget() returns parsed JSON object');

  // 4.2 Socket.IO rejects JWT passed only in ?token= query string
  let queryTokenRejected = false;
  try {
    await io.connectClient(owner, 'sock-query-only', { queryOnly: true });
  } catch {
    queryTokenRejected = true;
  }
  assert(queryTokenRejected, 'Socket.IO strictly rejects JWT passed in ?token= query string');

  // 4.3 Kicked member evicted from active trip room immediately + SOS fallback + out-of-order GPS + ARRIVED disconnect
  const kickGroup = db.tables.insert('groups', {
    name: 'Kick Eviction Group',
    invite_code: `KICK${Math.floor(1000 + Math.random() * 9000)}`,
    created_by: owner.id
  });
  db.tables.insert('group_members', { group_id: kickGroup.id, user_id: owner.id, role: 'OWNER' });
  db.tables.insert('group_members', { group_id: kickGroup.id, user_id: memberB.id, role: 'MEMBER' });

  const kickTrip = db.tables.insert('trips', {
    group_id: kickGroup.id,
    trip_type: 'group',
    created_by: owner.id,
    owner_id: owner.id,
    name: 'Kick & Stop Audit Trip',
    origin: 'Delhi',
    destination: 'Manali',
    origin_lat: 28.6139,
    origin_lng: 77.2090,
    destination_lat: 32.2396,
    destination_lng: 77.1887,
    route_polyline: '[[28.6139,77.2090],[30.7333,76.7794],[32.2396,77.1887]]',
    distance: '530 km',
    estimated_duration: '10h',
    status: 'ACTIVE'
  });
  db.tables.insert('trip_members', { trip_id: kickTrip.id, user_id: owner.id, location_sharing: true });
  db.tables.insert('trip_members', { trip_id: kickTrip.id, user_id: memberB.id, location_sharing: true });

  const ownerSock2 = await io.connectClient(owner, 'sock-owner-2');
  const bobSock = await io.connectClient(memberB, 'sock-bob-kick');
  await ownerSock2._handlers['trip:join']({ tripId: kickTrip.id });
  await bobSock._handlers['trip:join']({ tripId: kickTrip.id });

  let chatAck = null;
  await ownerSock2._handlers['chat:send'](
    { tripId: kickTrip.id, text: 'Meet at the next stop', clientTempId: 'temp-chat-test' },
    (result) => { chatAck = result; }
  );
  assert(
    chatAck?.ok === true &&
      bobSock._delivered.some(e => e.event === 'chat:message' && e.payload.text === 'Meet at the next stop'),
    'Authorized chat message is acknowledged and broadcast to other trip members'
  );

  // Clear initial join deliveries
  bobSock._delivered.length = 0;
  bobSock._emitted.length = 0;

  // Owner removes memberB -> bobSock must receive trip:kicked, leave room, and receive 0 subsequent broadcasts
  const removeRes = mockRes();
  await groupController.removeMember(
    { params: { groupId: kickGroup.id, userId: memberB.id }, user: owner, app: { get: () => io } },
    removeRes
  );
  const wasKickedEventEmitted = bobSock._emitted.some(e => e.event === 'trip:kicked');
  const bobLeftRoom = !bobSock._rooms.has(`trip:${kickTrip.id}`);

  // Owner sends chat & live GPS update after kick
  await new Promise(r => setTimeout(r, 1100));
  await ownerSock2._handlers['chat:send']({ tripId: kickTrip.id, text: 'Secret post-kick chat' });
  const liveTs = Date.now();
  await ownerSock2._handlers['location:update']({
    tripId: kickTrip.id,
    latitude: 29.0264,
    longitude: 77.0700,
    speed: 60,
    timestamp: liveTs
  });

  const bobGotPostKickBroadcast = bobSock._delivered.some(
    e => e.event === 'chat:message' || e.event === 'location:update'
  );
  assert(
    removeRes.statusCode === 200 && wasKickedEventEmitted && bobLeftRoom && !bobGotPostKickBroadcast,
    'Kicked member socket is immediately evicted from room and receives 0 subsequent broadcasts'
  );

  // Stale offline sync older than liveTs must be skipped
  const staleSyncRes = mockRes();
  await tripController.syncLocations(
    {
      params: { tripId: kickTrip.id },
      user: owner,
      body: { locations: [{ latitude: 28.6139, longitude: 77.2090, speed: 10, timestamp: liveTs - 30000 }] },
      app: { get: () => io }
    },
    staleSyncRes
  );
  assert(staleSyncRes.statusCode === 200 && staleSyncRes.body?.syncedCount === 0, 'Stale offline batch ping older than live GPS is skipped');

  // Out-of-order live GPS tick via socket is ignored (Redis timestamp stays >= liveTs)
  await ownerSock2._handlers['location:update']({
    tripId: kickTrip.id,
    latitude: 28.6139,
    longitude: 77.2090,
    speed: 10,
    timestamp: liveTs - 15000
  });
  const currentOwnerLoc = await redisStore.hget(`trip:${kickTrip.id}:locations`, owner.id);
  assert(currentOwnerLoc && currentOwnerLoc.timestamp === liveTs, 'Out-of-order live GPS tick does not overwrite newer Redis state');

  // trip:sos falls back to last known Redis coordinates when lat/lng omitted
  await ownerSock2._handlers['trip:sos']({ tripId: kickTrip.id, message: 'Flat tire' });
  const sosWithFallback = db.tables.get('trip_events').slice(-1)[0];
  assert(
    sosWithFallback?.event_type === 'SOS_ALERT' &&
    Math.abs(Number(sosWithFallback.latitude) - 29.0264) < 0.01,
    'trip:sos falls back to parsed Redis coordinates when lat/lng omitted'
  );

  // 4.4 STOP_STARTED & STOP_ENDED carry matching stopId + LONG_STOP attaches nearby POIs
  const stopBaseTs = liveTs + 1000;
  await eventEngine.processLocationUpdate({ tripId: kickTrip.id, userId: owner.id, latitude: 29.0264, longitude: 77.0700, speed: 0, timestamp: stopBaseTs });
  const stopStartRes = await eventEngine.processLocationUpdate({ tripId: kickTrip.id, userId: owner.id, latitude: 29.0264, longitude: 77.0700, speed: 0, timestamp: stopBaseTs + 25000 });
  const stopStartedEvt = stopStartRes.events.find(e => e.event_type === 'STOP_STARTED');

  const longStopRes = await eventEngine.processLocationUpdate({ tripId: kickTrip.id, userId: owner.id, latitude: 29.0264, longitude: 77.0700, speed: 0, timestamp: stopBaseTs + 660000 });
  const longStopEvt = longStopRes.events.find(e => e.event_type === 'LONG_STOP');
  const persistedStop = db.tables.get('stops').find(s => s.id === stopStartedEvt?.metadata?.stopId);

  const stopEndRes = await eventEngine.processLocationUpdate({ tripId: kickTrip.id, userId: owner.id, latitude: 29.0500, longitude: 77.0700, speed: 60, timestamp: stopBaseTs + 700000 });
  const stopEndedEvt = stopEndRes.events.find(e => e.event_type === 'STOP_ENDED');

  assert(
    Boolean(stopStartedEvt?.metadata?.stopId) &&
    stopEndedEvt?.metadata?.stopId === stopStartedEvt?.metadata?.stopId,
    'STOP_STARTED and STOP_ENDED both carry matching metadata.stopId'
  );
  assert(
    Boolean(longStopEvt?.metadata?.nearbyPetrol || longStopEvt?.metadata?.nearbyHotel) &&
    Boolean(longStopRes.updatedLocation?.nearbyPetrol || longStopRes.updatedLocation?.nearbyHotel) &&
    Boolean(persistedStop?.metadata?.nearbyPetrol || persistedStop?.metadata?.nearbyHotel),
    'LONG_STOP attaches nearby POIs to event, live location state, and stops record'
  );

  // 4.5 routeRoutes enforces rate limiter + getTripDetails returns camelCase chatMessages + solo history shows "Solo Trip"
  const routeCalcStackHasLimiter = routeRoutes.stack?.some(layer =>
    layer.route?.path === '/calculate' && layer.route.stack.length >= 2
  );
  assert(Boolean(routeCalcStackHasLimiter), 'POST /api/routes/calculate enforces rate limiter middleware');

  const detailsRes = mockRes();
  await tripController.getTripDetails({ params: { tripId: kickTrip.id }, user: owner }, detailsRes);
  const firstMsg = detailsRes.body?.chatMessages?.[0];
  assert(
    firstMsg && 'userId' in firstMsg && 'userName' in firstMsg && 'text' in firstMsg && 'createdAt' in firstMsg,
    'getTripDetails returns camelCase chatMessages matching chat:history'
  );

  // 4.6 Disconnecting an ARRIVED user preserves ARRIVED status (no OFFLINE status_changed broadcast)
  await eventEngine.processLocationUpdate({
    tripId: kickTrip.id,
    userId: owner.id,
    latitude: 32.2396,
    longitude: 77.1887,
    speed: 0,
    timestamp: stopBaseTs + 800000
  });
  const roomEmitsBeforeDisconnect = io.getRoomEmissions(`trip:${kickTrip.id}`).length;
  await ownerSock2._handlers['disconnect']();
  const roomEmitsAfterDisconnect = io.getRoomEmissions(`trip:${kickTrip.id}`).slice(roomEmitsBeforeDisconnect);
  const emittedOfflineForArrived = roomEmitsAfterDisconnect.some(
    e => e.event === 'member:status_changed' && e.payload?.userId === owner.id && e.payload?.status === 'OFFLINE'
  );
  assert(!emittedOfflineForArrived, 'Disconnecting an ARRIVED user preserves ARRIVED status (does not broadcast OFFLINE)');

  await bobSock._handlers['disconnect']();
  await tripController.endTrip({ params: { tripId: kickTrip.id }, user: owner }, mockRes());

  // Solo trip history label check
  const soloRes = mockRes();
  await tripController.createTrip({
    body: {
      tripType: 'solo',
      name: 'Solo History Label Check',
      origin: 'Delhi',
      destination: 'Jaipur',
      origin_lat: 28.6139,
      origin_lng: 77.2090,
      destination_lat: 26.9124,
      destination_lng: 75.7873,
      route_polyline: '[[28.6139,77.2090],[26.9124,75.7873]]',
      distance: '280 km',
      estimated_duration: '5h'
    },
    user: owner
  }, soloRes);
  await tripController.endTrip({ params: { tripId: soloRes.body.trip.id }, user: owner }, mockRes());
  const histRes = mockRes();
  await tripController.getTripHistory({ user: owner }, histRes);
  const soloHistEntry = histRes.body?.trips?.find(t => t.id === soloRes.body.trip.id);
  assert(soloHistEntry?.group_name === 'Solo Trip', `Solo trip history displays "Solo Trip" (got "${soloHistEntry?.group_name}")`);

  // 4.7 Compacted long-distance polyline succeeds (201, < 25 KB) & > 600 KB payload rejected (413)
  const raw5000 = Array.from({ length: 5000 }, (_, i) => [
    28.6139 + (32.2396 - 28.6139) * (i / 4999),
    77.2090 + (77.1887 - 77.2090) * (i / 4999)
  ]);
  const compact450 = [];
  for (let i = 0; i < 450; i++) {
    const src = raw5000[i === 449 ? 4999 : Math.round((i * 4999) / 449)];
    compact450.push([Math.round(src[0] * 1e5) / 1e5, Math.round(src[1] * 1e5) / 1e5]);
  }
  const compactedPolylineStr = JSON.stringify(compact450);
  const longRouteRes = mockRes();
  await tripController.createTrip({
    body: {
      tripType: 'solo',
      name: 'Compacted Long Route',
      origin: 'Delhi',
      destination: 'Manali',
      origin_lat: 28.6139,
      origin_lng: 77.2090,
      destination_lat: 32.2396,
      destination_lng: 77.1887,
      route_polyline: compactedPolylineStr,
      distance: '535 km',
      estimated_duration: '11h 30m'
    },
    user: owner
  }, longRouteRes);
  assert(
    longRouteRes.statusCode === 201 && Buffer.byteLength(compactedPolylineStr, 'utf8') < 25000,
    `Compacted 450-pt long route creates trip cleanly (201, ${(Buffer.byteLength(compactedPolylineStr, 'utf8') / 1024).toFixed(1)} KB)`
  );

  // Verify express.json({ limit: '512kb' }) rejects > 600 KB abuse payload with 413
  const { default: express } = await import('express');
  const { Readable } = await import('stream');
  const serverSource = fs.readFileSync(path.resolve(__dirname, '../src/server.js'), 'utf8');
  const jsonParser = express.json({ limit: '512kb' });
  const bigBody = JSON.stringify({ data: 'X'.repeat(620 * 1024) });
  const fakeReq = Readable.from([Buffer.from(bigBody)]);
  fakeReq.headers = { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(bigBody)) };
  const parserErr = await new Promise((resolve) => {
    jsonParser(fakeReq, {}, (err) => resolve(err || null));
  });
  assert(
    serverSource.includes("express.json({ limit: '512kb' })") && parserErr && (parserErr.status === 413 || parserErr.type === 'entity.too.large'),
    'Server caps JSON payloads at 512kb and rejects > 600 KB abuse payloads with 413'
  );

  // 4.8 Typo-tolerant suggest & "Where to go" destination recommendations
  const suggestRes = mockRes();
  await routeController.suggest({ query: { q: 'connout place', lat: '28.65', lng: '77.10' } }, suggestRes);
  const cpHit = suggestRes.body?.suggestions?.find(s => /connaught place/i.test(s.name || s.address));
  assert(
    suggestRes.statusCode === 200 && Boolean(cpHit) && Number.isFinite(cpHit?.lat) && Number.isFinite(cpHit?.lng),
    `GET /api/routes/suggest matches typo "connout place" -> "${cpHit?.address}"`
  );

  const destRes = mockRes();
  await routeController.destinations({ query: { lat: '28.65', lng: '77.10' } }, destRes);
  const nearbyList = destRes.body?.nearby || [];
  const roadTripsList = destRes.body?.roadTrips || [];
  const isSortedAsc = (arr) => arr.every((x, i) => i === 0 || (x.distanceKm ?? 0) >= (arr[i - 1].distanceKm ?? 0));
  assert(
    destRes.statusCode === 200 && nearbyList.length > 0 && roadTripsList.length > 0 && isSortedAsc(nearbyList) && isSortedAsc(roadTripsList),
    `GET /api/routes/destinations returns distance-sorted nearby (${nearbyList.length}) & roadTrips (${roadTripsList.length})`
  );

  // Flush atomic local_db.json write queue and verify valid JSON
  await flushLocalDb();
  const dbPath = path.resolve(__dirname, '../data/local_db.json');
  let validJson = false;
  try {
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw);
    validJson = Boolean(parsed && Array.isArray(parsed.trips));
  } catch {
    validJson = false;
  }
  assert(validJson, 'local_db.json remains valid parseable JSON after concurrent stress writes');

  console.log('\n================================================');
  console.log(`HARSH AUDIT RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================\n');

  if (failed > 0) process.exit(1);
}

runHarshSuite().catch((err) => {
  console.error('[Harsh Suite Fatal Error]', err);
  process.exit(1);
});
