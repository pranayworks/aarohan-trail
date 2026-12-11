// Aarohan Captain: verification video call. While an application is waiting for review, the app quietly checks every few
// seconds whether an Aarohan reviewer is calling. If so, a full-screen "Answer / Decline" card appears. The video goes
// directly between the phones; the server only passes the setup messages.
(function () {
  'use strict';
  var RING_POLL_MS = 6000, SIG_POLL_MS = 1500;
  var busy = false, ringTimer = null, pc = null, stream = null, sigTimer = null, box = null, callId = null, seq = 0, ended = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function waiting() { return window.AR && AR.D && AR.D.app && AR.D.app.approvalStatus === 'PENDING' && AR.D.app.submitted; }
  function post(path, body) { return AR.api(path, { method: 'POST', body: body || {} }); }

  function overlay(html) {
    if (!box) { box = document.createElement('div'); box.id = 'verify-call'; box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#12161c;color:#fff;display:flex;flex-direction:column;font-family:inherit'; document.body.appendChild(box); }
    box.innerHTML = html;
  }
  function closeOverlay() { if (box) { box.remove(); box = null; } }

  function cleanup() {
    ended = true;
    if (sigTimer) { clearInterval(sigTimer); sigTimer = null; }
    try { if (pc) pc.close(); } catch (_) {} pc = null;
    try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (_) {} stream = null;
    busy = false; callId = null; seq = 0;
  }

  async function ringCheck() {
    if (busy || document.hidden || !waiting()) return;
    var r;
    try { r = await AR.api('/driver/verification-call'); } catch (_) { return; }
    if (!r || !r.ringing) return;
    busy = true; ended = false;
    ring(r.ringing);
  }

  function ring(c) {
    callId = c.callId;
    try { if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]); } catch (_) {}
    overlay('<div style="margin:auto;text-align:center;padding:28px"><div style="font-size:15px;opacity:.7">Aarohan verification call</div><h2 style="font-size:26px;margin:10px 0 6px">' + esc(c.from) + ' is calling</h2><p style="opacity:.8;max-width:300px;margin:0 auto 26px">Keep your original ID, driving licence, vehicle registration, insurance and certificate of fitness ready. Find good light.</p><div style="display:flex;gap:14px;justify-content:center"><button id="vc-no" style="padding:14px 22px;border-radius:999px;border:0;background:#B3261E;color:#fff;font-weight:800;font-size:16px">Decline</button><button id="vc-yes" style="padding:14px 26px;border-radius:999px;border:0;background:#1B8A4B;color:#fff;font-weight:800;font-size:16px">Answer</button></div></div>');
    var ringExpire = setTimeout(function () { if (busy && !pc) { cleanup(); closeOverlay(); } }, 62000);
    document.getElementById('vc-no').onclick = async function () { clearTimeout(ringExpire); try { await post('/driver/verification-call/' + callId + '/respond', { accept: false }); } catch (_) {} cleanup(); closeOverlay(); };
    document.getElementById('vc-yes').onclick = async function () { clearTimeout(ringExpire); answer(c); };
  }

  async function answer(c) {
    overlay('<div style="margin:auto;text-align:center"><div class="spinner"></div><p>Connecting...</p></div>');
    var ice = c.ice;
    try {
      var vid = { facingMode: 'user', width: { ideal: 640 } };
      try { stream = await navigator.mediaDevices.getUserMedia({ video: vid, audio: true }); }
      catch (e1) { stream = await navigator.mediaDevices.getUserMedia({ video: vid, audio: false }); } // no microphone allowed: video still works
    } catch (e) {
      try { await post('/driver/verification-call/' + callId + '/respond', { accept: false }); } catch (_) {}
      overlay('<div style="margin:auto;text-align:center;padding:28px"><h3>Camera or microphone blocked</h3><p style="opacity:.8">Allow the camera and microphone for Aarohan Captain, then ask the reviewer to call again.</p><button id="vc-ok" style="margin-top:14px;padding:12px 22px;border-radius:999px;border:0;background:#fff;color:#12161c;font-weight:800">OK</button></div>');
      document.getElementById('vc-ok').onclick = function () { cleanup(); closeOverlay(); };
      return;
    }
    try { var r = await post('/driver/verification-call/' + callId + '/respond', { accept: true }); ice = r.ice || ice; } catch (e) { cleanup(); closeOverlay(); return; }
    pc = new RTCPeerConnection({ iceServers: ice || [] });
    stream.getTracks().forEach(function (t) { pc.addTrack(t, stream); });
    overlay('<video id="vc-remote" autoplay playsinline style="flex:1;width:100%;object-fit:cover;background:#000"></video><video id="vc-self" autoplay playsinline muted style="position:absolute;top:14px;right:14px;width:96px;height:128px;object-fit:cover;border-radius:12px;border:2px solid #fff;background:#000"></video><div style="position:absolute;left:0;right:0;bottom:0;padding:16px;background:linear-gradient(transparent,rgba(0,0,0,.7));text-align:center"><div id="vc-msg" style="font-size:14px;margin-bottom:10px">Connecting to Aarohan...</div><button id="vc-end" style="padding:13px 26px;border-radius:999px;border:0;background:#B3261E;color:#fff;font-weight:800">End call</button></div>');
    document.getElementById('vc-self').srcObject = stream;
    var remote = document.getElementById('vc-remote'), msg = document.getElementById('vc-msg');
    pc.ontrack = function (e) { remote.srcObject = e.streams[0]; msg.textContent = 'Hold each original document to the camera when asked. Tilt it slightly so the reviewer sees it clearly.'; };
    pc.onicecandidate = function (e) { if (e.candidate) post('/driver/verification-call/' + callId + '/signal', { kind: 'ice', data: e.candidate }).catch(function () {}); };
    pc.onconnectionstatechange = function () { if (pc && (pc.connectionState === 'failed')) msg.textContent = 'The connection is weak. Move to better signal, or answer the reviewer on the phone.'; };
    document.getElementById('vc-end').onclick = async function () { try { await post('/driver/verification-call/' + callId + '/end'); } catch (_) {} cleanup(); closeOverlay(); };
    sigTimer = setInterval(async function () {
      if (ended || !callId) return;
      try {
        var p = await AR.api('/driver/verification-call/' + callId + '/poll?since=' + seq);
        if (['ENDED', 'DECLINED', 'NO_ANSWER'].indexOf(p.state) >= 0) { cleanup(); overlay('<div style="margin:auto;text-align:center;padding:28px"><h3>The call has ended</h3><p style="opacity:.8">Thank you. We will tell you in the app when your application is reviewed.</p><button id="vc-ok" style="margin-top:14px;padding:12px 22px;border-radius:999px;border:0;background:#fff;color:#12161c;font-weight:800">OK</button></div>'); document.getElementById('vc-ok').onclick = closeOverlay; return; }
        for (var i = 0; i < p.items.length; i++) {
          var m = p.items[i]; seq = Math.max(seq, m.seq);
          if (m.kind === 'offer') { await pc.setRemoteDescription(m.data); var a = await pc.createAnswer(); await pc.setLocalDescription(a); await post('/driver/verification-call/' + callId + '/signal', { kind: 'answer', data: { type: a.type, sdp: a.sdp } }); }
          else if (m.kind === 'ice') { try { await pc.addIceCandidate(m.data); } catch (_) {} }
        }
      } catch (_) { /* a missed poll is retried */ }
    }, SIG_POLL_MS);
  }

  function boot() {
    if (!window.AR || !AR.api || !navigator.mediaDevices || typeof RTCPeerConnection === 'undefined') return;
    if (ringTimer) return;
    ringTimer = setInterval(ringCheck, RING_POLL_MS);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  setTimeout(boot, 3000);
})();
