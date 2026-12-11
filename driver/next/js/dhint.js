// Aarohan Captain: "Move to a busier place". If a captain waits online for 10 minutes in the same spot with no
// ride offers, suggest the nearest area (within 10 km) where riders have been asking for rides.
(function () {
  'use strict';
  var WAIT_MS = 10 * 60 * 1000, MOVE_M = 300, CHECK_MS = 20000;
  var anchor = null, lastHint = 0, wrapped = false, asking = false;

  function meters(a, b) {
    var R = 6371000, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function reset(c) { anchor = c ? { lat: c.lat, lng: c.lng, since: Date.now() } : null; }

  async function check() {
    if (!window.AR || !AR.D || !AR.D.online) { anchor = null; return; }
    var c = AR.D.coords;
    if (!c || c.lat == null || c.lng == null) return;
    // an offer arriving means there is demand here: start counting again
    if (!wrapped && typeof AR.D.showOffer === 'function') {
      var orig = AR.D.showOffer; wrapped = true;
      AR.D.showOffer = function () { reset(AR.D.coords); return orig.apply(this, arguments); };
    }
    if (!anchor || meters(anchor, c) > MOVE_M) { reset(c); return; }
    if (asking || Date.now() - anchor.since < WAIT_MS || Date.now() - lastHint < WAIT_MS) return;
    asking = true;
    try {
      var r = await AR.api('/driver/better-spot?lat=' + c.lat + '&lng=' + c.lng);
      lastHint = Date.now();
      var s = r && r.spot;
      if (!s) return;
      var when = s.windowHours <= 2 ? 'in the last 2 hours' : 'today';
      var yes = await AR.confirm({
        title: 'Few rides here',
        body: 'You have waited about 10 minutes here with no ride requests. ' + s.requests + ' riders asked for rides ' + when + ' about ' + s.distanceKm + ' km to the ' + s.direction + '. Moving there may get you more trips.',
        yes: 'Show me on the map', no: 'Stay here'
      });
      anchor.since = Date.now();
      if (yes) window.open('https://www.openstreetmap.org/?mlat=' + s.lat + '&mlon=' + s.lng + '#map=15/' + s.lat + '/' + s.lng, '_blank', 'noopener');
    } catch (_) { /* a hint is optional */ }
    finally { asking = false; }
  }

  setInterval(check, CHECK_MS);
})();
