// ============================================================================
// Verification video call between an Aarohan reviewer and a driver applicant.
// The video itself goes straight between the two phones/browsers (WebRTC). This file only passes the small setup
// messages (offer, answer, network candidates) and keeps who-is-calling-whom in memory. Plain polling is used because
// an applicant is not yet approved and so is not allowed on the live socket.
// A call lives only in memory: if the server restarts, the call simply ends.
// ============================================================================
const crypto = require('crypto');

const RING_MS = 60 * 1000, MAX_MS = 30 * 60 * 1000, MAX_MSG = 24000, MAX_QUEUE = 300, MAX_CAPTURES = 20;
const sessions = new Map(); // callId -> session

class CallError extends Error { constructor(m, status = 400) { super(m); this.status = status; } }

// Free STUN works for many connections. Mobile networks often need a TURN relay: set WEBRTC_ICE_JSON.
function iceServers() {
  try { const j = JSON.parse(process.env.WEBRTC_ICE_JSON || ''); if (Array.isArray(j) && j.length) return j; } catch (_) { /* default */ }
  return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
}

function sweep(now = Date.now()) {
  for (const [id, s] of sessions) {
    if (s.state === 'RINGING' && now - s.createdAt > RING_MS) s.state = 'NO_ANSWER';
    if (now - s.createdAt > MAX_MS) { s.state = 'ENDED'; }
    if (['NO_ANSWER', 'DECLINED', 'ENDED'].includes(s.state) && now - (s.endedAt || (s.endedAt = now)) > 5 * 60 * 1000) sessions.delete(id);
  }
}

function start({ driverId, driverUserId, adminId, adminName }) {
  sweep();
  for (const s of sessions.values()) if (s.driverId === driverId && ['RINGING', 'ACCEPTED'].includes(s.state)) { s.state = 'ENDED'; s.endedAt = Date.now(); }
  const id = crypto.randomBytes(12).toString('hex');
  const s = { id, driverId, driverUserId, adminId, adminName: adminName || 'Aarohan', state: 'RINGING', createdAt: Date.now(), endedAt: null, seq: 0, toDriver: [], toAdmin: [], captures: 0 };
  sessions.set(id, s);
  return s;
}

function get(callId) { sweep(); return sessions.get(callId) || null; }

function mustAdmin(callId, adminId) {
  const s = get(callId);
  if (!s) throw new CallError('This call is over.', 404);
  if (s.adminId !== adminId) throw new CallError('This call belongs to another reviewer.', 403);
  return s;
}
function mustDriver(callId, userId) {
  const s = get(callId);
  if (!s || s.driverUserId !== userId) throw new CallError('This call is over.', 404);
  return s;
}

// The call a driver is being rung for right now (if any).
function ringingFor(driverUserId) {
  sweep();
  for (const s of sessions.values()) if (s.driverUserId === driverUserId && s.state === 'RINGING') return s;
  return null;
}

function respond(callId, userId, accept) {
  const s = mustDriver(callId, userId);
  if (s.state !== 'RINGING') throw new CallError('This call is no longer ringing.', 409);
  s.state = accept ? 'ACCEPTED' : 'DECLINED';
  if (!accept) s.endedAt = Date.now();
  return s;
}

const KINDS = { admin: ['offer', 'ice'], driver: ['answer', 'ice'] };
function push(s, from, kind, data) {
  if (!KINDS[from].includes(kind)) throw new CallError('Unknown message.');
  if (!['ACCEPTED', 'RINGING'].includes(s.state)) throw new CallError('This call is over.', 409);
  if (JSON.stringify(data || {}).length > MAX_MSG) throw new CallError('Message too large.', 413);
  const q = from === 'admin' ? s.toDriver : s.toAdmin;
  if (q.length >= MAX_QUEUE) throw new CallError('Too many messages.', 429);
  q.push({ seq: ++s.seq, kind, data: data || {} });
}

// Messages waiting for the other side, newer than `since`.
function poll(s, who, since) {
  const q = who === 'admin' ? s.toAdmin : s.toDriver;
  const n = Number(since) || 0;
  return { state: s.state, items: q.filter((m) => m.seq > n), seq: s.seq };
}

function end(s) { if (!['NO_ANSWER', 'DECLINED', 'ENDED'].includes(s.state)) { s.state = 'ENDED'; s.endedAt = Date.now(); } return s; }

function countCapture(s) {
  if (s.captures >= MAX_CAPTURES) throw new CallError('You already took ' + MAX_CAPTURES + ' photos in this call.', 409);
  s.captures++;
}

module.exports = { CallError, iceServers, start, get, mustAdmin, mustDriver, ringingFor, respond, push, poll, end, countCapture, sessions, RING_MS, MAX_CAPTURES };
