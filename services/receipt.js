// Emails the rider a receipt when a trip is completed. Best effort: a failed email never affects the trip.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => 'MK ' + Number(n || 0).toLocaleString('en-US');

function buildReceipt(trip, driver) {
  const isParcel = trip.serviceType === 'PARCEL';
  const when = new Date(trip.completedAt || trip.updatedAt || Date.now()).toLocaleString('en-GB', { timeZone: 'Africa/Blantyre', dateStyle: 'medium', timeStyle: 'short' });
  const ref = String(trip.id).slice(0, 8).toUpperCase();
  const captain = driver && driver.user && driver.user.name ? String(driver.user.name).split(' ')[0] : '';
  const veh = driver && driver.vehicle ? [driver.vehicle.makeModel, driver.vehicle.plateNumber].filter(Boolean).join(', ') : '';
  const total = Number(trip.fareMWK || 0) + Number(trip.driverTipMWK || 0);
  const rows = [
    ['Booking', ref], ['Date', when], ['Service', isParcel ? 'Parcel delivery' : 'Ride'],
    ['From', trip.pickupAddress], ['To', trip.dropoffAddress],
    ['Distance', trip.distanceKm != null ? Number(trip.distanceKm).toFixed(1) + ' km' : ''],
    ['Captain', captain], ['Vehicle', veh],
    ['Promo', trip.discountMWK ? (trip.promoCode || 'code') + ': -' + money(trip.discountMWK) : ''], ['Fare', money(trip.fareMWK)], ['Tip', trip.driverTipMWK ? money(trip.driverTipMWK) : ''],
    ['Total', money(total)], ['Paid by', String(trip.paymentMethod || 'CASH').toLowerCase()]
  ].filter((r) => r[1]);
  const text = 'Aarohan receipt\n\n' + rows.map((r) => r[0] + ': ' + r[1]).join('\n') + '\n\nThank you for riding with Aarohan.';
  const html = '<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:460px;margin:auto;padding:20px"><h2 style="margin:0 0 12px">Aarohan receipt</h2>' +
    rows.map((r) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid #eee"><span style="color:#666">${esc(r[0])}</span><b style="text-align:right">${esc(r[1])}</b></div>`).join('') +
    '<p style="color:#666;font-size:13px;margin-top:16px">Thank you for riding with Aarohan.</p></div>';
  return { subject: `Your Aarohan receipt (${ref})`, text, html };
}

async function sendTripReceipt(trip, rider, driver) {
  if (!rider || !rider.email) return null;
  if (String(process.env.RECEIPT_EMAILS || 'true').toLowerCase() === 'false') return null;
  const { subject, text, html } = buildReceipt(trip, driver);
  return require('./email').sendEmail({ to: rider.email, subject, text, html, purpose: 'TRIP_RECEIPT', userId: rider.id });
}

module.exports = { buildReceipt, sendTripReceipt };
