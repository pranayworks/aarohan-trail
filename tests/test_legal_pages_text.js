'use strict';
// Complaints page, captain agreement, larger-text setting and the passenger-insurance badge. No database needed.
const fs = require('fs'), path = require('path');
let passed = 0, total = 0;
const report = (n, ok, d = '') => { total++; if (ok) { passed++; console.log(`✅ [PASS] ${n}`); } else console.log(`❌ [FAIL] ${n}${d ? '  ::  ' + d : ''}`); };
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

for (const [f, name] of [['legal/complaints.md', 'Complaints page'], ['legal/driver-agreement.md', 'Captain agreement']]) {
  const t = rd(f);
  report(name + ' exists and is clearly marked DRAFT for a lawyer', /DRAFT NOTICE/.test(t) && /not yet reviewed by a lawyer/.test(t));
  report(name + ' leaves unknown details as placeholders, not invented facts', /\[[A-Z_ ]+\]/.test(t));
}
const lg = rd('routes/legal.js');
report('Both pages are served at /legal/…', /\['complaints'/.test(lg) && /\['driver-agreement'/.test(lg) && /'\/legal\/' \+ slug/.test(lg));
const about = rd('rider/next/js/account.js');
report('The About screen (used by both apps) links to both pages', /href="\/legal\/complaints"/.test(about) && /href="\/legal\/driver-agreement"/.test(about));
report('The agreement says captains keep the rest and extra rider money goes fully to them', /goes fully to you/.test(rd('legal/driver-agreement.md')));
report('The agreement does not state a fixed commission (owner fills it in)', /\[COMMISSION_PERCENT\]/.test(rd('legal/driver-agreement.md')));

// larger text
for (const [idx, css, js] of [['rider/next/index.html', 'rider/next/css/app.css', 'rider/next/js/account.js'], ['driver/next/index.html', 'driver/next/css/driver.css', 'driver/next/js/daccount.js']]) {
  const app = idx.split('/')[0];
  report(`${app}: larger text is applied before the screen draws`, /aarohan_bigtext/.test(rd(idx)) && /data-bigtext/.test(rd(idx)));
  report(`${app}: larger text has styles`, /:root\[data-bigtext\] \.btn/.test(rd(css)));
  report(`${app}: larger text can be switched on and off in Settings and is remembered`, /id="bigtext"/.test(rd(js)) && /localStorage\.setItem\('aarohan_bigtext'/.test(rd(js)));
}

// insurance badge
const cc = rd('routes/captainCard.js'), ride = rd('rider/next/js/ride.js');
report('Badge needs passenger cover + a recorded check of the certificate + an unexpired policy', /insuranceCover === 'PASSENGER' && rec && rec\.method && live/.test(cc));
report('Only the rider or captain of that trip can ask', /OR: \[\{ riderId: req\.user\.id \}, \{ driver: \{ userId: req\.user\.id \} \}\]/.test(cc));
report('Any error means no badge, never a false badge', /catch \(err\) \{ res\.json\(\{ passengerCover: false \}\); \}/.test(cc));
report('The rider app shows the badge only when the server says so', /display:' \+ \(R\.insuredFor === \(t\.id \|\| ''\) && R\.insured \? 'block' : 'none'\)/.test(ride) && /passengerCover/.test(ride));
report('Parcels do not show an insurance badge', /!isParcel && t\.id && R\.insuredFor !== t\.id/.test(ride));
console.log(`\nRESULT: ${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
