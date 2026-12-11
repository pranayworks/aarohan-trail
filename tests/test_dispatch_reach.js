// Unit test (no database): checks that dispatch reaches nearby captains in the awkward cases.
// Run: node tests/test_dispatch_reach.js
const Module = require('module');
const assert = require('assert');

const now = Date.now();
const mk = (id, lat, lng, agoSec, extra = {}) => ({
  id, userId: 'u-' + id, approvalStatus: 'APPROVED', availability: 'ONLINE', commissionDebtMWK: 0, rating: 5, tripsCompleted: 0,
  currentLat: lat, currentLng: lng, currentHeading: 0, lastLocationAt: lat == null ? null : new Date(now - agoSec * 1000),
  user: { id: 'u-' + id, name: id, phone: '' }, vehicle: { type: 'MOTO', plateNumber: id }, ...extra
});
const P = { lat: -13.9626, lng: 33.7741 };
let drivers = [];
let tripRow;
const created = [];
const prismaStub = {
  driver: { findMany: async ({ where }) => drivers.filter((d) => {
    if (where.currentLat === null) return d.currentLat == null;
    if (d.currentLat == null) return false;
    return d.currentLat >= where.currentLat.gte && d.currentLat <= where.currentLat.lte &&
      d.currentLng >= where.currentLng.gte && d.currentLng <= where.currentLng.lte &&
      d.lastLocationAt >= where.lastLocationAt.gte;
  }) },
  trip: { findUnique: async () => tripRow, findMany: async () => [], updateMany: async () => ({}), update: async (a) => { created.push(['trip.update', a.data.status]); return {}; } },
  tripOffer: { findMany: async () => [], create: async ({ data }) => { created.push(['offer', data.driverId]); return { id: 'o' + created.length, ...data }; } },
  tripStatusHistory: { create: async () => ({}) }
};
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (/lib\/prisma$/.test(req)) return prismaStub;
  if (/pushNotification$/.test(req)) return { sendPushToUser: async () => {} };
  return orig.call(this, req, ...rest);
};
process.env.NODE_ENV = 'production';
const dispatch = require('../services/dispatch');

(async () => {
  // 1. Map listing (default) ignores a driver whose last GPS is 10 minutes old
  drivers = [mk('fresh', P.lat + 0.0005, P.lng, 20), mk('old', P.lat + 0.0002, P.lng, 600)];
  let r = await dispatch.findNearbyDrivers(P.lat, P.lng, 'MOTO', 30);
  assert.deepStrictEqual(r.map((d) => d.driverId), ['fresh'], 'map listing keeps the fresh-GPS rule');

  // 2. Offers include the 10-minute-old driver, but after the fresh one even though the old one is closer
  r = await dispatch.findNearbyDrivers(P.lat, P.lng, 'MOTO', 30, { includeStale: true });
  assert.deepStrictEqual(r.map((d) => d.driverId), ['fresh', 'old'], 'fresh first, then stale');
  assert.strictEqual(r[1].staleLocation, true);

  // 3. A captain who is online but never sent a position is tried last
  drivers.push(mk('nolocation', null, null, 0));
  r = await dispatch.findNearbyDrivers(P.lat, P.lng, 'MOTO', 30, { includeStale: true, includeUnlocated: true });
  assert.deepStrictEqual(r.map((d) => d.driverId), ['fresh', 'old', 'nolocation']);

  // 4. A captain 40 minutes stale is still reached by an offer
  drivers = [mk('sleepy', P.lat, P.lng + 0.001, 40 * 60)];
  r = await dispatch.findNearbyDrivers(P.lat, P.lng, 'MOTO', 30, { includeStale: true });
  assert.strictEqual(r.length, 1);

  // 5. startDispatch offers the only (stale) captain instead of failing
  tripRow = { id: 't1', status: 'REQUESTED', driverId: null, tier: 'MOTO', pickupLat: P.lat, pickupLng: P.lng, riderId: 'r1', offers: [], createdAt: new Date(), serviceType: 'RIDE', rider: { id: 'r1', name: 'Rider', phone: '1' } };
  await dispatch.startDispatch('t1');
  assert.ok(created.some((c) => c[0] === 'offer' && c[1] === 'sleepy'), 'stale captain got the offer');
  dispatch.clearAllOfferTimers();

  // 6. A captain who missed the first offer gets a second one; a captain who declined does not
  created.length = 0;
  tripRow.offers = [{ driverId: 'sleepy', status: 'EXPIRED' }];
  await dispatch.startDispatch('t1');
  assert.ok(created.some((c) => c[0] === 'offer' && c[1] === 'sleepy'), 'second chance after an expired offer');
  dispatch.clearAllOfferTimers();
  created.length = 0;
  tripRow.offers = [{ driverId: 'sleepy', status: 'REJECTED' }];
  await dispatch.startDispatch('t1');
  assert.ok(!created.some((c) => c[0] === 'offer'), 'no re-offer after Decline');
  assert.ok(!created.some((c) => c[1] === 'NO_DRIVERS'), 'a new request keeps searching instead of failing at once');
  dispatch.clearAllOfferTimers();

  // 7. An old request with nobody left is marked NO_DRIVERS
  created.length = 0;
  tripRow.createdAt = new Date(now - 5 * 60 * 1000);
  await dispatch.startDispatch('t1');
  assert.ok(created.some((c) => c[1] === 'NO_DRIVERS'), 'gives up after the search window');
  dispatch.clearAllOfferTimers();
  console.log('dispatch reach: all checks passed');
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
