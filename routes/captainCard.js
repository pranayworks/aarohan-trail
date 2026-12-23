// ============================================================================
// CAPTAIN ID CARD: proof a captain can show a rider, a police officer or a checkpoint.
//   GET /api/driver/id-card            (captain, logged in) -> their card and a link to the check page
//   GET /api/captain-check/:token/data (public)             -> is this captain approved right now?
//   GET /captain/:token                (public)             -> a small web page that shows the answer
// The link is signed, so it cannot be guessed or edited. The page asks the database every time, so a captain who
// is later suspended shows as NOT approved straight away. It shows first name, vehicle and plate only:
// no phone, no ID number, no address.
// ============================================================================
const express = require('express');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const secret = () => process.env.JWT_SECRET || 'aarohan-platform-secret-lilongwe';
const sign = (id) => crypto.createHmac('sha256', secret()).update('captain:' + id).digest('base64url').slice(0, 22);
const makeToken = (id) => Buffer.from(id).toString('base64url') + '.' + sign(id);
function readToken(token) {
  const [a, sig] = String(token || '').split('.');
  if (!a || !sig) return null;
  let id; try { id = Buffer.from(a, 'base64url').toString('utf8'); } catch (_) { return null; }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const want = sign(id);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  return id;
}

async function describe(driverId) {
  const d = await prisma.driver.findUnique({
    where: { id: driverId },
    select: { approvalStatus: true, user: { select: { name: true, status: true } }, vehicle: { select: { type: true, makeModel: true, color: true, plateNumber: true } } }
  });
  if (!d) return null;
  const approved = d.approvalStatus === 'APPROVED' && d.user && d.user.status === 'ACTIVE';
  return {
    approved,
    name: String((d.user && d.user.name) || 'Captain').split(' ')[0],
    vehicle: d.vehicle ? { type: d.vehicle.type, model: d.vehicle.makeModel || '', color: d.vehicle.color || '', plate: d.vehicle.plateNumber || '' } : null
  };
}

router.get('/driver/id-card', requireAuth, async (req, res) => {
  try {
    if (req.user.role !== 'DRIVER') return res.status(403).json({ error: 'Only captains have an ID card.' });
    const drv = await prisma.driver.findUnique({ where: { userId: req.user.id }, select: { id: true } });
    if (!drv) return res.status(404).json({ error: 'Finish your captain application first.' });
    const card = await describe(drv.id);
    const base = (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const url = `${base}/captain/${makeToken(drv.id)}`;
    let qrSvg = null;
    try { qrSvg = await require('qrcode').toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }); } catch (_) { /* the link still works without the picture */ }
    res.json({ success: true, card, url, qrSvg });
  } catch (err) { res.status(500).json({ error: 'Could not load your ID card.' }); }
});

// Is this trip's captain covered for passengers? Only says yes when ALL of these hold: the captain said their policy covers
// passengers, a reviewer recorded how the insurance certificate was verified, and the policy has not expired. Otherwise no badge.
router.get('/trips/:tripId/insured', requireAuth, async (req, res) => {
  try {
    const trip = await prisma.trip.findFirst({
      where: { id: req.params.tripId, OR: [{ riderId: req.user.id }, { driver: { userId: req.user.id } }] },
      select: { driverId: true }
    });
    if (!trip || !trip.driverId) return res.json({ passengerCover: false });
    const kyc = await prisma.driverKyc.findUnique({ where: { driverId: trip.driverId }, select: { insuranceCover: true, insuranceExpiry: true, verification: true } });
    const rec = kyc && kyc.verification && kyc.verification.INSURANCE_CERTIFICATE;
    const live = kyc && kyc.insuranceExpiry && new Date(kyc.insuranceExpiry).getTime() >= Date.now();
    res.json({ passengerCover: !!(kyc && kyc.insuranceCover === 'PASSENGER' && rec && rec.method && live) });
  } catch (err) { res.json({ passengerCover: false }); }
});

router.get('/captain-check/:token/data', async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const id = readToken(req.params.token);
    if (!id) return res.status(404).json({ error: 'This card is not valid.' });
    const card = await describe(id);
    if (!card) return res.status(404).json({ error: 'This card is not valid.' });
    res.json(card);
  } catch (err) { res.status(500).json({ error: 'Could not check this card.' }); }
});

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Aarohan captain check</title><style>
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#faf8ff;color:#1b1b1b}
main{max-width:460px;margin:0 auto;padding:20px}.card{background:#fff;border:2px solid #e5e2ee;border-radius:18px;padding:20px;margin-top:14px}
.ok{border-color:#1f9d55}.bad{border-color:#c0392b}.big{font-size:26px;font-weight:800;margin:4px 0 8px}
.kv{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid #f0eef6}.kv b{text-align:right}.dim{color:#666;font-size:13px;margin-top:14px}
</style></head><body><main><h1 style="font-size:18px;margin:0">Aarohan captain check</h1>
<div class="card" id="c"><div class="big" id="st">Checking…</div><div id="rows"></div></div>
<div class="dim">This page asks Aarohan right now whether this captain is approved. If it says anything other than Approved, do not ride and tell Aarohan support.</div></main>
<script>
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function row(k,v){return v?'<div class="kv"><span>'+k+'</span><b>'+esc(v)+'</b></div>':''}
fetch('/api/captain-check/'+encodeURIComponent(location.pathname.split('/').pop())+'/data',{cache:'no-store'}).then(function(r){return r.json().then(function(d){return {ok:r.ok,d:d}})}).then(function(x){
  var c=document.getElementById('c'),st=document.getElementById('st');
  if(!x.ok){c.className='card bad';st.textContent=x.d.error||'This card is not valid.';return}
  var d=x.d,v=d.vehicle;c.className='card '+(d.approved?'ok':'bad');
  st.textContent=d.approved?'Approved Aarohan captain':'NOT approved right now';
  document.getElementById('rows').innerHTML=row('Captain',d.name)+(v?row('Vehicle',(v.model+(v.color?', '+v.color:'')).trim())+row('Plate',v.plate):'');
}).catch(function(){document.getElementById('st').textContent='Could not check. Try again with a better signal.'});
</script></body></html>`;

router.get('/captain/:token', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(PAGE);
});

module.exports = router;
module.exports._test = { makeToken, readToken };
