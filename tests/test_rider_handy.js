'use strict';
// Rider app conveniences: repeat last ride, quick picks, cash helper. Static checks on the page scripts (no browser).
const fs = require('fs'), path = require('path');
let passed = 0, total = 0;
const report = (n, ok, d = '') => { total++; if (ok) { passed++; console.log(`✅ [PASS] ${n}`); } else console.log(`❌ [FAIL] ${n}${d ? '  ::  ' + d : ''}`); };
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const home = rd('rider/next/js/home.js'), ride = rd('rider/next/js/ride.js');

report('Home has a one-tap "Repeat last ride" chip using the last completed ride', /data-repeat/.test(home) && /Repeat last ride/.test(home) && /rides\[0\]/.test(home));
report('Repeat keeps the same kind of vehicle', /tid === 'moto' \|\| tid === 'auto' \|\| tid === 'cab'/.test(home) && /AR\.trip\.tierId = tid/.test(home));
report('Repeat only uses rides with a saved drop-off point', /t\.raw\.dropoffLat != null/.test(home));
report('Recent places show up to five', /\.slice\(0, 5\)/.test(home));
report('Search shows quick picks that run the normal place search', /Quick picks/.test(home) && /data-q/.test(home) && /inp\.value = b\.dataset\.q; run\(\)/.test(home));
report('Quick picks use no hard-coded coordinates', !/QUICK[^;]*lat/.test(home));
report('Quick picks are not shown when choosing a pickup', /field === 'pickup' \? ''/.test(home));

// Cash helper: pull the two functions out and run them with a fake environment
const grab = (name) => { const m = ride.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n      }\\n')); return m ? m[0] : null; };
const cashNoteSrc = grab('cashNote'), cashHtmlSrc = grab('cashHtml');
report('The cash helper exists on the booking sheet', !!cashNoteSrc && !!cashHtmlSrc && /cashHtml\(tier\)/.test(ride));
if (cashNoteSrc && cashHtmlSrc) {
  const ctx = (T, isParcel) => new Function('T', 'isParcel', 'AR', 'promoOff', 'NOTES', cashHtmlSrc + cashNoteSrc + 'return { cashHtml, cashNote };')(T, isParcel, { fmt: { money: (n) => 'MK ' + n } }, () => 0, [1000, 2000, 5000, 10000]);
  const tier = { finalFare: 2500 };
  let T = { cash: null }; let c = ctx(T, false);
  report('Notes smaller than the fare are not offered', !/data-cash="1000"/.test(c.cashHtml(tier)) && !/data-cash="2000"/.test(c.cashHtml(tier)) && /data-cash="5000"/.test(c.cashHtml(tier)) && /data-cash="EXACT"/.test(c.cashHtml(tier)));
  T = { cash: 5000 }; c = ctx(T, false);
  report('A 5,000 note on a 2,500 fare tells the captain to bring 2,500 change', c.cashNote(tier) === 'I will pay with MK 5000. Please bring MK 2500 change.', c.cashNote(tier));
  T = { cash: 'EXACT' }; c = ctx(T, false);
  report('Exact change says so', c.cashNote(tier) === 'I will pay exact change.');
  T = { cash: 1000 }; c = ctx(T, false); c.cashHtml(tier);
  report('A chosen note that no longer covers the fare is cleared', T.cash === null);
  T = { cash: 5000 }; c = ctx(T, true);
  report('Parcels do not use the cash helper', c.cashHtml(tier) === '' && c.cashNote(tier) === '');
}
report('The cash note goes to the captain in the pickup note and stays within 160 characters', /var cn = cashNote\(tier\); if \(cn\) note = \(cn \+ ' ' \+ note\)\.trim\(\)\.slice\(0, 160\)/.test(ride));
report('The server already accepts a pickup note up to 160 characters', /pickupNote: z\.string\(\)\.max\(160\)/.test(rd('sockets/tripHandlers.js')));
report('The captain app shows the rider note on the offer and the trip', /pickupNote/.test(rd('driver/next/js/dhome.js')) && /pickupNote/.test(rd('driver/next/js/ddrive.js')));

// Accident reports and per-vehicle documents
const app = rd('services/driverApplication.js'), tk = rd('services/supportTicket.js');
report('Accident is a ticket type and is always urgent', /'ACCIDENT'/.test(tk) && /category === 'ACCIDENT'\) priority = 'URGENT'/.test(tk));
report('Both apps offer an accident report', /ACCIDENT/.test(rd('rider/next/js/account2.js')) && /I was in an accident/.test(rd('driver/next/js/daccount.js')));
process.env.FITNESS_NOT_REQUIRED_TYPES = '';
const pp = require.resolve('../lib/prisma'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: new Proxy({}, { get: () => () => { throw new Error('no db'); } }) };
let da = require('../services/driverApplication');
report('By default every vehicle type must give a certificate of fitness', ['MOTO', 'AUTO', 'CAB'].every((t) => da.requiredDocsFor(t).includes('CERTIFICATE_OF_FITNESS')));
process.env.FITNESS_NOT_REQUIRED_TYPES = 'moto';
report('Types the owner lists as exempt are not asked for one, others still are', !da.requiredDocsFor('MOTO').includes('CERTIFICATE_OF_FITNESS') && da.requiredDocsFor('CAB').includes('CERTIFICATE_OF_FITNESS') && da.requiredDocsFor('MOTO').length === da.REQUIRED_DOCS.length - 1);
process.env.FITNESS_NOT_REQUIRED_TYPES = '';
report('A missing fitness expiry is refused for types that need one', /needsFitness\(d\.vehicle && d\.vehicle\.type\) && !v\.fitnessExpiry/.test(app));
console.log(`\nRESULT: ${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
