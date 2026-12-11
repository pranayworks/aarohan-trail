// Exports every English -> Chichewa phrase from shared/i18n-ny.js to a CSV a Malawian speaker can review.
// Run: node scripts/export-chichewa-review.js   (writes docs/chichewa-review.csv)
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'shared', 'i18n-ny.js'), 'utf8');
const m = src.match(/var D = (\{[\s\S]*?\});\s*\n/);
let dict = null;
try { dict = m && JSON.parse(m[1]); } catch (e) { /* handled below */ }
if (!dict || !Object.keys(dict).length) { console.error('Could not read the dictionary from shared/i18n-ny.js'); process.exit(1); }
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const rows = ['English,Chichewa (current),Corrected Chichewa (reviewer fills this),Notes'];
for (const [en, ny] of Object.entries(dict)) rows.push([q(en), q(ny), '""', '""'].join(','));
const out = path.join(__dirname, '..', 'docs', 'chichewa-review.csv');
fs.writeFileSync(out, '﻿' + rows.join('\n') + '\n');
console.log('Wrote ' + (rows.length - 1) + ' phrases to ' + out);
