// ============================================================================
// DATA RETENTION CLEAN-UP (see docs/data-retention.md and the Privacy Policy, section 6)
// Deletes personal data that has passed its retention period:
//   - GPS route trails (TripLocationPoint) older than DATA_RETENTION_MONTHS (default 12)
//   - Support tickets that were resolved or closed longer ago than that (their messages go with them)
// It does NOT touch trips, ledgers or settlements (kept 7 years for tax), driver documents (kept while the
// driver is active + 3 years) or the admin audit log (append-only).
// Switched OFF by default. Set RETENTION_PURGE_ENABLED=true on Railway to turn it on. While
// RETENTION_PURGE_DRY_RUN is not "false" it only counts and logs what it WOULD delete.
// ============================================================================
const prisma = require('../lib/prisma');

function months() {
  const n = parseInt(process.env.DATA_RETENTION_MONTHS, 10);
  return Number.isFinite(n) && n >= 1 ? n : 12;
}

function cutoffDate(now = new Date()) {
  const d = new Date(now);
  d.setMonth(d.getMonth() - months());
  return d;
}

async function runRetentionPurge({ dryRun = process.env.RETENTION_PURGE_DRY_RUN !== 'false', now = new Date() } = {}) {
  const cutoff = cutoffDate(now);
  const gpsWhere = { recordedAt: { lt: cutoff } };
  const ticketWhere = { status: { in: ['RESOLVED', 'CLOSED'] }, resolvedAt: { lt: cutoff } };
  const result = { dryRun, cutoff: cutoff.toISOString(), gpsPoints: 0, tickets: 0 };
  if (dryRun) {
    result.gpsPoints = await prisma.tripLocationPoint.count({ where: gpsWhere });
    result.tickets = await prisma.supportTicket.count({ where: ticketWhere });
  } else {
    result.gpsPoints = (await prisma.tripLocationPoint.deleteMany({ where: gpsWhere })).count;
    result.tickets = (await prisma.supportTicket.deleteMany({ where: ticketWhere })).count;
  }
  console.log('[Retention]', JSON.stringify(result));
  return result;
}

// Runs once a day (and once shortly after start-up). Does nothing unless RETENTION_PURGE_ENABLED=true.
function startRetentionSchedule() {
  if (process.env.RETENTION_PURGE_ENABLED !== 'true') return null;
  const run = () => runRetentionPurge().catch((err) => console.error('[Retention] failed:', err.message));
  setTimeout(run, 5 * 60 * 1000).unref();
  return setInterval(run, 24 * 60 * 60 * 1000).unref();
}

module.exports = { runRetentionPurge, startRetentionSchedule, cutoffDate };
