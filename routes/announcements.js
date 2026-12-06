// AOTC Track — announcements (Dec 2026). The noticeboard on Messages &
// Announcements → Announcements. See utils/announcements.js.
const express = require('express');
const router = express.Router();
const db = require('../utils/db');
const { requireAuth } = require('../middleware/auth');
const { sendAnnouncement, announcementsFor } = require('../utils/announcements');
const { canSendSms } = require('../utils/smsSenders');

const me = req => db.findById('users', req.user.id);

// GET /api/announcements → { items, canSend, unread }
router.get('/', requireAuth, (req, res) => {
  const user = me(req);
  const unread = db.findAll('user_notifications', n => Number(n.userId) === Number(req.user.id) && !n.readAt && n.kind === 'announcement').length;
  res.json({ items: announcementsFor(user), canSend: canSendSms(user), unread });
});

// POST /api/announcements/read → the inbox lines of announcements, marked read
router.post('/read', requireAuth, (req, res) => {
  const now = new Date().toISOString();
  const mine = db.findAll('user_notifications', n => Number(n.userId) === Number(req.user.id) && !n.readAt && n.kind === 'announcement');
  mine.forEach(n => db.update('user_notifications', n.id, { readAt: now }));
  res.json({ ok: true, marked: mine.length });
});

// GET /api/announcements/audiences → the groups and their people (senders only)
router.get('/audiences', requireAuth, (req, res) => {
  if (!canSendSms(me(req))) return res.status(403).json({ error: 'Only the admin, Session Clerk, Assistant Session Clerk and Reporting Coordinator can send announcements.' });
  res.json(require('../utils/audiences').audienceList());
});

// POST /api/announcements { title, message, sms, email, to?, audiences? }
router.post('/', requireAuth, async (req, res) => {
  const r = await sendAnnouncement(me(req), req.body || {});
  res.status(r.status).json(r.body);
});

module.exports = router;
