'use strict';
// Who gets a ride offer, by distance. Real dispatch code, with a pretend database that applies the same filters
// (online, approved, vehicle type, fresh position, inside the search box). Moves the pickup around to prove it.
const fs = require('fs'), path = require('path');
let passed = 0, total = 0;
const report = (n, ok, d = '') => { total++; if (ok) { passed++; console.log(`✅ [PASS] ${n}`); } else console.log(`❌ [FAIL] ${n}${d ? '  ::  ' + d : ''}`); };

process.env.NODE_ENV = 'test'; delete process.env.DISPATCH_RADIUS_KM; delete process.env.DISPATCH_FIRST_RING_KM;
const PICK = { lat: -13.9626, lng: 33.7741 }; // Lilongwe centre
// one degree of latitude is about 111 km, so these offsets give known distances
const north = (km) => PICK.lat + km / 111.0;
const now = Date.now();
const mk = (id, km, type = 'MOTO', o = {}) => ({
  id, userId: 'u' + id, approvalStatus: 'APPROVED', availability: 'ONLINE', commissionDebtMWK: 0,
  currentLat: north(km), currentLng: PICK.lng, lastLocationAt: new Date(now - (o.ageSec || 5) * 1000),
  rating: 4.8, tripsCompleted: 10, user: { id: 'u' + id, name: 'Captain ' + id, phone: '+265', status: 'ACTIVE' },
  vehicle: { type, plateNumber: 'LL' + id, makeModel: 'x' }, ...o.over
});
let DRIVERS = [];
const inRange = (v, c) => (c.gte === undefined || v >= c.gte) && (c.lte === undefined || v <= c.lte);
const fakePrisma = new Proxy({}, { get: (_, k) => k === 'driver' ? {
  findMany: async ({ where }) => DRIVERS.filter((d) => {
    if (where.approvalStatus && d.approvalStatus !== where.approvalStatus) return false;
    if (where.availability && d.availability !== where.availability) return false;
    if (where.commissionDebtMWK && !(d.commissionDebtMWK < where.commissionDebtMWK.lt)) return false;
    if (where.vehicle && d.vehicle.type !== where.vehicle.type) return false;
    if (where.user && d.user.status !== where.user.status) return false;
    if (where.currentLat === null) return d.currentLat == null;
    if (where.currentLat && (d.currentLat == null || !inRange(d.currentLat, where.currentLat))) return false;
    if (where.currentLng && !inRange(d.currentLng, where.currentLng)) return false;
    if (where.lastLocationAt && !(d.lastLocationAt >= where.lastLocationAt.gte)) return false;
    return true;
  })
} : new Proxy(() => {}, { get: () => async () => [], apply: () => undefined }) });
const pp = require.resolve('../lib/prisma'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: fakePrisma };
const dispatch = require('../services/dispatch');
const find = (lat, lng, type, radius, opts) => dispatch.findNearbyDrivers(lat, lng, type, radius, opts || {});
const ids = (l) => l.map((d) => d.driverId).join(',');

