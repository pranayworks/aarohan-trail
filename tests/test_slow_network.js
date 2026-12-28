// Slow-network (3G) checks. Offline, no database. Run: node tests/test_slow_network.js
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(root, f)), { level: 9 }).length;

for (const app of ['rider', 'driver']) {
  const html = rd(app + '/next/index.html');
  ok(!/i18n-ny\.js/.test(html), app + ': Chichewa phrase book is not in the first load');
  const srcs = [...html.matchAll(/src="([^"?]+\.js)/g)].map((m) => m[1]);
  let total = 0;
  for (const s of srcs) {
    const f = s.startsWith('/') ? s.slice(1) : path.posix.join(app, 'next', s);
    if (fs.existsSync(path.join(root, f))) total += gz(f);
  }
  console.log('     ' + app + ' first-load JS (gzip): ' + Math.round(total / 1024) + ' KB');
  ok(total < 150 * 1024, app + ': first-load own JS under 150 KB gzipped');
}
ok(/AR\.lang\.loadNy/.test(rd('rider/next/js/i18n.js')), 'Chichewa loads on demand');
ok(/cur === 'ny'/.test(rd('rider/next/js/i18n.js')) && /loadNy\(\); \}, 0\)/.test(rd('rider/next/js/i18n.js')), 'saved Chichewa choice loads at start');
const auth = rd('shared/auth.js');
ok(/_timedFetch/.test(auth) && /AbortController/.test(auth), 'API requests time out instead of hanging');
ok(/90000/.test(auth), 'photo uploads get a longer limit');
ok(/method !== 'GET'\) throw err/.test(auth), 'only plain reads are retried automatically');
const st = rd('shared/state.js');
ok(/reconnectionAttempts: Infinity/.test(st), 'socket never gives up');
ok(/addEventListener\('online'/.test(st) && /visibilitychange/.test(st), 'socket reconnects when signal returns / app reopened');
const srv = rd('server.js');
ok(/RENDER_GIT_COMMIT/.test(srv), 'build id stable per deploy on Render');
ok(/gzipText/.test(srv), 'text compression on');
ok(/immutable: true/.test(srv), 'versioned files cached for a year');
const sw = rd('rider/next/sw.js');
ok(!/cache\.put|caches\.open/.test(sw), 'service worker never caches rides or prices');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
