// Admin analytics: how well matching is working and where demand goes unanswered. Last 7 days by default.
const prisma = require('../lib/prisma');

function summarize(trips, driversOnline, days) {
  const total = trips.length;
  const done = trips.filter((t) => t.status === 'COMPLETED').length;
  const noDriver = trips.filter((t) => t.status === 'NO_DRIVERS' || t.status === 'EXPIRED').length;
  const waits = trips.filter((t) => t.acceptedAt).map((t) => (new Date(t.acceptedAt) - new Date(t.createdAt)) / 1000).filter((x) => x >= 0 && x < 3600).sort((a, b) => a - b);
  const median = waits.length ? waits[Math.floor(waits.length / 2)] : null;
  const hours = Array(24).fill(0);
  trips.forEach((t) => { const h = (new Date(t.createdAt).getUTCHours() + 2) % 24; hours[h]++; }); // Malawi is UTC+2
  const cells = {};
  trips.filter((t) => (t.status === 'NO_DRIVERS' || t.status === 'EXPIRED') && t.pickupLat != null).forEach((t) => {
    const la = Math.round(t.pickupLat / 0.01) * 0.01, lo = Math.round(t.pickupLng / 0.01) * 0.01, k = la.toFixed(2) + ',' + lo.toFixed(2);
    (cells[k] = cells[k] || { lat: +la.toFixed(2), lng: +lo.toFixed(2), count: 0 }).count++;
  });
  return {
    days, requests: total, completed: done, noDriver,
    noDriverRatePct: total ? Math.round((noDriver / total) * 100) : 0,
    completionRatePct: total ? Math.round((done / total) * 100) : 0,
    medianSecondsToAccept: median == null ? null : Math.round(median),
    driversOnlineNow: driversOnline,
    requestsByHour: hours,
    unansweredAreas: Object.values(cells).sort((a, b) => b.count - a.count).slice(0, 5)
  };
}

async function analytics(days = 7) {
  const since = new Date(Date.now() - days * 86400000);
  const [trips, online] = await Promise.all([
    prisma.trip.findMany({ where: { createdAt: { gte: since } }, select: { status: true, createdAt: true, acceptedAt: true, pickupLat: true, pickupLng: true }, take: 20000 }),
    prisma.driver.count({ where: { availability: { in: ['ONLINE', 'BUSY'] }, approvalStatus: 'APPROVED' } })
  ]);
  return summarize(trips, online, days);
}

module.exports = { analytics, summarize };
