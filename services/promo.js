// ============================================================================
// PROMO CODES. The discount is paid by Aarohan out of its own 30% commission, never by the driver:
//   rider pays      = fare - discount
//   driver keeps    = fare - 30% of fare   (exactly as without a code)
//   Aarohan keeps   = 30% of fare - discount
// So a discount can never be larger than the commission (30% of the fare).
// ============================================================================
const COMMISSION_RATE = 0.30;
const normalize = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '');

// Pure: how many kwacha off for this promo on this fare (0 if none)
function computeDiscount(promo, fare) {
  const f = Math.round(Number(fare) || 0);
  if (!promo || f <= 0) return 0;
  const commissionCap = Math.round(f * COMMISSION_RATE);
  let d = promo.kind === 'PERCENT' ? Math.round(f * (Number(promo.value) || 0) / 100) : Math.round(Number(promo.value) || 0);
  if (promo.maxDiscountMWK != null) d = Math.min(d, promo.maxDiscountMWK);
  d = Math.min(d, commissionCap);
  return Math.max(0, d);
}

// Pure: is the promo usable right now? Returns { ok, message }
function checkRules(promo, { now = new Date(), userUses = 0, hasCompletedRide = false } = {}) {
  if (!promo || !promo.active) return { ok: false, message: 'This promo code is not valid.' };
  if (promo.expiresAt && new Date(promo.expiresAt) <= now) return { ok: false, message: 'This promo code has expired.' };
  if (promo.maxUses != null && promo.usedCount >= promo.maxUses) return { ok: false, message: 'This promo code has been fully used.' };
  if (userUses >= (promo.perUserLimit || 1)) return { ok: false, message: 'You have already used this promo code.' };
  if (promo.firstRideOnly && hasCompletedRide) return { ok: false, message: 'This promo code is for your first ride only.' };
  return { ok: true };
}

// Looks the code up and decides. `db` is prisma or a transaction client.
async function evaluate(db, code, userId, fare, now = new Date()) {
  const c = normalize(code);
  if (!c) return { ok: false, message: 'Enter a promo code.' };
  const promo = await db.promoCode.findUnique({ where: { code: c } });
  if (!promo) return { ok: false, message: 'This promo code is not valid.' };
  const [userUses, completed] = await Promise.all([
    db.promoRedemption.count({ where: { promoId: promo.id, userId } }),
    promo.firstRideOnly ? db.trip.count({ where: { riderId: userId, status: 'COMPLETED' } }) : 0
  ]);
  const rules = checkRules(promo, { now, userUses, hasCompletedRide: completed > 0 });
  if (!rules.ok) return rules;
  const discountMWK = computeDiscount(promo, fare);
  if (discountMWK <= 0) return { ok: false, message: 'This promo code does not apply to this fare.' };
  return { ok: true, promo, discountMWK, newFare: Math.round(fare) - discountMWK };
}

// Inside the trip-creation transaction: take one use. Throws if the last use was just taken by someone else.
async function redeem(tx, promo, userId, tripId, discountMWK) {
  if (promo.maxUses != null) {
    const r = await tx.promoCode.updateMany({ where: { id: promo.id, usedCount: { lt: promo.maxUses } }, data: { usedCount: { increment: 1 } } });
    if (r.count === 0) throw new Error('This promo code has been fully used.');
  } else {
    await tx.promoCode.update({ where: { id: promo.id }, data: { usedCount: { increment: 1 } } });
  }
  await tx.promoRedemption.create({ data: { promoId: promo.id, userId, tripId, discountMWK } });
}

// A request that never became a ride (cancelled, no captain) gives the use back.
async function releaseForTrip(db, tripId) {
  try {
    const r = await db.promoRedemption.findUnique({ where: { tripId } });
    if (!r) return false;
    await db.promoRedemption.delete({ where: { tripId } });
    await db.promoCode.updateMany({ where: { id: r.promoId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
    return true;
  } catch (e) { console.warn('[Promo] release failed:', e.message); return false; }
}

module.exports = { normalize, computeDiscount, checkRules, evaluate, redeem, releaseForTrip, COMMISSION_RATE };
