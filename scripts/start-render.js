'use strict';
// Start script for hosts with no "pre-deploy" step (Render free plan):
// 1) apply any new database migrations (safe to repeat), 2) start the server.
// If the migration step fails the server still starts only when MIGRATE_OPTIONAL=true, so a bad migration is never silently skipped.
const { spawnSync } = require('child_process');
const path = require('path');

const prisma = path.join(__dirname, '..', 'node_modules', 'prisma', 'build', 'index.js');
console.log('[start] applying database migrations…');
const r = spawnSync(process.execPath, [prisma, 'migrate', 'deploy'], { stdio: 'inherit', env: process.env });
if (r.status !== 0) {
  if (process.env.MIGRATE_OPTIONAL === 'true') console.warn('[start] migrations failed, starting anyway (MIGRATE_OPTIONAL=true)');
  else { console.error('[start] migrations failed (exit ' + r.status + '). Not starting.'); process.exit(r.status || 1); }
} else console.log('[start] migrations are up to date.');
require('../server.js');
