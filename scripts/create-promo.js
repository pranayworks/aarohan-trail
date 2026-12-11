// Creates a promo code in the database named by DATABASE_URL.
//   node scripts/create-promo.js WELCOME PERCENT 10 --first-ride --max-uses 200 --days 30 --note "Welcome offer"
//   node scripts/create-promo.js K500 FIXED 500 --per-user 2 --max-discount 500
// PERCENT can be at most 30 (Aarohan pays the discount out of its 30% commission).
require('dotenv').config();
const prisma = require('../lib/prisma');
const { normalize } = require('../services/promo');

(async () => {
  const [codeArg, kind, valueArg, ...rest] = process.argv.slice(2);
  const flag = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : undefined; };
  const value = parseInt(valueArg, 10);
  if (!codeArg || !['PERCENT', 'FIXED'].includes(kind) || !Number.isFinite(value) || value <= 0) {
    console.log('Usage: node scripts/create-promo.js CODE PERCENT|FIXED VALUE [--first-ride] [--max-uses N] [--per-user N] [--max-discount MWK] [--days N] [--note "text"]');
    process.exit(1);
  }
  if (kind === 'PERCENT' && value > 30) { console.log('A percentage code can be at most 30.'); process.exit(1); }
  const days = flag('--days');
  const promo = await prisma.promoCode.create({ data: {
    code: normalize(codeArg), description: flag('--note') || null, kind, value,
    maxDiscountMWK: flag('--max-discount') ? parseInt(flag('--max-discount'), 10) : null,
    maxUses: flag('--max-uses') ? parseInt(flag('--max-uses'), 10) : null,
    perUserLimit: flag('--per-user') ? parseInt(flag('--per-user'), 10) : 1,
    firstRideOnly: rest.includes('--first-ride'),
    expiresAt: days ? new Date(Date.now() + parseInt(days, 10) * 86400000) : null
  } });
  console.log('Created', promo.code, kind, value, promo.expiresAt ? 'expires ' + promo.expiresAt.toISOString().slice(0, 10) : 'no expiry');
  await prisma.$disconnect();
})().catch((e) => { console.error(e.code === 'P2002' ? 'That code already exists.' : e.message); process.exit(1); });
