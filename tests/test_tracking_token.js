// Share-my-trip link: signed token checks (no database). Run: node tests/test_tracking_token.js
const Module = require('module'); const assert = require('assert');
const orig = Module._load;
Module._load = function (r, ...a) { if (/lib\/prisma$/.test(r)) return {}; if (/middleware\/auth$/.test(r)) return { requireAuth: (q, s, n) => n() }; return orig.call(this, r, ...a); };
process.env.JWT_SECRET = 'x'.repeat(40);
const { makeToken, readToken } = require('../routes/tracking')._test;
const id = '3f2b1c0e-1111-4222-8333-444455556666';
const tok = makeToken(id);
assert.strictEqual(readToken(tok), id, 'valid token reads back');
assert.strictEqual(readToken(tok.slice(0, -1) + (tok.endsWith('A') ? 'B' : 'A')), null, 'a changed signature is refused');
assert.strictEqual(readToken(makeToken('3f2b1c0e-1111-4222-8333-444455556667').split('.')[0] + '.' + tok.split('.')[1]), null, 'a signature cannot be moved to another trip');
assert.strictEqual(readToken('garbage'), null);
assert.strictEqual(readToken(''), null);
console.log('tracking token: all checks passed');

// HTTP check with a stubbed database
(async () => {
  const express = require('express'); const http = require('http');
  const trips = { [id]: { status: 'IN_TRANSIT', serviceType: 'RIDE', pickupAddress: 'A', dropoffAddress: 'B', pickupLat: 1, pickupLng: 2, dropoffLat: 3, dropoffLng: 4, updatedAt: new Date(), tier: 'MOTO',
    driver: { currentLat: -13.96, currentLng: 33.77, lastLocationAt: new Date(), user: { name: 'John Banda' }, vehicle: { makeModel: 'Honda', color: 'Red', plateNumber: 'LL 1' } } } };
  Module._load = function (r, ...a) { if (/lib\/prisma$/.test(r)) return { trip: { findUnique: async ({ where }) => trips[where.id] || null } }; if (/middleware\/auth$/.test(r)) return { requireAuth: (q, s, n) => n() }; return orig.call(this, r, ...a); };
  delete require.cache[require.resolve('../routes/tracking')];
  const router = require('../routes/tracking');
  const app = express(); app.use('/api', router); app.use(router);
  const srv = http.createServer(app).listen(0);
  const get = (path) => new Promise((ok) => http.get({ port: srv.address().port, path }, (r) => { let b = ''; r.on('data', (c) => b += c); r.on('end', () => ok({ code: r.statusCode, body: b })); }));
  const good = await get('/api/track/' + makeToken(id) + '/data');
  const j = JSON.parse(good.body);
  assert.strictEqual(good.code, 200); assert.strictEqual(j.captain, 'John', 'first name only'); assert.ok(j.position);
  assert.ok(!/phone|pin|fare/i.test(good.body), 'no phone, PIN or fare in the public data');
  assert.strictEqual((await get('/api/track/' + makeToken('aaaaaaaa-1111-4222-8333-444455556666') + '/data')).code, 404);
  trips[id].status = 'COMPLETED'; trips[id].updatedAt = new Date(Date.now() - 3 * 3600 * 1000);
  assert.strictEqual((await get('/api/track/' + makeToken(id) + '/data')).code, 410, 'link stops 2 hours after the trip ends');
  assert.strictEqual((await get('/track/' + makeToken(id))).code, 200);
  console.log('tracking http: all checks passed'); srv.close(); process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
