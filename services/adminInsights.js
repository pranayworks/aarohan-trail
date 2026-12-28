// Admin insights: where riders ask but no captain is free (demand zones), "needs attention" extras, and simple fraud flags.
// Reads only. Nothing here changes any data.
const prisma = require('../lib/prisma');

const CELL = 0.01; // about 1.1 km squares
const cellOf = (lat, lng) => [Math.round(lat / CELL) * CELL, Math.round(lng / CELL) * CELL];

// Pure: group trips into squares and rank by how many went unserved.
function demandZones(trips, minTrips = 3) {
  const m = new Map();
  for (const t of trips) {
    const [a, b] = cellOf(t.pickupLat, t.pickupLng), k = a.toFixed(2) + ',' + b.toFixed(2);
    const z = m.get(k) || { lat: Number(a.toFixed(3)), lng: Number(b.toFixed(3)), requests: 0, unserved: 0 };
    z.requests++; if (t.status === 'NO_DRIVERS' || t.status === 'EXPIRED') z.unserved++;
    m.set(k, z);
  }
  return [...m.values()].filter((z) => z.requests >= minTrips).map((z) => ({ ...z, unservedPct: Math.round((z.unserved / z.requests) * 100) }))
    .sort((x, y) => y.unserved - x.unserved || y.requests - x.requests).slice(0, 12);
}

// Pure: people whose pattern looks odd. A flag is a reason to look, never proof.
function fraudFlags({ drivers = [], riders = [], promoUsers = [] }, o = {}) {
  const minTrips = o.minTrips || 6, drvRate = o.driverCancelRate || 0.4, rdrRate = o.riderCancelRate || 0.6, promoMax = o.promoMax || 4;
  const out = [];
  for (const d of drivers) if (d.total >= minTrips && d.cancelled / d.total >= drvRate) out.push({ kind: 'DRIVER_CANCELS', id: d.id, name: d.name, detail: Math.round((d.cancelled / d.total) * 100) + '% of ' + d.total + ' trips cancelled by the captain' });
  for (const r of riders) if (r.total >= minTrips && r.cancelled / r.total >= rdrRate) out.push({ kind: 'RIDER_CANCELS', id: r.id, name: r.name, detail: Math.round((r.cancelled / r.total) * 100) + '% of ' + r.total + ' requests cancelled by the rider' });
  for (const p of promoUsers) if (p.count >= promoMax) out.push({ kind: 'PROMO_HEAVY', id: p.id, name: p.name, detail: p.count + ' promo codes used in 30 days' });
  return out;
}

async function insights(now = new Date()) {
  const since = new Date(now.getTime() - 7 * 86400000), month = new Date(now.getTime() - 30 * 86400000);
  const [recent, drvTrips, rdrTrips, promo, sos, overLimit, noGps] = await Promise.all([
    prisma.trip.findMany({ where: { createdAt: { gte: since } }, select: { pickupLat: true, pickupLng: true, status: true }, take: 20000 }),
    prisma.trip.findMany({ where: { createdAt: { gte: month }, driverId: { not: null } }, select: { driverId: true, status: true, driver: { select: { user: { select: { name: true } } } } }, take: 20000 }),
    prisma.trip.findMany({ where: { createdAt: { gte: month } }, select: { riderId: true, status: true, rider: { select: { name: true } } }, take: 20000 }),
    prisma.promoRedemption.findMany({ where: { createdAt: { gte: month } }, select: { userId: true }, take: 5000 }).catch(() => []),
    prisma.sosEvent.count({ where: { status: 'ACTIVE' } }).catch(() => 0),
    prisma.driver.count({ where: { commissionDebtMWK: { gte: require('./commissionLimit').warnAtMWK() } } }),
    prisma.driver.count({ where: { availability: { in: ['ONLINE', 'BUSY'] }, currentLat: null } })
  ]);
  const tally = (rows, idKey, nameFn, cancelStatus) => { const m = new Map(); rows.forEach((t) => { const id = t[idKey], e = m.get(id) || { id, name: nameFn(t), total: 0, cancelled: 0 }; e.total++; if (t.status === cancelStatus) e.cancelled++; m.set(id, e); }); return [...m.values()]; };
  const promoMap = new Map(); promo.forEach((p) => { const e = promoMap.get(p.userId) || { id: p.userId, name: 'Rider', count: 0 }; e.count++; promoMap.set(p.userId, e); });
  const heavy = [...promoMap.values()].filter((e) => e.count >= 4);
  if (heavy.length) { try { const us = await prisma.user.findMany({ where: { id: { in: heavy.map((e) => e.id) } }, select: { id: true, name: true } }); us.forEach((u) => { const e = promoMap.get(u.id); if (e) e.name = u.name || 'Rider'; }); } catch (_) {} }
  return {
    zones: demandZones(recent),
    flags: fraudFlags({ drivers: tally(drvTrips, 'driverId', (t) => t.driver && t.driver.user && t.driver.user.name || 'Captain', 'CANCELLED_BY_DRIVER'), riders: tally(rdrTrips, 'riderId', (t) => t.rider && t.rider.name || 'Rider', 'CANCELLED_BY_RIDER'), promoUsers: [...promoMap.values()] }),
    attention: { activeSos: sos, nearCommissionLimit: overLimit, onlineWithoutGps: noGps }
  };
}
module.exports = { insights, demandZones, fraudFlags };
