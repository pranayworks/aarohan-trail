// Small money and timing rules for trips, kept here so they are easy to test and to change in one place.
//   boost    : extra money a rider adds to get a captain to say yes. It goes 100% to the captain (no commission),
//              is paid in cash with the fare, and is stored in the trip's driverTipMWK.
//   cancel   : a rider who cancels after a captain has already driven towards them owes a fee.
//   no-show  : a captain who has waited at the pickup long enough may end the trip as a rider no-show.
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

const BOOST_STEP = 100;
const boostMax = () => Math.max(0, Math.floor(num(process.env.BOOST_MAX_MWK, 5000) / BOOST_STEP) * BOOST_STEP);
// Whole hundreds only, never below 0, never above the maximum.
function clampBoost(n) {
  const v = Math.floor(num(n, 0) / BOOST_STEP) * BOOST_STEP;
  return Math.min(boostMax(), Math.max(0, v));
}

const cancelFeeMWK = () => Math.max(0, Math.round(num(process.env.CANCEL_FEE_MWK, 1000)));
const graceMs = () => Math.max(0, num(process.env.CANCEL_GRACE_MINUTES, 2)) * 60000;
const noShowWaitMs = () => Math.max(1, num(process.env.NO_SHOW_WAIT_MINUTES, 5)) * 60000;

// What does a rider owe for cancelling now? Free while searching, and free for a short grace time after a captain accepts.
function riderCancelFee(trip, now = new Date()) {
  if (!trip || !trip.driverId) return 0;
  if (trip.status === 'ARRIVED') return cancelFeeMWK();
  if (trip.status !== 'DRIVER_ARRIVING') return 0;
  const since = trip.acceptedAt ? new Date(trip.acceptedAt).getTime() : null;
  if (since == null) return 0;
  return now.getTime() - since > graceMs() ? cancelFeeMWK() : 0;
}

// May the captain end the trip as a no-show? Only after waiting long enough at the pickup.
function noShowStatus(trip, now = new Date()) {
  if (!trip || trip.status !== 'ARRIVED' || !trip.arrivedAt) return { ok: false, waitedMs: 0, remainingMs: noShowWaitMs() };
  const waited = now.getTime() - new Date(trip.arrivedAt).getTime();
  const remaining = Math.max(0, noShowWaitMs() - waited);
  return { ok: remaining === 0, waitedMs: waited, remainingMs: remaining };
}

module.exports = { BOOST_STEP, boostMax, clampBoost, cancelFeeMWK, riderCancelFee, noShowStatus, noShowWaitMs };
