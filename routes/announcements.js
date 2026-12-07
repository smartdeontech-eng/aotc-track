// AOTC Track — announcements (Dec 2026). The noticeboard on Messages &
// Announcements → Announcements. See utils/announcements.js.
const express = require('express');
const router = express.Router();
const db = require('../utils/db');
const { requireAuth } = require('../middleware/auth');
const { sendAnnouncement, approveAnnouncement, declineAnnouncement, announcementsFor, pendingAnnouncements } = require('../utils/announcements');
const ChatSms = require('../utils/chatSms');
const { canSendSms, isMessageApprover } = require('../utils/smsSenders');

const me = req => db.findById('users', req.user.id);

// GET /api/announcements → { items, canSend, canApprove, unread, waiting }
router.get('/', requireAuth, (req, res) => {
  const user = me(req);
  const unread = db.findAll('user_notifications', n => Number(n.userId) === Number(req.user.id) && !n.readAt && n.kind === 'announcement').length;
  const canApprove = isMessageApprover(user);
  res.json({ items: announcementsFor(user), canSend: canSendSms(user), canApprove, unread,
    waiting: canApprove ? pendingAnnouncements().length + ChatSms.pendingChatSms().length + require('../utils/specialMeetings').pendingSpecialMeetings().length : 0 });
});

// ---- Approval (Dec 2026): what waits for the Session Clerk or an admin ----
// GET /api/announcements/approvals → { announcements: [...], sms: [...] }
router.get('/approvals', requireAuth, (req, res) => {
  if (!isMessageApprover(me(req))) return res.status(403).json({ error: 'Only the Session Clerk or an admin approves what goes out.' });
  const ann = pendingAnnouncements().map(a => ({
    id: a.id, title: a.title, message: a.message, sentByName: a.sentByName, requestedAt: a.requestedAt,
    everyone: !!a.everyone, audiences: a.audiences || [], people: a.everyone ? null : (a.toKeys || []).length, sms: !!a.sms, email: !!a.email,
  }));
  res.json({ announcements: ann, sms: ChatSms.pendingChatSms(), meetings: require('../utils/specialMeetings').pendingSpecialMeetings() });
});
router.post('/meetings/:mid/approve', requireAuth, async (req, res) => { const r = await require('../utils/specialMeetings').approveSpecialInvites(me(req), req.params.mid); res.status(r.status).json(r.body); });
router.post('/meetings/:mid/decline', requireAuth, async (req, res) => { const r = await require('../utils/specialMeetings').declineSpecialInvites(me(req), req.params.mid, (req.body || {}).reason); res.status(r.status).json(r.body); });
router.post('/sms/:mid/approve', requireAuth, async (req, res) => { const r = await ChatSms.approveChatSms(me(req), req.params.mid); res.status(r.status).json(r.body); });
router.post('/sms/:mid/decline', requireAuth, async (req, res) => { const r = await ChatSms.declineChatSms(me(req), req.params.mid, (req.body || {}).reason); res.status(r.status).json(r.body); });
router.post('/:id/approve', requireAuth, async (req, res) => { const r = await approveAnnouncement(me(req), req.params.id); res.status(r.status).json(r.body); });
router.post('/:id/decline', requireAuth, async (req, res) => { const r = await declineAnnouncement(me(req), req.params.id, (req.body || {}).reason); res.status(r.status).json(r.body); });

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
