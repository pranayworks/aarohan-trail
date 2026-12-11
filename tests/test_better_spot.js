// "Move to a busier place" suggestion (no database). Run: node tests/test_better_spot.js
const Module = require('module'); const assert = require('assert'); const orig = Module._load;
Module._load = function (r, ...a) { if (/lib\/prisma$/.test(r)) return {}; if (/supabaseStorage$/.test(r)) return {}; return orig.call(this, r, ...a); };
const { pickBetterSpot } = require('../services/driverApplication');
const me = { lat: -13.9626, lng: 33.7741 };
const at = (dLat, dLng, n) => Array.from({ length: n }, () => ({ pickupLat: me.lat + dLat, pickupLng: me.lng + dLng }));
// 6 requests ~4 km north, 3 requests ~12 km away (too far), 1 request here
let spot = pickBetterSpot([...at(0.036, 0, 6), ...at(0.11, 0, 3), ...at(0, 0, 1)], me.lat, me.lng);
assert.ok(spot, 'finds a busier area'); assert.strictEqual(spot.direction, 'north'); assert.ok(spot.distanceKm >= 3 && spot.distanceKm <= 5, 'about 4 km: ' + spot.distanceKm); assert.strictEqual(spot.requests, 6);
// nothing busier than where the captain already is
assert.strictEqual(pickBetterSpot([...at(0, 0, 8), ...at(0.036, 0, 3)], me.lat, me.lng), null, 'stay if here is busiest');
// no requests at all
assert.strictEqual(pickBetterSpot([], me.lat, me.lng), null);
// areas beyond 10 km are ignored
assert.strictEqual(pickBetterSpot(at(0.11, 0, 9), me.lat, me.lng), null);
// a single request is not enough to call an area busy
assert.strictEqual(pickBetterSpot(at(0.036, 0, 1), me.lat, me.lng), null);
console.log('better spot: all checks passed');
