// ============================================================================
// Is this driver's paperwork genuine?
// Software cannot tell a good fake from an original (a photo of a fake document looks like a photo of a real one).
// So this does two honest things:
//   1. Automatic checks: things that do not add up (names, ages, dates, the same plate / phone / policy on another account).
//   2. A record of HOW a person verified each document (original seen in person, or confirmed with the issuer),
//      which approval requires. Nothing here claims to detect forgery by itself.
// ============================================================================

const SOURCES = [
  ['NATIONAL_ID', 'National ID'],
  ['DRIVING_LICENSE', 'Driving licence'],
  ['VEHICLE_REGISTRATION', 'Vehicle registration book'],
  ['INSURANCE_CERTIFICATE', 'Insurance certificate'],
  ['CERTIFICATE_OF_FITNESS', 'Certificate of fitness']
];
const METHODS = {
  VIDEO_CALL_ORIGINAL: 'Original shown live on a video call',
  IN_PERSON_ORIGINAL: 'Original document seen in person',
  ISSUER_CONFIRMED: 'Confirmed with the issuer (DRTSS, the insurer or the National Registration Bureau)',
  OFFICIAL_SYSTEM: 'Checked in an official system'
};
// These need a short note: who confirmed it and any reference, or the date and time of the video call.
const NEEDS_NOTE = new Set(['ISSUER_CONFIRMED', 'OFFICIAL_SYSTEM', 'VIDEO_CALL_ORIGINAL']);

class CheckError extends Error { constructor(m, status = 400) { super(m); this.status = status; } }

const normPlate = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const normPhone = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : d; };
const normText = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const tokens = (s) => String(s || '').toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((t) => t.length > 1);
const dayMs = 86400000;
const toMs = (d) => (d ? new Date(d).getTime() : NaN);

// Do two names plausibly belong to the same person? (Order and a missing middle name are fine.)
function namesMatch(a, b) {
  const x = tokens(a), y = tokens(b);
  if (!x.length || !y.length) return false;
  const [small, big] = x.length <= y.length ? [x, y] : [y, x];
  const shared = small.filter((t) => big.includes(t)).length;
  return small.length === 1 ? shared === 1 : shared >= 2 && shared >= Math.min(small.length, 2);
}

const ageOn = (dob, now) => { const d = new Date(dob); let a = now.getFullYear() - d.getFullYear(); const m = now.getMonth() - d.getMonth(); if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--; return a; };

// Checks that need only this driver's own record. Level: ok | warn | bad. Only "bad" blocks approval.
function localChecks({ user, kyc, vehicle }, now = new Date()) {
  const out = [];
  if (!kyc) return [{ key: 'no_kyc', level: 'bad', text: 'The identity details have not been saved yet.' }];
  if (user && user.name) {
    out.push(namesMatch(user.name, kyc.legalName)
      ? { key: 'name', level: 'ok', text: 'The account name and the legal name on the ID look like the same person.' }
      : { key: 'name', level: 'warn', text: 'The account name "' + user.name + '" and the legal name "' + kyc.legalName + '" do not look alike. Check the ID.' });
  }
  if (user && user.dateOfBirth) {
    const age = ageOn(user.dateOfBirth, now);
    out.push(age < 18 ? { key: 'age', level: 'bad', text: 'The date of birth makes this person ' + age + ' years old. Drivers must be 18 or older.' }
      : age > 75 ? { key: 'age', level: 'warn', text: 'Age ' + age + '. Confirm the driver is fit to drive for a living.' }
      : { key: 'age', level: 'ok', text: 'Age ' + age + ' is acceptable.' });
  } else out.push({ key: 'age', level: 'warn', text: 'No date of birth on the account, so age could not be checked.' });
  const dated = [['licenseExpiry', 'Driving licence'], ['registrationExpiry', 'Vehicle registration'], ['insuranceExpiry', 'Insurance'], ['fitnessExpiry', 'Certificate of fitness']];
  for (const [f, label] of dated) {
    const left = Math.floor((toMs(kyc[f]) - now.getTime()) / dayMs);
    if (Number.isNaN(left)) out.push({ key: f, level: 'warn', text: label + ': no expiry date given.' });
    else if (left < 0) out.push({ key: f, level: 'bad', text: label + ' expired ' + Math.abs(left) + ' days ago.' });
    else if (left < 60) out.push({ key: f, level: 'warn', text: label + ' expires in ' + left + ' days. The driver will have to renew soon.' });
    else out.push({ key: f, level: 'ok', text: label + ' is valid for ' + left + ' more days.' });
  }
  if (vehicle && vehicle.year) {
    const age = now.getFullYear() - vehicle.year;
    if (vehicle.year > now.getFullYear() + 1 || vehicle.year < 1980) out.push({ key: 'vehicleYear', level: 'warn', text: 'The vehicle year ' + vehicle.year + ' looks wrong.' });
    else if (age > 20) out.push({ key: 'vehicleYear', level: 'warn', text: 'The vehicle is ' + age + ' years old. Check it carefully.' });
  }
  return out;
}

