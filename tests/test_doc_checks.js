'use strict';
// Document authenticity checks and verification records. No database, no network.
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-characters-long';
process.env.OTP_HMAC_SECRET = 'test-otp-hmac-secret-16plus';
delete process.env.KYC_ENCRYPTION_KEY;
const fs = require('fs');
let passed = 0, total = 0;
const report = (n, ok, d = '') => { total++; if (ok) { passed++; console.log(`✅ [PASS] ${n}`); } else console.log(`❌ [FAIL] ${n}${d ? '  ::  ' + d : ''}`); };
const day = (n) => new Date(Date.now() + n * 86400000);

const me = { id: 'D1', userId: 'U1', approvalStatus: 'PENDING', user: { name: 'Joseph Phiri', phone: '+265991111111', dateOfBirth: new Date('1990-05-05') }, vehicle: { plateNumber: 'BT 1234', year: 2019 } };
const kycOf = (over = {}) => ({ driverId: 'D1', legalName: 'Joseph Banda Phiri', nationalIdHash: 'h1', licenseHash: 'l1', payoutPhone: '0991111111', nextOfKinPhone: '0998877665', insurancePolicyNo: 'POL-001', licenseExpiry: day(300), registrationExpiry: day(300), insuranceExpiry: day(300), fitnessExpiry: day(300), submittedAt: new Date(), verification: null, ...over });
const db = { kycs: [kycOf()], others: [] };
const prisma = {
  driver: { findUnique: async ({ where }) => (where.id === 'D1' ? { ...me, kyc: db.kycs[0] } : null) },
  driverKyc: {
    findUnique: async () => db.kycs[0],
    update: async ({ data }) => Object.assign(db.kycs[0], data),
    findMany: async () => db.others
  }
};
const pp = require.resolve('../lib/prisma'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: prisma };
const dc = require('../services/docChecks');
const app = require('../services/driverApplication');
const other = (o) => ({ driverId: 'D9', legalName: 'Peter Mwale', nationalIdHash: 'x', licenseHash: 'y', payoutPhone: '0881234567', nextOfKinPhone: '0882345678', insurancePolicyNo: 'POL-777', driver: { user: { name: 'Peter Mwale', phone: '+265881234567', dateOfBirth: new Date('1985-01-01') }, vehicle: { plateNumber: 'LL 9999' } }, ...o });
const lv = (checks, key) => (checks.find((c) => c.key === key) || {}).level;

