// AOTC Track — device push notification subscriptions + announcements.
const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const push = require('../utils/push');
const db = require('../utils/db');
const { sendSms } = require('../utils/sms');
const { sendMail } = require('../utils/mailer');
const SmsText = require('../public/js/sms-text');

// An announcement that also goes by SMS must fit in ONE text message (Dec
// 2026): "<title>: <message>", 160 characters (70 with an emoji or a letter
// outside the SMS alphabet). Returns the text to send, or an error reply.
function smsOrRefuse(req, res) {
  if (!req.body.sms) return { text: null };
  const info = SmsText.smsInfo(SmsText.smsBody(String(req.body.title || '').trim(), String(req.body.message || '').trim()));
  if (info.fits) return { text: info.text };
  res.status(400).json({ error: `Too long for one text message: ${info.chars} of ${info.limit} characters (the title is included)${info.unicode ? ` — ${info.odd.join(' ')} makes it a 70-character text` : ''}. Shorten it, or untick SMS.`, sms: info });
  return null;
}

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

// Who an announcement can be aimed at (Dec 2026): Secretaries, Assistant
// secretaries, Chairpersons & Presidents, Coordinators… with their people —
// login accounts and roster officers without a login (SMS/email only).
router.get('/audiences', requireAuth, (req, res) => {
  if (!['admin', 'localadmin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only an admin can send announcements.' });
  }
  res.json(require('../utils/audiences').audienceList());
});

// Broadcast an announcement — to every user account, or (Dec 2026) only to the
// people ticked: `to: ['u:<userId>', 'm:<rosterMemberId>']`. Push always (to
// accounts), SMS and email optionally. Admin tier only.
router.post('/broadcast', requireAuth, async (req, res) => {
  if (!['admin', 'localadmin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only an admin can send announcements.' });
  }
  const smsText = smsOrRefuse(req, res); if (!smsText) return;
  if (Array.isArray(req.body.to)) return targetedBroadcast(req, res, smsText.text);
  const title = String(req.body.title || 'AOTC Track').slice(0, 80);
  const message = String(req.body.message || '').trim().slice(0, 300);
  if (!message) return res.status(400).json({ error: 'A message is required.' });
  const wantSms = !!req.body.sms;
  const wantEmail = !!req.body.email;

  const users = db.findAll('users');
  const r = await push.sendPushToUsers(users.map(u => u.id), { title, body: message, url: '/' });
  let smsSent = 0, mailSent = 0;
  if (wantSms) {
    for (const u of users.filter(u => u.phone).slice(0, 100)) {
      try { const s = await sendSms({ to: u.phone, message: smsText.text }); if (s && !s.skipped && !s.error) smsSent++; } catch (e) {}
    }
  }
  if (wantEmail) {
    for (const u of users.filter(u => u.email).slice(0, 100)) {
      try { const m = await sendMail({ to: u.email, subject: title, html: `<p>${message}</p><p style="color:#667">— AOTC Track</p>` }); if (!m || !m.error) mailSent++; } catch (e) {}
    }
  }
  res.json({ accounts: users.length, pushSent: r.sent || 0, smsSent, mailSent });
});

// The ticked-people version of the announcement. Only people the audiences
// list offers can be reached this way (a roster member must still be on an
// active committee/group roster); accounts get push (+ inbox), and SMS/email
// if ticked; roster people without a login get SMS/email only.
async function targetedBroadcast(req, res, smsTextToSend) {
  const { audiencePeople } = require('../utils/audiences');
  const title = String(req.body.title || 'AOTC Track').slice(0, 80);
  const message = String(req.body.message || '').trim().slice(0, 300);
  if (!message) return res.status(400).json({ error: 'A message is required.' });
  const wantSms = !!req.body.sms, wantEmail = !!req.body.email;
  const allowed = new Map(audiencePeople().map(p => [p.key, p]));
  const keys = [...new Set(req.body.to.map(String))].filter(k => allowed.has(k));
  if (!keys.length) return res.status(400).json({ error: 'Tick at least one person to send to.' });
  const userIds = keys.filter(k => k.startsWith('u:')).map(k => Number(k.slice(2)));
  const members = keys.filter(k => k.startsWith('m:')).map(k => db.findById('members', Number(k.slice(2)))).filter(Boolean);
  const users = userIds.map(id => db.findById('users', id)).filter(Boolean);
  const r = users.length ? await push.sendPushToUsers(userIds, { title, body: message, url: '/' }) : { sent: 0 };
  let smsSent = 0, mailSent = 0;
  const phones = new Set(), emails = new Set();
  const people = [...users, ...members];
  if (wantSms) {
    for (const p of people.filter(p => p.phone).slice(0, 200)) {
      const k = String(p.phone).replace(/\D/g, '').slice(-9); if (phones.has(k)) continue; phones.add(k);
      try { const s = await sendSms({ to: p.phone, message: smsTextToSend }); if (s && !s.skipped && !s.error) smsSent++; } catch (e) {}
    }
  }
  if (wantEmail) {
    for (const p of people.filter(p => p.email).slice(0, 200)) {
      const k = String(p.email).trim().toLowerCase(); if (emails.has(k)) continue; emails.add(k);
      try { const m = await sendMail({ to: p.email, subject: title, html: `<p>${message}</p><p style="color:#667">— AOTC Track</p>` }); if (!m || !m.error) mailSent++; } catch (e) {}
    }
  }
  const noLogin = members.length;
  const unreached = (!wantSms && !wantEmail) ? noLogin : members.filter(m => !(wantSms && m.phone) && !(wantEmail && m.email)).length;
  try {
    require('../utils/activityLog').logActivity({ userId: req.user.id, userName: (db.findById('users', req.user.id) || {}).name, action: `Sent announcement "${title}" to ${keys.length} people (${users.length} accounts, ${noLogin} roster only)`, entityType: 'announcement', entityId: null, entityLabel: title });
  } catch (e) {}
  res.json({ targeted: true, people: keys.length, accounts: users.length, rosterOnly: noLogin, unreached, pushSent: r.sent || 0, smsSent, mailSent });
}

module.exports = router;