// Checks against every other driver. A plate or ID already used by another account is "bad". Shared phone numbers or
// policies are "warn" because a family or a small fleet can share them, but the reviewer must look.
async function duplicateChecks(prisma, driverId, { kyc, vehicle, user }) {
  const out = [];
  if (!kyc) return out;
  const others = await prisma.driverKyc.findMany({ where: { NOT: { driverId } }, select: { driverId: true, legalName: true, nationalIdHash: true, licenseHash: true, payoutPhone: true, nextOfKinPhone: true, insurancePolicyNo: true, driver: { select: { user: { select: { name: true, phone: true, dateOfBirth: true } }, vehicle: { select: { plateNumber: true } } } } } });
  const who = (o) => (o.driver && o.driver.user && o.driver.user.name) || o.legalName || 'another driver';
  const plate = vehicle && normPlate(vehicle.plateNumber);
  const dup = (flt, level, text) => { const hit = others.filter(flt); if (hit.length) out.push({ key: 'dup', level, text: text(hit.map(who).join(', ')) }); };
  dup((o) => o.nationalIdHash === kyc.nationalIdHash || o.licenseHash === kyc.licenseHash, 'bad', (n) => 'The same National ID or licence number is already on the account of ' + n + '.');
  if (plate) dup((o) => o.driver && o.driver.vehicle && normPlate(o.driver.vehicle.plateNumber) === plate, 'bad', (n) => 'The plate ' + vehicle.plateNumber + ' is already registered to ' + n + '.');
  const pol = normText(kyc.insurancePolicyNo);
  if (pol) dup((o) => normText(o.insurancePolicyNo) === pol, 'warn', (n) => 'The insurance policy number is also used by ' + n + '. Fine for one owner with several vehicles, otherwise suspicious.');
  const pay = normPhone(kyc.payoutPhone);
  if (pay) dup((o) => normPhone(o.payoutPhone) === pay, 'warn', (n) => 'The payout number is also the payout number of ' + n + '. Check who owns it.');
  if (pay) dup((o) => o.driver && o.driver.user && normPhone(o.driver.user.phone) === pay, 'warn', (n) => 'The payout number is the login phone of ' + n + '.');
  const kin = normPhone(kyc.nextOfKinPhone);
  if (kin) dup((o) => normPhone(o.nextOfKinPhone) === kin, 'warn', (n) => 'The next of kin phone is also used by ' + n + '.');
  if (user && user.dateOfBirth) {
    const dob = new Date(user.dateOfBirth).toISOString().slice(0, 10);
    dup((o) => o.driver && o.driver.user && o.driver.user.dateOfBirth && new Date(o.driver.user.dateOfBirth).toISOString().slice(0, 10) === dob && namesMatch(o.driver.user.name, user.name), 'bad', (n) => 'A driver with the same name and date of birth already exists: ' + n + '.');
  }
  if (!out.length) out.push({ key: 'dup', level: 'ok', text: 'No other driver shares this ID, licence, plate, payout number, next of kin or policy number.' });
  return out;
}

// Everything the reviewer sees: automatic checks plus the saved verification records.
async function authenticity(prisma, driverId, rec) {
  const checks = localChecks(rec);
  try { checks.push(...await duplicateChecks(prisma, driverId, rec)); }
  catch (_) { checks.push({ key: 'dup', level: 'warn', text: 'The check against other drivers could not run. Try again.' }); }
  const v = (rec.kyc && rec.kyc.verification) || {};
  return { checks, sources: SOURCES.map(([type, label]) => ({ type, label, ...(v[type] ? { method: v[type].method, note: v[type].note || '', by: v[type].by, at: v[type].at } : {}) })), methods: METHODS };
}

// Approval needs: every document verified by a person, and no "bad" automatic finding.
function gateProblems(kyc, checks) {
  const missing = [];
  const v = (kyc && kyc.verification) || {};
  for (const [type, label] of SOURCES) if (!v[type] || !METHODS[v[type].method]) missing.push('Not verified yet (how was it checked?): ' + label);
  for (const c of checks || []) if (c.level === 'bad') missing.push('Resolve: ' + c.text);
  return missing;
}

function cleanVerification(item, input) {
  if (!SOURCES.some(([t]) => t === item)) throw new CheckError('Unknown document.');
  const method = input && input.method;
  if (!METHODS[method]) throw new CheckError('Choose how it was verified.');
  const note = String((input && input.note) || '').trim().slice(0, 200);
  if (NEEDS_NOTE.has(method) && note.length < 3) throw new CheckError('Write who confirmed it and any reference number.');
  return { method, note };
}

module.exports = { SOURCES, METHODS, CheckError, namesMatch, normPlate, normPhone, localChecks, duplicateChecks, authenticity, gateProblems, cleanVerification };
