// Favourite captains: a rider can mark a captain they liked, and that captain is asked first when the rider books.
// The preference is only an ORDER: a favourite who is busy, far away or offline is skipped like anyone else,
// and a problem reading favourites never stops a ride from being offered to other captains.
const prisma = require('../lib/prisma');

const MAX_FAVOURITES = 10;

// Move favourite captains to the front, keeping everyone else in their existing (nearest first) order.
function preferFavourites(list, favouriteIds) {
  const fav = new Set(favouriteIds || []);
  if (!fav.size || !Array.isArray(list) || list.length < 2) return list;
  const first = [], rest = [];
  for (const d of list) (fav.has(d.driverId) ? first : rest).push(d);
  return first.concat(rest);
}

async function favouriteIdsFor(riderId) {
  try {
    const rows = await prisma.favouriteDriver.findMany({ where: { riderId }, select: { driverId: true } });
    return rows.map((r) => r.driverId);
  } catch (err) {
    // The table may not exist yet (migration not applied): carry on without the preference.
    return [];
  }
}

module.exports = { preferFavourites, favouriteIdsFor, MAX_FAVOURITES };
