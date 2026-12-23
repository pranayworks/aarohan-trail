'use strict';
// Captain boost money, cancellation fee, rider no-show, captain ID card, public share links. No database needed.
const fs = require('fs'), path = require('path');
let passed = 0, total = 0;
const report = (n, ok, d = '') => { total++; if (ok) { passed++; console.log(`✅ [PASS] ${n}`); } else console.log(`❌ [FAIL] ${n}${d ? '  ::  ' + d : ''}`); };
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
['BOOST_MAX_MWK', 'CANCEL_FEE_MWK', 'CANCEL_GRACE_MINUTES', 'NO_SHOW_WAIT_MINUTES'].forEach((k) => delete process.env[k]);
const R = require('../services/tripRules');
const min = (m) => new Date(Date.now() - m * 60000);

// ---- boost
report('Boost is in whole hundreds', R.clampBoost(550) === 500 && R.clampBoost(1000) === 1000);
report('Boost is never negative or junk', R.clampBoost(-300) === 0 && R.clampBoost('abc') === 0 && R.clampBoost(undefined) === 0);
report('Boost has a ceiling (default MK 5,000)', R.clampBoost(99999) === 5000 && R.boostMax() === 5000);
process.env.BOOST_MAX_MWK = '3000'; report('The ceiling can be changed', R.clampBoost(99999) === 3000); delete process.env.BOOST_MAX_MWK;

// ---- cancellation fee
const base = { driverId: 'D1', status: 'DRIVER_ARRIVING', acceptedAt: min(1) };
report('Cancelling while still searching is free', R.riderCancelFee({ status: 'REQUESTED', driverId: null }) === 0);
report('Cancelling in the first 2 minutes after a captain accepts is free', R.riderCancelFee(base) === 0);
report('Cancelling after the grace time costs the fee', R.riderCancelFee({ ...base, acceptedAt: min(3) }) === 1000);
report('Cancelling once the captain has arrived costs the fee', R.riderCancelFee({ driverId: 'D1', status: 'ARRIVED', arrivedAt: min(1) }) === 1000);
report('A captain cancelling never charges the rider (fee is rider-only in the handler)', /isRider \? require\('\.\.\/services\/tripRules'\)\.riderCancelFee\(trip\) : 0/.test(rd('sockets/tripHandlers.js')));
process.env.CANCEL_FEE_MWK = '1500'; report('The fee can be changed', R.riderCancelFee({ driverId: 'D1', status: 'ARRIVED' }) === 1500); delete process.env.CANCEL_FEE_MWK;

// ---- no-show
report('No-show is refused before 5 minutes', R.noShowStatus({ status: 'ARRIVED', arrivedAt: min(2) }).ok === false);
report('No-show is allowed after 5 minutes', R.noShowStatus({ status: 'ARRIVED', arrivedAt: min(6) }).ok === true);
report('No-show needs the captain to be at the pickup', R.noShowStatus({ status: 'DRIVER_ARRIVING', arrivedAt: min(10) }).ok === false && R.noShowStatus({ status: 'IN_TRANSIT', arrivedAt: min(10) }).ok === false);
report('Remaining wait is reported', Math.round(R.noShowStatus({ status: 'ARRIVED', arrivedAt: min(2) }).remainingMs / 60000) === 3);

// ---- handlers
const th = rd('sockets/tripHandlers.js');
report('A trip request can carry a boost, and it is clamped on the server', /boostMWK: z\.number\(\)/.test(th) && /driverTipMWK: require\('\.\.\/services\/tripRules'\)\.clampBoost\(reqData\.boostMWK\)/.test(th));
report('Only the rider of a still-searching trip can add money', /trip:boost/.test(th) && /riderId: socket\.userId, status: \{ in: \['REQUESTED', 'OFFERED'\] \}, driverId: null/.test(th));
report('Only the assigned captain can mark a no-show, and only from ARRIVED', /trip:no_show/.test(th) && /driverId: socket\.driverId, status: 'ARRIVED'/.test(th));
report('The no-show wait is checked on the server', /noShowStatus\(trip\)/.test(th) && /if \(!st\.ok\) throw/.test(th));
report('A no-show records the fee on the trip', /cancellationFeeMWK: rules\.cancelFeeMWK\(\)/.test(th));

// ---- captain ID card
const pp = require.resolve('../lib/prisma'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: new Proxy({}, { get: () => () => { throw new Error('no db'); } }) };
const cc = require('../routes/captainCard');
const id = '123e4567-e89b-12d3-a456-426614174000';
const tok = cc._test.makeToken(id);
report('A captain card link verifies', cc._test.readToken(tok) === id);
report('A changed link is refused', cc._test.readToken(tok.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'))) === null && cc._test.readToken('x.y') === null && cc._test.readToken('') === null);
report('A link for another captain cannot be made by editing the id', cc._test.readToken(Buffer.from('223e4567-e89b-12d3-a456-426614174000').toString('base64url') + '.' + tok.split('.')[1]) === null);
const src = rd('routes/captainCard.js');
report('The public check page shows no phone, ID number or address', !/phone|nationalId|address/i.test(src.replace(/no phone, no ID number, no address/, '')));
report('The public check asks the database each time, so a suspended captain shows as not approved', /approvalStatus === 'APPROVED' && d\.user && d\.user\.status === 'ACTIVE'/.test(src));

// ---- server wiring
const sv = rd('server.js');
report('The share-trip and captain-check data links are reachable without logging in', /\(track\|captain-check\)\\\/\[\^\/\]\+\\\/data/.test(sv));
report('Only GET is allowed on those public links', /req\.method === 'GET' && \/\^/.test(sv));
const re = /^\/(track|captain-check)\/[^/]+\/data$/;
report('The public pattern matches the data links and nothing wider', re.test('/track/abc.def/data') && re.test('/captain-check/abc.def/data') && !re.test('/track/abc/data/x') && !re.test('/trips/1') && !re.test('/driver/id-card'));
report('The captain card routes are mounted', /captainCardRouter/.test(sv));

// ---- apps
const ride = rd('rider/next/js/ride.js'), drv = rd('driver/next/js/ddrive.js'), home = rd('driver/next/js/dhome.js');
report('Rider can add money after 20 seconds of searching', /s >= 20 && boostEl\.classList\.contains\('hide'\)/.test(ride) && /trip:boost/.test(ride));
report('The no-captain sheet lets the rider add money and search again with the same trip', /boostMWK: R\.boost/.test(ride) && /R\.lastReq/.test(ride));
report('The cancel sheet warns about a possible fee', /cancellation fee may apply/.test(ride));
report('The rider is told when the captain location is old', /Captain location last updated/.test(ride) && /age > 25/.test(ride));
report('Captain sees the extra money on the offer', /extra from the rider/.test(home));
report('Captain gets a "Rider not here" button with a countdown', /id="noshow"/.test(drv) && /WAIT = 5 \* 60000/.test(drv));
report('The state store passes the boost to the server', /boostMWK: params\.boostMWK/.test(rd('shared/state.js')));
report('Captain app has an ID card screen', /AR\.register\('id-card'/.test(rd('driver/next/js/daccount.js')));
console.log(`\nRESULT: ${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