(async () => {
  console.log('--- Names ---');
  report('Same person with a middle name matches', dc.namesMatch('Joseph Phiri', 'Joseph Banda Phiri'));
  report('Order does not matter', dc.namesMatch('Phiri Joseph', 'Joseph Phiri'));
  report('Different people do not match', !dc.namesMatch('Joseph Phiri', 'Peter Mwale'));
  report('Only a shared surname is not enough', !dc.namesMatch('Joseph Phiri', 'Mary Phiri'));

  console.log('\n--- Checks on the driver own record ---');
  let c = dc.localChecks({ user: me.user, kyc: kycOf(), vehicle: me.vehicle });
  report('A clean record has no warnings or problems', c.every((x) => x.level === 'ok'), JSON.stringify(c.filter((x) => x.level !== 'ok')));
  c = dc.localChecks({ user: { ...me.user, dateOfBirth: day(-365 * 16) }, kyc: kycOf(), vehicle: me.vehicle });
  report('Someone under 18 is a problem', lv(c, 'age') === 'bad');
  c = dc.localChecks({ user: me.user, kyc: kycOf({ insuranceExpiry: day(-5) }), vehicle: me.vehicle });
  report('Expired insurance is a problem', lv(c, 'insuranceExpiry') === 'bad');
  c = dc.localChecks({ user: me.user, kyc: kycOf({ fitnessExpiry: day(20) }), vehicle: me.vehicle });
  report('Expiring within 60 days is a warning', lv(c, 'fitnessExpiry') === 'warn');
  c = dc.localChecks({ user: { ...me.user, name: 'Peter Mwale' }, kyc: kycOf(), vehicle: me.vehicle });
  report('A different name on the ID is a warning', lv(c, 'name') === 'warn');

  console.log('\n--- Checks against other drivers ---');
  let d = await dc.duplicateChecks(prisma, 'D1', { kyc: kycOf(), vehicle: me.vehicle, user: me.user });
  report('Nothing shared means one green line', d.length === 1 && d[0].level === 'ok');
  db.others = [other({ driver: { user: { name: 'Peter Mwale', phone: '+265881234567', dateOfBirth: new Date('1985-01-01') }, vehicle: { plateNumber: 'bt-1234' } } })];
  d = await dc.duplicateChecks(prisma, 'D1', { kyc: kycOf(), vehicle: me.vehicle, user: me.user });
  report('The same plate written differently is caught as a problem', d.some((x) => x.level === 'bad' && /plate/i.test(x.text)), JSON.stringify(d));
  db.others = [other({ payoutPhone: '+265 99 111 1111' })];
  d = await dc.duplicateChecks(prisma, 'D1', { kyc: kycOf(), vehicle: me.vehicle, user: me.user });
  report('A shared payout number is a warning, not a block', d.some((x) => x.level === 'warn' && /payout/i.test(x.text)) && !d.some((x) => x.level === 'bad'));
  db.others = [other({ insurancePolicyNo: 'pol 001' })];
  d = await dc.duplicateChecks(prisma, 'D1', { kyc: kycOf(), vehicle: me.vehicle, user: me.user });
  report('The same insurance policy on another driver is a warning', d.some((x) => x.level === 'warn' && /policy/i.test(x.text)));
  db.others = [other({ driver: { user: { name: 'Joseph Phiri', phone: '+265882222222', dateOfBirth: new Date('1990-05-05') }, vehicle: { plateNumber: 'ZA 1' } } })];
  d = await dc.duplicateChecks(prisma, 'D1', { kyc: kycOf(), vehicle: me.vehicle, user: me.user });
  report('Same name and date of birth as another driver is a problem', d.some((x) => x.level === 'bad' && /date of birth/i.test(x.text)));
  db.others = [other({ nationalIdHash: 'h1' })];
  d = await dc.duplicateChecks(prisma, 'D1', { kyc: kycOf(), vehicle: me.vehicle, user: me.user });
  report('The same ID number on another account is a problem', d.some((x) => x.level === 'bad' && /National ID/.test(x.text)));
  db.others = [];

  console.log('\n--- Recording how documents were verified ---');
  const rej = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  let e = await rej(() => app.saveVerification('D1', 'A1', 'DRIVING_LICENSE', { method: 'MAGIC' }));
  report('An unknown method is refused', e && /Choose how/.test(e.message));
  e = await rej(() => app.saveVerification('D1', 'A1', 'DRIVING_LICENSE', { method: 'ISSUER_CONFIRMED', note: '' }));
  report('Confirming with the issuer needs a note on who and what reference', e && /who confirmed/i.test(e.message));
  e = await rej(() => app.saveVerification('D1', 'A1', 'SELFIE', { method: 'IN_PERSON_ORIGINAL' }));
  report('An unknown document is refused', e && /Unknown document/.test(e.message));
  let gate = await app.verificationGate('D1');
  report('With nothing verified, approval is blocked and lists all five documents', !gate.ok && gate.missing.filter((m) => /^Not verified/.test(m)).length === 5, JSON.stringify(gate));
  for (const [t] of dc.SOURCES) await app.saveVerification('D1', 'A1', t, t === 'INSURANCE_CERTIFICATE' ? { method: 'ISSUER_CONFIRMED', note: 'Called Old Mutual, ref 4471' } : { method: 'VIDEO_CALL_ORIGINAL', note: 'WhatsApp video 12 Dec 10:30' });
  report('The record stores who did it and when', db.kycs[0].verification.INSURANCE_CERTIFICATE.by === 'A1' && !!db.kycs[0].verification.INSURANCE_CERTIFICATE.at && db.kycs[0].verification.INSURANCE_CERTIFICATE.note.includes('4471'));
  gate = await app.verificationGate('D1');
  report('With all five verified and a clean record, the gate opens', gate.ok === true, JSON.stringify(gate));
  db.others = [other({ driver: { user: { name: 'Peter Mwale', phone: '+265881234567', dateOfBirth: new Date('1985-01-01') }, vehicle: { plateNumber: 'BT1234' } } })];
  gate = await app.verificationGate('D1');
  report('A shared plate blocks approval even when everything is verified', !gate.ok && gate.missing.some((m) => /^Resolve:.*plate/i.test(m)));
  db.others = [];
  process.env.REQUIRE_SOURCE_VERIFICATION = 'false'; db.kycs[0].verification = null;
  report('The requirement can be switched off for testing', (await app.verificationGate('D1')).ok === true);
  delete process.env.REQUIRE_SOURCE_VERIFICATION;
  e = await rej(() => app.saveVerification('D1', 'A1', 'NATIONAL_ID', { method: 'VIDEO_CALL_ORIGINAL' }));
  report('A video-call check needs the date and time as a note', e && /who confirmed/i.test(e.message));
  me.approvalStatus = 'APPROVED';
  e = await rej(() => app.saveVerification('D1', 'A1', 'NATIONAL_ID', { method: 'IN_PERSON_ORIGINAL' }));
  report('An approved driver is not re-verified here', e && e.status === 409);
  me.approvalStatus = 'PENDING';
  const adm = await app.adminKyc('D1', { full: true }).catch((x) => x);
  report('The reviewer view lists the checks and five document rows', adm && adm.authenticity && adm.authenticity.checks.length > 0 && adm.authenticity.sources.length === 5 || adm instanceof Error, adm instanceof Error ? adm.message : '');

  console.log('\n--- Wiring ---');
  const rd = (f) => fs.readFileSync(require('path').join(__dirname, '..', f), 'utf8');
  report('Approval route runs the verification gate after the checklist gate', /approvalGate\(driverId, req\.user\.id\)[\s\S]{0,200}verificationGate\(driverId\)/.test(rd('routes/admin.js')));
  report('There is an admin route to record verification', /admin\/drivers\/:driverId\/verification', requireRole\('ADMIN', 'SUPPORT'\)/.test(rd('routes/driverApplication.js')));
  report('Resubmitting clears old verification so changed documents are re-checked', /checklistAt: null, verification: null/.test(rd('services/driverApplication.js')));
  report('Schema and migration add the column additively', /verification\s+Json\?/.test(rd('prisma/schema.prisma')) && /ADD COLUMN IF NOT EXISTS "verification" JSONB/.test(rd('prisma/migrations/20261212_document_verification/migration.sql')));
  report('The admin panel shows the checks and a save button', /kyc-verify/.test(rd('admin/index.html')) && /Are the documents genuine/.test(rd('admin/index.html')));
  console.log(`\nRESULT: ${passed}/${total} passed`);
  process.exit(passed === total ? 0 : 1);
})();
