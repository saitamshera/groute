import 'dotenv/config';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-security-secret-key-123';
process.env.NODE_ENV = 'test';

const { default: db, initDb } = await import('../src/models/db.js');
const { authenticateToken, generateToken } = await import('../src/middleware/auth.js');
const { validate } = await import('../src/middleware/validate.js');
const { updateProfileSchema } = await import('../src/controllers/authController.js');
const { default: authController } = await import('../src/controllers/authController.js');
const { default: groupController } = await import('../src/controllers/groupController.js');
const { default: tripController } = await import('../src/controllers/tripController.js');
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

async function run() {
  console.log('\n================================================');
  console.log('🔐 RUNNING SECURITY & HARDENING VERIFICATION SUITE');
  console.log('================================================\n');

  await initDb();

  // Setup User A (Victim) and User B (Attacker)
  const userA = db.tables.insert('users', { name: 'Alice', email: 'alice@sec.test', password_hash: 'h' });
  const userB = db.tables.insert('users', { name: 'Mallory', email: 'mallory@sec.test', password_hash: 'h' });
  const tokenA = generateToken(userA);

  // User A creates Group A
  const createGrpRes = mockRes();
  await groupController.createGroup({ body: { name: 'Secret Trip' }, user: userA }, createGrpRes);
  const groupA = createGrpRes.body.group;

  assert(
    typeof groupA.invite_code === 'string' && groupA.invite_code.length >= 9,
    `Invite code has strong entropy (${groupA.invite_code})`
  );

  // User A creates Trip A
  const tripA = db.tables.insert('trips', {
    group_id: groupA.id,
    name: 'Alice Secret Route',
    origin: 'Home',
    destination: 'Cabin',
    origin_lat: 28.6,
    origin_lng: 77.2,
    destination_lat: 32.2,
    destination_lng: 77.1,
    status: 'ACTIVE'
  });
  db.tables.insert('trip_members', { trip_id: tripA.id, user_id: userA.id, location_sharing: true });
  db.tables.insert('stops', { trip_id: tripA.id, user_id: userA.id, location_name: 'Secret Stop', started_at: new Date().toISOString() });
  db.tables.insert('trip_events', { trip_id: tripA.id, user_id: userA.id, event_type: 'TRIP_STARTED', created_at: new Date().toISOString() });

  // 1. IDOR Tests: User B tries to access User A's trip endpoints
  for (const [name, fn] of [
    ['getTripDetails', tripController.getTripDetails],
    ['getTripTimeline', tripController.getTripTimeline],
    ['getTripStops', tripController.getTripStops],
    ['getTripLocations', tripController.getTripLocations],
    ['getTripLocationHistory', tripController.getTripLocationHistory],
    ['getTripPOIs', tripController.getTripPOIs]
  ]) {
    const res = mockRes();
    await fn({ params: { tripId: tripA.id }, user: userB }, res);
    assert(res.statusCode === 403, `IDOR blocked: ${name} returns 403 for non-member`);
  }

  // 2. Cross-tenant leak check on getRecommendedTrips
  const recRes = mockRes();
  await tripController.getRecommendedTrips({ user: userB }, recRes);
  const leaked = (recRes.body?.recommendations || []).some(r => r.id === tripA.id);
  assert(!leaked, 'getRecommendedTrips does not leak other users private trips');

  // 3. Group IDOR checks
  const grpRes = mockRes();
  await groupController.getGroupDetails({ params: { groupId: groupA.id }, user: userB }, grpRes);
  assert(grpRes.statusCode === 403, 'Group details blocked (403) for non-member');

  const rmRes = mockRes();
  await groupController.removeMember({ params: { groupId: groupA.id, userId: userA.id }, user: userB }, rmRes);
  assert(rmRes.statusCode === 403, 'Remove member blocked (403) for non-owner');

  // 4. JWT Query String Rejection & Tampered Token
  const qAuth = await runMiddleware(authenticateToken, { headers: {}, query: { token: tokenA } });
  assert(!qAuth.nextCalled && qAuth.res.statusCode === 401, 'JWT in ?token= query string is rejected (401)');

  const badAuth = await runMiddleware(authenticateToken, { headers: { authorization: 'Bearer invalid.jwt.token' }, query: {} });
  assert(!badAuth.nextCalled && badAuth.res.statusCode === 403, 'Tampered JWT is rejected (403)');

  // 5. Profile & Route Input Validation (XSS / Malformed inputs)
  const xssProfile = await runMiddleware(validate(updateProfileSchema), {
    body: { name: 'Mallory', profile_image: 'javascript:alert(1)' },
    params: {},
    query: {}
  });
  assert(!xssProfile.nextCalled && xssProfile.res.statusCode === 400, 'Blocks javascript: URI in profile_image (400)');

  const emptyName = await runMiddleware(validate(updateProfileSchema), {
    body: { name: ' ' },
    params: {},
    query: {}
  });
  assert(!emptyName.nextCalled && emptyName.res.statusCode === 400, 'Blocks whitespace-only profile name (400)');

  const badPolylineRes = mockRes();
  await tripController.updateMemberRoute({
    params: { tripId: tripA.id, userId: userA.id },
    body: { route_polyline: '{not-valid-json' },
    user: userA
  }, badPolylineRes);
  assert(badPolylineRes.statusCode === 400, 'Rejects malformed route_polyline JSON (400)');

  const futureSyncRes = mockRes();
  await tripController.syncLocations({
    params: { tripId: tripA.id },
    body: [{ latitude: 28.6, longitude: 77.2, timestamp: Date.now() + 3600_000 }],
    user: userA
  }, futureSyncRes);
  assert(futureSyncRes.statusCode === 400, 'Rejects future timestamp in syncLocations (400)');

  // 6. Socket.IO Authorization: Kicked member cannot chat or send location
  let connectionHandler = null;
  const mockIo = {
    use: () => {},
    on: (ev, cb) => { if (ev === 'connection') connectionHandler = cb; },
    to: () => ({ emit: () => {} })
  };
  setupSockets(mockIo);

  // Add User B to Group A, join Trip A, then kick User B
  db.tables.insert('group_members', { group_id: groupA.id, user_id: userB.id, role: 'MEMBER' });
  const emittedB = [];
  const mockSocketB = {
    id: 'sock-b',
    user: userB,
    join: () => {},
    leave: () => {},
    to: () => ({ emit: () => {} }),
    emit: (ev, p) => emittedB.push({ ev, p }),
    on: (ev, cb) => { mockSocketB._h[ev] = cb; },
    _h: {}
  };
  connectionHandler(mockSocketB);
  await mockSocketB._h['join_trip']({ tripId: tripA.id });

  // Kick User B from group_members
  db.tables.delete('group_members', m => m.group_id === groupA.id && m.user_id === userB.id);
  const chatCountBefore = db.tables.get('chat_messages').length;
  let rejectedChatAck = null;
  mockSocketB._h['chat:send'](
    { tripId: tripA.id, text: 'I was kicked!' },
    (result) => { rejectedChatAck = result; }
  );
  const chatCountAfter = db.tables.get('chat_messages').length;
  assert(
    chatCountAfter === chatCountBefore && rejectedChatAck?.ok === false,
    'Kicked user cannot send chat:send messages and receives a rejection acknowledgement'
  );

  await mockSocketB._h['location:update']({ tripId: tripA.id, latitude: 28.6, longitude: 77.2, timestamp: Date.now() });
  const unauthErr = emittedB.find(e => e.ev === 'error' && e.p?.message?.includes('Unauthorized'));
  assert(Boolean(unauthErr), 'Kicked user location:update is rejected with Unauthorized error');

  console.log('\n================================================');
  console.log(`RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================\n');

  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('Fatal error in verify-security-and-hardening:', err);
  process.exit(1);
});
