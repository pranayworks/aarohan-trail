// ============================================================================
// SHARE MY TRIP: a private live link a rider can send to family or friends.
//   POST /api/trips/:id/share   (rider, logged in)  -> { url }
//   GET  /api/track/:token      (public)            -> minimal live trip data
//   GET  /track/:token          (public)            -> a small web page that polls the line above
// The link carries an unguessable signature, shows only first name, vehicle, plate, route and live position,
// and stops working 2 hours after the trip ends. No phone numbers, no PIN, no fare.
// ============================================================================
const express = require('express');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const LIVE = ['REQUESTED', 'OFFERED', 'DRIVER_ARRIVING', 'ARRIVED', 'IN_TRANSIT'];
const SHARE_AFTER_END_MS = 2 * 60 * 60 * 1000;

function secret() { return process.env.JWT_SECRET || 'aarohan-platform-secret-lilongwe'; }
function sign(tripId) { return crypto.createHmac('sha256', secret()).update('track:' + tripId).digest('base64url').slice(0, 22); }
function makeToken(tripId) { return Buffer.from(tripId).toString('base64url') + '.' + sign(tripId); }
function readToken(token) {
  const [a, sig] = String(token || '').split('.');
  if (!a || !sig) return null;
  let tripId;
  try { tripId = Buffer.from(a, 'base64url').toString('utf8'); } catch (_) { return null; }
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) return null;
  const want = sign(tripId);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  return tripId;
}

router.post('/trips/:id/share', requireAuth, async (req, res) => {
  try {
    const trip = await prisma.trip.findUnique({ where: { id: req.params.id }, select: { id: true, riderId: true } });
    if (!trip || trip.riderId !== req.user.id) return res.status(404).json({ error: 'Trip not found.' });
    const base = (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    res.json({ success: true, url: `${base}/track/${makeToken(trip.id)}` });
  } catch (err) { res.status(500).json({ error: 'Could not make the link. Try again.' }); }
});

router.get('/track/:token/data', async (req, res) => { // also reachable as /api/track/... via the /api mount below
  return trackData(req, res);
});

async function trackData(req, res) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const tripId = readToken(req.params.token);
    if (!tripId) return res.status(404).json({ error: 'This link is not valid.' });
    const t = await prisma.trip.findUnique({
      where: { id: tripId },
      select: { status: true, serviceType: true, tier: true, pickupAddress: true, dropoffAddress: true, pickupLat: true, pickupLng: true, dropoffLat: true, dropoffLng: true, updatedAt: true,
        driver: { select: { currentLat: true, currentLng: true, lastLocationAt: true, user: { select: { name: true } }, vehicle: { select: { makeModel: true, color: true, plateNumber: true } } } } }
    });
    if (!t) return res.status(404).json({ error: 'This link is not valid.' });
    const live = LIVE.includes(t.status);
    if (!live && Date.now() - new Date(t.updatedAt).getTime() > SHARE_AFTER_END_MS) return res.status(410).json({ error: 'This trip ended a while ago, so the link has stopped.' });
    const d = t.driver;
    const showPos = d && ['DRIVER_ARRIVING', 'ARRIVED', 'IN_TRANSIT'].includes(t.status) && d.currentLat != null;
    res.json({
      status: t.status, live, isParcel: t.serviceType === 'PARCEL',
      from: t.pickupAddress, to: t.dropoffAddress,
      pickup: { lat: t.pickupLat, lng: t.pickupLng }, dropoff: { lat: t.dropoffLat, lng: t.dropoffLng },
      captain: d ? String((d.user && d.user.name) || 'Captain').split(' ')[0] : null,
      vehicle: d && d.vehicle ? { model: d.vehicle.makeModel || '', color: d.vehicle.color || '', plate: d.vehicle.plateNumber || '' } : null,
      position: showPos ? { lat: d.currentLat, lng: d.currentLng, at: d.lastLocationAt } : null
    });
  } catch (err) { res.status(500).json({ error: 'Could not load the trip.' }); }
}

const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Aarohan trip</title><style>
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#faf8ff;color:#1b1b1b}
main{max-width:480px;margin:0 auto;padding:20px}.card{background:#fff;border:1px solid #e5e2ee;border-radius:16px;padding:16px;margin-top:14px}
h1{font-size:20px;margin:0 0 4px}.dim{color:#666;font-size:14px}.big{font-size:22px;font-weight:800;margin:6px 0}
.kv{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid #f0eef6;font-size:14px}.kv:first-child{border-top:0}.kv b{text-align:right}
a.btn{display:block;text-align:center;background:#1b1b1b;color:#fff;text-decoration:none;padding:12px;border-radius:12px;font-weight:700;margin-top:12px}
</style></head><body><main><h1>Aarohan trip</h1><div class="dim" id="sub">Following a trip shared with you</div>
<div class="card"><div class="big" id="st">Loading…</div><div class="dim" id="note"></div><div id="rows"></div><a class="btn" id="map" style="display:none" target="_blank" rel="noopener">Open captain's location on the map</a></div>
<div class="dim" style="margin-top:14px">This link shows the route and the captain's live position only. It stops working a few hours after the trip ends.</div></main>
<script>
var TOKEN=location.pathname.split('/').pop();
var LABEL={REQUESTED:'Finding a captain',OFFERED:'Finding a captain',DRIVER_ARRIVING:'Captain is on the way to pick up',ARRIVED:'Captain has arrived',IN_TRANSIT:'On the trip',COMPLETED:'Trip completed',CANCELLED_BY_RIDER:'Trip cancelled',CANCELLED_BY_DRIVER:'Trip cancelled',NO_DRIVERS:'No captain found',EXPIRED:'Trip ended'};
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function row(k,v){return v?'<div class="kv"><span>'+k+'</span><b>'+esc(v)+'</b></div>':''}
var timer;
function load(){
  fetch('/api/track/'+encodeURIComponent(TOKEN)+'/data',{cache:'no-store'}).then(function(r){return r.json().then(function(d){return {ok:r.ok,d:d}})}).then(function(x){
    if(!x.ok){document.getElementById('st').textContent=x.d.error||'This link is not valid.';document.getElementById('rows').innerHTML='';clearTimeout(timer);return}
    var d=x.d;document.getElementById('st').textContent=LABEL[d.status]||d.status;
    document.getElementById('note').textContent=d.position?('Location updated '+Math.max(0,Math.round((Date.now()-new Date(d.position.at))/1000))+' seconds ago'):'';
    var v=d.vehicle;document.getElementById('rows').innerHTML=row('Captain',d.captain)+(v?row('Vehicle',(v.model+(v.color?', '+v.color:'')).trim())+row('Plate',v.plate):'')+row('From',d.from)+row('To',d.to);
    var m=document.getElementById('map');if(d.position){m.style.display='block';m.href='https://www.openstreetmap.org/?mlat='+d.position.lat+'&mlon='+d.position.lng+'#map=16/'+d.position.lat+'/'+d.position.lng}else m.style.display='none';
    clearTimeout(timer);if(d.live)timer=setTimeout(load,6000);
  }).catch(function(){clearTimeout(timer);timer=setTimeout(load,10000)});
}
load();
</script></body></html>`;

router.get('/track/:token', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(PAGE);
});

module.exports = router;
module.exports._test = { makeToken, readToken };
