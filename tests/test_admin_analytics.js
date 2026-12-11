// Run: node tests/test_admin_analytics.js
const Module = require('module'); const assert = require('assert'); const orig = Module._load;
Module._load = function (r, ...a) { if (/lib\/prisma$/.test(r)) return {}; return orig.call(this, r, ...a); };
const { summarize } = require('../services/adminAnalytics');
const t = (status, secs, lat = -13.96, lng = 33.77) => { const c = new Date('2026-12-10T08:00:00Z'); return { status, createdAt: c, acceptedAt: secs == null ? null : new Date(c.getTime() + secs * 1000), pickupLat: lat, pickupLng: lng }; };
const r = summarize([t('COMPLETED', 20), t('COMPLETED', 40), t('COMPLETED', 60), t('NO_DRIVERS', null, -13.9, 33.7), t('NO_DRIVERS', null, -13.9, 33.7)], 3, 7);
assert.strictEqual(r.requests, 5); assert.strictEqual(r.completed, 3); assert.strictEqual(r.noDriver, 2);
assert.strictEqual(r.noDriverRatePct, 40); assert.strictEqual(r.completionRatePct, 60); assert.strictEqual(r.medianSecondsToAccept, 40);
assert.strictEqual(r.requestsByHour[10], 5, '08:00 UTC is 10:00 in Malawi'); assert.strictEqual(r.unansweredAreas[0].count, 2); assert.strictEqual(r.driversOnlineNow, 3);
assert.strictEqual(summarize([], 0, 7).medianSecondsToAccept, null);
console.log('admin analytics: all checks passed');
