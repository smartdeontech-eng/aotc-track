// AOTC Track — device push notification subscriptions (+ aliases for the old announcement routes).
const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const push = require('../utils/push');
const db = require('../utils/db');

// Public key for the browser's pushManager.subscribe (null = push not configured).
router.get('/public-key', requireAuth, (req, res) => {
  res.json({ key: push.publicKey(), configured: push.isConfigured() });
});

router.post('/subscribe', requireAuth, (req, res) => {
  const sub = req.body.subscription;
  if (!sub || !sub.endpoint) return res.status(400).json({ error: 'Missing subscription.' });
  push.saveSubscription(req.user.id, sub, req.get('user-agent'));
  res.json({ ok: true });
});

router.post('/unsubscribe', requireAuth, (req, res) => {
  const { endpoint } = req.body;
  if (!endpoint) return res.status(400).json({ error: 'Missing endpoint.' });
  push.removeSubscription(endpoint);
  res.json({ ok: true });
});

// Devices registered for the logged-in user (shown in My Account).
router.get('/devices', requireAuth, (req, res) => {
  res.json(push.subscriptionsForUser(req.user.id).map(s => ({
    id: s.id, userAgent: s.userAgent, createdAt: s.createdAt, endpoint: s.endpoint,
  })));
});

// Send a test notification to the logged-in user's devices.
router.post('/test', requireAuth, async (req, res) => {
  const r = await push.sendPushToUsers([req.user.id], {
    title: 'AOTC Track',
    body: 'Push notifications are working on this device. 🎉',
    url: '/account.html',
  });
  res.json(r);
});

// Announcements moved to /api/announcements (Dec 2026: Messages &
// Announcements → Announcements). These two stay as aliases so an older page
// still open in someone's browser keeps working until it reloads.
router.get('/audiences', requireAuth, (req, res) => {
  const user = db.findById('users', req.user.id);
  if (!require('../utils/smsSenders').canSendSms(user)) return res.status(403).json({ error: 'Only the admin, Session Clerk, Assistant Session Clerk and Reporting Coordinator can send announcements.' });
  res.json(require('../utils/audiences').audienceList());
});
router.post('/broadcast', requireAuth, async (req, res) => {
  const r = await require('../utils/announcements').sendAnnouncement(db.findById('users', req.user.id), req.body || {});
  res.status(r.status).json(r.body);
});

module.exports = router;
