'use strict';
// Favourite captains: ordering rule, safety (never blocks a ride), routes and rider screen. No database needed.
const fs = require('fs'), path = require('path');
let passed = 0, total = 0;
const report = (n, ok, d = '') => { total++; if (ok) { passed++; console.log(`✅ [PASS] ${n}`); } else console.log(`❌ [FAIL] ${n}${d ? '  ::  ' + d : ''}`); };
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const pp = require.resolve('../lib/prisma');
let boom = false;
require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { favouriteDriver: { findMany: async () => { if (boom) throw new Error('relation "FavouriteDriver" does not exist'); return [{ driverId: 'B' }]; } } } };
const fav = require('../services/favourites');
const L = [{ driverId: 'A' }, { driverId: 'B' }, { driverId: 'C' }, { driverId: 'D' }];
const ids = (l) => l.map((x) => x.driverId).join('');

report('A favourite moves to the front', ids(fav.preferFavourites(L, ['C'])) === 'CABD');
report('Several favourites keep their nearest-first order among themselves', ids(fav.preferFavourites(L, ['D', 'B'])) === 'BDAC');
report('No favourites leaves the order alone', ids(fav.preferFavourites(L, [])) === 'ABCD' && ids(fav.preferFavourites(L, undefined)) === 'ABCD');
report('A favourite who is not in the list changes nothing', ids(fav.preferFavourites(L, ['Z'])) === 'ABCD');
report('The original list is not changed', (() => { const c = L.slice(); fav.preferFavourites(c, ['D']); return ids(c) === 'ABCD'; })());
report('An empty or single list is fine', fav.preferFavourites([], ['A']).length === 0 && fav.preferFavourites([{ driverId: 'A' }], ['A']).length === 1);
(async () => {
  report('Favourites are read for the rider', (await fav.favouriteIdsFor('R')).join() === 'B');
  boom = true;
  report('If the table is missing (migration not applied) it returns nothing instead of failing', (await fav.favouriteIdsFor('R')).length === 0);

  const dsp = rd('services/dispatch.js');
  report('Dispatch applies the preference inside a try, so it can never stop a ride', /try \{\s*const fav = require\('\.\/favourites'\);\s*eligible = fav\.preferFavourites\(eligible, await fav\.favouriteIdsFor\(trip\.riderId\)\);\s*\} catch \(_\)/.test(dsp));
  report('The preference is applied before the second-chance fallback', dsp.indexOf('preferFavourites') < dsp.indexOf('Second chance'));
  const me = rd('routes/me.js');
  report('Only a completed trip of that rider can add a captain', /riderId: req\.user\.id, status: 'COMPLETED', driverId: \{ not: null \}/.test(me));
  report('There is a limit on favourites', /MAX_FAVOURITES/.test(me) && fav.MAX_FAVOURITES === 10);
  report('Removing only touches the rider\'s own list', /deleteMany\(\{ where: \{ riderId: req\.user\.id, driverId: req\.params\.driverId \} \}\)/.test(me));
  report('The list shows first name and vehicle only, no phone', !/phone/.test(me.slice(me.indexOf("'/me/favourite-drivers'"), me.indexOf("// Saved / trusted places"))));
  const sch = rd('prisma/schema.prisma'), mig = rd('prisma/migrations/20261214_favourite_drivers/migration.sql');
  report('The migration only creates a new table (no drops, no changes to existing data)', /CREATE TABLE IF NOT EXISTS "FavouriteDriver"/.test(mig) && !/DROP |DELETE FROM|UPDATE "|ALTER TABLE "(User|Driver|Trip)"/i.test(mig));
  report('The schema has the table with one row per rider and captain', /model FavouriteDriver/.test(sch) && /@@unique\(\[riderId, driverId\]\)/.test(sch));
  const ui = rd('rider/next/js/activity.js');
  report('The trip screen offers the star only on completed rides with a captain', /tv\.done && !tv\.isParcel && t\.driverId && tv\.driver/.test(ui) && /\/me\/favourite-drivers/.test(ui));
  console.log(`\nRESULT: ${passed}/${total} passed`);
  process.exit(passed === total ? 0 : 1);
})();
