// Promo codes: riders preview a code; admins create and switch codes on or off.
const express = require('express');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole, validateBody } = require('../middleware/auth');
const promo = require('../services/promo');

const router = express.Router();

router.post('/promo/preview', requireAuth, validateBody(z.object({ code: z.string().min(1).max(30), fare: z.number().positive().max(10000000) })), async (req, res) => {
  try {
    const r = await promo.evaluate(prisma, req.body.code, req.user.id, req.body.fare);
    if (!r.ok) return res.status(400).json({ error: r.message });
    res.json({ success: true, code: r.promo.code, discountMWK: r.discountMWK, newFare: r.newFare, description: r.promo.description || null });
  } catch (err) { res.status(500).json({ error: 'Could not check the code. Try again.' }); }
});

const createSchema = z.object({
  code: z.string().min(3).max(30).regex(/^[A-Za-z0-9]+$/, 'Letters and numbers only'),
  description: z.string().max(120).optional(),
  kind: z.enum(['PERCENT', 'FIXED']),
  value: z.number().int().positive(),
  maxDiscountMWK: z.number().int().positive().optional(),
  maxUses: z.number().int().positive().optional(),
  perUserLimit: z.number().int().positive().max(100).default(1),
  firstRideOnly: z.boolean().default(false),
  expiresAt: z.string().datetime().optional()
}).refine((d) => d.kind !== 'PERCENT' || d.value <= 30, { message: 'A percentage code can be at most 30%, because Aarohan pays the discount out of its 30% commission.' });

router.get('/admin/promos', requireRole('ADMIN', 'SUPPORT'), async (req, res) => {
  try { res.json({ success: true, promos: await prisma.promoCode.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }) }); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/admin/promos', requireRole('ADMIN'), validateBody(createSchema), async (req, res) => {
  try {
    const d = req.body;
    const created = await prisma.promoCode.create({ data: { code: promo.normalize(d.code), description: d.description || null, kind: d.kind, value: d.value, maxDiscountMWK: d.maxDiscountMWK || null, maxUses: d.maxUses || null, perUserLimit: d.perUserLimit, firstRideOnly: d.firstRideOnly, expiresAt: d.expiresAt ? new Date(d.expiresAt) : null } });
    res.json({ success: true, promo: created });
  } catch (err) {
    if (err && err.code === 'P2002') return res.status(409).json({ error: 'That code already exists.' });
    res.status(500).json({ error: err.message });
  }
});

router.patch('/admin/promos/:id', requireRole('ADMIN'), validateBody(z.object({ active: z.boolean() })), async (req, res) => {
  try { res.json({ success: true, promo: await prisma.promoCode.update({ where: { id: req.params.id }, data: { active: req.body.active } }) }); }
  catch (err) { res.status(404).json({ error: 'Code not found.' }); }
});

module.exports = router;
