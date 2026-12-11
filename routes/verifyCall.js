// Verification video call: an Aarohan reviewer calls a driver applicant, and can save still photos of the live video.
const express = require('express');
const { z } = require('zod');
const multer = require('multer');
const prisma = require('../lib/prisma');
const { requireRole, validateBody } = require('../middleware/auth');
const calls = require('../services/verifyCall');
const rules = require('../services/documentRules');
const supabaseStorage = require('../services/supabaseStorage');

const router = express.Router();
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const STAFF = requireRole('ADMIN', 'SUPPORT');
const fail = (res, e) => (e instanceof calls.CallError ? res.status(e.status).json({ error: e.message }) : res.status(500).json({ error: e.message }));
const audit = (req, entityId, details) => prisma.auditLog.create({ data: { userId: req.user.id, action: 'ADMIN_DOCUMENTS_VIEWED', entityType: 'DRIVER', entityId, details, ipAddress: req.ip } }).catch(() => {});

// ---------------- reviewer side
router.post('/admin/drivers/:driverId/call/start', STAFF, async (req, res) => {
  try {
    const d = await prisma.driver.findUnique({ where: { id: req.params.driverId }, include: { user: true, kyc: true } });
    if (!d) return res.status(404).json({ error: 'Driver not found' });
    if (d.approvalStatus === 'APPROVED' || d.approvalStatus === 'SUSPENDED') return res.status(409).json({ error: 'This driver is already ' + d.approvalStatus.toLowerCase() + '.' });
    if (!d.kyc || !d.kyc.submittedAt) return res.status(409).json({ error: 'The driver has not submitted the application yet.' });
    const s = calls.start({ driverId: d.id, driverUserId: d.userId, adminId: req.user.id, adminName: req.user.name || 'Aarohan reviewer' });
    await audit(req, d.id, { part: 'verification video call started', callId: s.id });
    try { require('../services/pushNotification').sendPushToUser(d.userId, { title: 'Aarohan is calling you', body: 'Open Aarohan Captain to answer the verification call.', data: { type: 'VERIFY_CALL' } }).catch(() => {}); } catch (_) { /* push is optional */ }
    res.json({ success: true, callId: s.id, ice: calls.iceServers(), ringSeconds: calls.RING_MS / 1000 });
  } catch (e) { fail(res, e); }
});
router.post('/admin/calls/:callId/signal', STAFF, validateBody(z.object({ kind: z.enum(['offer', 'ice']), data: z.any() })), (req, res) => {
  try { calls.push(calls.mustAdmin(req.params.callId, req.user.id), 'admin', req.body.kind, req.body.data); res.json({ success: true }); } catch (e) { fail(res, e); }
});
router.get('/admin/calls/:callId/poll', STAFF, (req, res) => {
  try { res.json({ success: true, ...calls.poll(calls.mustAdmin(req.params.callId, req.user.id), 'admin', req.query.since) }); } catch (e) { fail(res, e); }
});
router.post('/admin/calls/:callId/end', STAFF, async (req, res) => {
  try { const s = calls.mustAdmin(req.params.callId, req.user.id); calls.end(s); await audit(req, s.driverId, { part: 'verification video call ended', callId: s.id, photos: s.captures }); res.json({ success: true }); } catch (e) { fail(res, e); }
});

// A still photo of the live video, saved as evidence against the driver record.
router.post('/admin/calls/:callId/capture', STAFF, (req, res, next) => photoUpload.single('photo')(req, res, (err) => (err ? res.status(400).json({ error: 'The photo must be a JPEG under 2 MB.' }) : next())), async (req, res) => {
  try {
    const s = calls.mustAdmin(req.params.callId, req.user.id);
    if (!req.file || !rules.isJpeg(req.file.buffer)) return res.status(400).json({ error: 'The photo must be a JPEG.' });
    calls.countCapture(s);
    const up = await supabaseStorage.uploadDriverDocument({ driverId: s.driverId, documentType: 'videocall_' + s.captures, file: { buffer: req.file.buffer, mimetype: 'image/jpeg', size: req.file.buffer.length, originalname: 'call.jpg' } });
    const k = await prisma.driverKyc.findUnique({ where: { driverId: s.driverId } });
    const v = (k && k.verification && typeof k.verification === 'object') ? k.verification : {};
    const list = Array.isArray(v._calls) ? v._calls.slice(-59) : [];
    list.push({ path: up.storagePath, at: new Date().toISOString(), by: req.user.id, callId: s.id });
    await prisma.driverKyc.update({ where: { driverId: s.driverId }, data: { verification: { ...v, _calls: list } } });
    await audit(req, s.driverId, { part: 'verification call photo saved', callId: s.id });
    res.json({ success: true, count: s.captures });
  } catch (e) { fail(res, e); }
});
router.get('/admin/drivers/:driverId/call-captures', STAFF, async (req, res) => {
  try {
    const k = await prisma.driverKyc.findUnique({ where: { driverId: req.params.driverId } });
    const list = (k && k.verification && Array.isArray(k.verification._calls)) ? k.verification._calls : [];
    const out = await Promise.all(list.slice(-24).map(async (c) => ({ at: c.at, url: await supabaseStorage.getSignedUrl(c.path, 900).catch(() => null) })));
    res.json({ success: true, captures: out.filter((c) => c.url) });
  } catch (e) { fail(res, e); }
});

// ---------------- driver side (an applicant, not yet approved)
const applicant = async (req, res) => {
  const d = await prisma.driver.findFirst({ where: { userId: req.user.id }, select: { id: true, approvalStatus: true } });
  if (!d || d.approvalStatus === 'APPROVED' || d.approvalStatus === 'SUSPENDED') { res.status(403).json({ error: 'No verification call for this account.' }); return null; }
  return d;
};
router.get('/driver/verification-call', async (req, res) => {
  try {
    if (!await applicant(req, res)) return;
    const s = calls.ringingFor(req.user.id);
    res.json({ success: true, ringing: s ? { callId: s.id, from: s.adminName, ice: calls.iceServers() } : null });
  } catch (e) { fail(res, e); }
});
router.post('/driver/verification-call/:callId/respond', validateBody(z.object({ accept: z.boolean() })), async (req, res) => {
  try { if (!await applicant(req, res)) return; calls.respond(req.params.callId, req.user.id, req.body.accept); res.json({ success: true, ice: calls.iceServers() }); } catch (e) { fail(res, e); }
});
router.post('/driver/verification-call/:callId/signal', validateBody(z.object({ kind: z.enum(['answer', 'ice']), data: z.any() })), async (req, res) => {
  try { if (!await applicant(req, res)) return; calls.push(calls.mustDriver(req.params.callId, req.user.id), 'driver', req.body.kind, req.body.data); res.json({ success: true }); } catch (e) { fail(res, e); }
});
router.get('/driver/verification-call/:callId/poll', async (req, res) => {
  try { if (!await applicant(req, res)) return; res.json({ success: true, ...calls.poll(calls.mustDriver(req.params.callId, req.user.id), 'driver', req.query.since) }); } catch (e) { fail(res, e); }
});
router.post('/driver/verification-call/:callId/end', async (req, res) => {
  try { if (!await applicant(req, res)) return; calls.end(calls.mustDriver(req.params.callId, req.user.id)); res.json({ success: true }); } catch (e) { fail(res, e); }
});

module.exports = router;
