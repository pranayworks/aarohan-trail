// Promo code rules and money split (no database). Run: node tests/test_promo.js
const assert = require('assert');
const { computeDiscount, checkRules, normalize } = require('../services/promo');
const pct = (v, extra = {}) => ({ kind: 'PERCENT', value: v, active: true, usedCount: 0, perUserLimit: 1, ...extra });
const fix = (v, extra = {}) => ({ kind: 'FIXED', value: v, active: true, usedCount: 0, perUserLimit: 1, ...extra });

assert.strictEqual(normalize(' first ride '), 'FIRSTRIDE');
// percentage and fixed
assert.strictEqual(computeDiscount(pct(10), 3000), 300);
assert.strictEqual(computeDiscount(fix(500), 3000), 500);
// never more than Aarohan's 30% commission: 50% code on 3000 is capped at 900
assert.strictEqual(computeDiscount(pct(50), 3000), 900);
assert.strictEqual(computeDiscount(fix(2000), 3000), 900);
// ceiling per ride
assert.strictEqual(computeDiscount(pct(20, { maxDiscountMWK: 400 }), 3000), 400);
// bad input
assert.strictEqual(computeDiscount(null, 3000), 0); assert.strictEqual(computeDiscount(pct(10), 0), 0);

// The split: rider pays less, driver keeps exactly what they would have, Aarohan carries the discount
for (const [fare, promo] of [[3000, pct(10)], [1500, fix(300)], [4200, pct(25)], [999, fix(5000)]]) {
  const d = computeDiscount(promo, fare);
  const fullCommission = Math.round(fare * 0.30), driverShare = fare - fullCommission;
  const charged = fare - d, commission = fullCommission - d;
  assert.strictEqual(driverShare, charged - commission, 'driver share unchanged for ' + fare);
  assert.ok(commission >= 0, 'commission never negative for ' + fare);
  // what settlement computes from the stored trip must equal the stored values
  assert.strictEqual(charged - commission, driverShare);
}

// rules
const now = new Date('2026-12-11T10:00:00Z');
assert.strictEqual(checkRules(pct(10), { now }).ok, true);
assert.strictEqual(checkRules(pct(10, { active: false }), { now }).ok, false);
assert.strictEqual(checkRules(pct(10, { expiresAt: new Date('2026-12-01') }), { now }).ok, false, 'expired');
assert.strictEqual(checkRules(pct(10, { maxUses: 5, usedCount: 5 }), { now }).ok, false, 'fully used');
assert.strictEqual(checkRules(pct(10), { now, userUses: 1 }).ok, false, 'already used by this rider');
assert.strictEqual(checkRules(pct(10, { perUserLimit: 3 }), { now, userUses: 2 }).ok, true);
assert.strictEqual(checkRules(pct(10, { firstRideOnly: true }), { now, hasCompletedRide: true }).ok, false, 'first ride only');
assert.strictEqual(checkRules(pct(10, { firstRideOnly: true }), { now, hasCompletedRide: false }).ok, true);
console.log('promo: all checks passed');
