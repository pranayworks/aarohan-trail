// Who is asked first for a ride. Captains are grouped in rings around the pickup: the closest ring is asked first,
// then the next, and so on. Inside a ring, captains with a fresh GPS position come before those with an old one,
// and each of those groups is nearest first.
// Defaults: 1 km, 3 km, 7 km, then everyone else inside the search radius. Change the first ring with DISPATCH_FIRST_RING_KM.
function ringsKm() {
  const first = Math.max(0.1, parseFloat(process.env.DISPATCH_FIRST_RING_KM) || 1);
  return [first, Math.max(first * 3, 3), Math.max(first * 7, 7)];
}

function ringOf(distanceKm, rings) {
  if (distanceKm == null || !Number.isFinite(distanceKm)) return rings.length + 1; // unknown position: last
  for (let i = 0; i < rings.length; i++) if (distanceKm <= rings[i]) return i;
  return rings.length;
}

function rankDrivers(matches, rings = ringsKm()) {
  return matches.slice().sort((a, b) =>
    (ringOf(a.distanceKm, rings) - ringOf(b.distanceKm, rings)) ||
    ((a.staleLocation ? 1 : 0) - (b.staleLocation ? 1 : 0)) ||
    ((a.distanceKm == null ? 1e9 : a.distanceKm) - (b.distanceKm == null ? 1e9 : b.distanceKm))
  );
}

module.exports = { rankDrivers, ringOf, ringsKm };