(async () => {
  // ---- who is inside 1 km
  DRIVERS = [mk('A', 0.3), mk('B', 0.9), mk('C', 1.4), mk('D', 4), mk('E', 12), mk('F', 60)];
  let r = await find(PICK.lat, PICK.lng, 'moto', 30);
  report('Drivers are ordered closest first: 0.3, 0.9, 1.4, 4, 12 km', ids(r) === 'A,B,C,D,E', ids(r));
  report('A driver 60 km away is never offered (search radius 30 km)', !r.some((d) => d.driverId === 'F'));
  const within1 = r.filter((d) => d.distanceKm <= 1).map((d) => d.driverId).join(',');
  report('Everyone within 1 km comes before anyone farther', within1 === 'A,B' && ids(r).startsWith('A,B,'));
  report('Distances are calculated correctly (0.3 km ≈ 0.3, 4 km ≈ 4.0)', Math.abs(r[0].distanceKm - 0.3) < 0.02 && Math.abs(r[3].distanceKm - 4) < 0.05);

  // ---- a fresh far captain must not jump ahead of a close captain with an older position
  process.env.NODE_ENV = 'production'; process.env.DRIVER_GPS_FRESH_SECONDS = '180';
  DRIVERS = [mk('Near-stale', 0.4, 'MOTO', { ageSec: 600 }), mk('Far-fresh', 9, 'MOTO', { ageSec: 5 }), mk('Mid-fresh', 2, 'MOTO', { ageSec: 5 })];
  r = await find(PICK.lat, PICK.lng, 'moto', 30, { includeStale: true });
  report('A close captain with an older GPS position is asked before a far captain with a fresh one', ids(r) === 'Near-stale,Mid-fresh,Far-fresh', ids(r));
  // inside the same ring, fresh before stale
  DRIVERS = [mk('Stale-0.2', 0.2, 'MOTO', { ageSec: 600 }), mk('Fresh-0.8', 0.8, 'MOTO', { ageSec: 5 })];
  r = await find(PICK.lat, PICK.lng, 'moto', 30, { includeStale: true });
  report('Inside the 1 km ring, a fresh position comes before an old one', ids(r) === 'Fresh-0.8,Stale-0.2', ids(r));
  process.env.NODE_ENV = 'test'; delete process.env.DRIVER_GPS_FRESH_SECONDS;

  // ---- move the pickup far away
  DRIVERS = [mk('A', 0.3), mk('B', 0.9)];
  const far = north(8);
  r = await find(far, PICK.lng, 'moto', 30);
  report('Pickup moved 8 km away: the two captains are still found but now ~8 km, not first-ring', r.length === 2 && r.every((d) => d.distanceKm > 7 && d.distanceKm < 8.5), ids(r) + ' ' + r.map((d) => d.distanceKm).join('/'));
  r = await find(north(8), PICK.lng, 'moto', 5);
  report('With a 5 km limit, nobody is found when the pickup is 8 km from every captain', r.length === 0);
  r = await find(PICK.lat, PICK.lng, 'moto', 1);
  report('Hard 1 km limit (DISPATCH_RADIUS_KM=1): only captains inside 1 km are found', ids(r) === 'A,B', ids(r));
  DRIVERS = [mk('A', 0.3), mk('B', 0.9), mk('C', 1.05), mk('D', 3)];
  r = await find(PICK.lat, PICK.lng, 'moto', 1);
  report('A captain 1.05 km away is outside a 1 km limit', ids(r) === 'A,B', ids(r));

  // ---- east-west distance (longitude shrinks with latitude)
  const lngPerKm = 1 / (111.0 * Math.cos(PICK.lat * Math.PI / 180));
  DRIVERS = [{ ...mk('E0.9', 0), currentLat: PICK.lat, currentLng: PICK.lng + 0.9 * lngPerKm }, { ...mk('E1.5', 0), currentLat: PICK.lat, currentLng: PICK.lng + 1.5 * lngPerKm }];
  r = await find(PICK.lat, PICK.lng, 'moto', 1);
  report('Captains east of the pickup are measured correctly too (0.9 km in, 1.5 km out)', ids(r) === 'E0.9', ids(r));

  // ---- vehicle type, availability, approval, debt, suspended
  DRIVERS = [mk('M', 0.5, 'MOTO'), mk('T', 0.4, 'AUTO'), mk('C', 0.6, 'CAB'),
    mk('off', 0.2, 'MOTO', { over: { availability: 'OFFLINE' } }), mk('pend', 0.2, 'MOTO', { over: { approvalStatus: 'PENDING' } }),
    mk('debt', 0.2, 'MOTO', { over: { commissionDebtMWK: 9999999 } }), mk('susp', 0.2, 'MOTO', { over: { user: { id: 'x', name: 's', phone: '', status: 'SUSPENDED' } } })];
  r = await find(PICK.lat, PICK.lng, 'moto', 30);
  report('Bike request reaches only approved, online, bike captains with no debt problem and not suspended', ids(r) === 'M', ids(r));
  r = await find(PICK.lat, PICK.lng, 'auto', 30);
  report('Auto request reaches only auto captains', ids(r) === 'T', ids(r));
  r = await find(PICK.lat, PICK.lng, 'cab', 30);
  report('Car request reaches only car captains', ids(r) === 'C', ids(r));

  // ---- old positions
  DRIVERS = [mk('fresh', 1, 'MOTO', { ageSec: 30 }), mk('old2h', 0.5, 'MOTO', { ageSec: 7200 })];
  process.env.NODE_ENV = 'production'; process.env.DRIVER_GPS_FRESH_SECONDS = '180';
  r = await find(PICK.lat, PICK.lng, 'moto', 30);
  report('Production: a 2-hour-old position is not offered in the normal search', ids(r) === 'fresh', ids(r));
  r = await find(PICK.lat, PICK.lng, 'moto', 30, { includeStale: true });
  report('Production with the wide search: the old position is allowed but asked after (45 minute limit, 2 hours is too old)', ids(r) === 'fresh', ids(r));
  DRIVERS = [mk('fresh', 1, 'MOTO', { ageSec: 30 }), mk('old20m', 0.5, 'MOTO', { ageSec: 1200 })];
  r = await find(PICK.lat, PICK.lng, 'moto', 30, { includeStale: true });
  report('Production wide search: a captain who went quiet 20 minutes ago but is 0.5 km away is still asked (within the same close ring, fresh first)', ids(r) === 'fresh,old20m', ids(r));
  process.env.NODE_ENV = 'test'; delete process.env.DRIVER_GPS_FRESH_SECONDS;

  // ---- the ring rule on its own
  const R = require('../services/dispatchRank');
  report('Rings default to 1 km, 3 km and 7 km', R.ringsKm().join() === '1,3,7');
  process.env.DISPATCH_FIRST_RING_KM = '2'; report('The first ring can be changed (2 km → 2, 6, 14)', R.ringsKm().join() === '2,6,14'); delete process.env.DISPATCH_FIRST_RING_KM;
  report('A captain with an unknown position goes last', R.rankDrivers([{ driverId: 'u', distanceKm: null }, { driverId: 'x', distanceKm: 20 }]).map((d) => d.driverId).join() === 'x,u');

  // ---- offers go one at a time, never to the same captain twice for one trip
  const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'dispatch.js'), 'utf8');
  report('Offers go to one captain at a time and skip anyone already asked, busy, or holding another offer', /!offeredDriverIds\.has\(d\.driverId\)/.test(src) && /!busyDriverIds\.has\(d\.driverId\)/.test(src) && /!pendingOfferDriverIds\.has\(d\.driverId\)/.test(src));
  report('The ring order is used by the real dispatch code', /require\('\.\/dispatchRank'\)\.rankDrivers\(matches\)/.test(src));
  console.log(`\nRESULT: ${passed}/${total} passed`);
  process.exit(passed === total ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
