// AOTC Track — per-user notification inbox.
// Everything sent through the push layer is also stored per user
// (utils/push.js saveToInbox), so this route just reads/marks the store.
const express = require('express');
const router = express.Router();
const db = require('../utils/db');
const { requireAuth } = require('../middleware/auth');

const MAX_ITEMS = 100;   // newest kept per user (older pruned on read)
const PAGE = 100;        // all of them: the page sorts and folds them (Dec 2026)

// Which area a notice belongs to (Dec 2026 — the inbox is organised by area).
// New notices may carry a `kind`; older ones are sorted by their link, then by
// their title (many reminders link to '/').
const BY_PATH = [
  [/^\/messages\.html\?c=/, 'message'],
  [/tab=approvals/, 'action'],
  [/tab=announcements/, 'announcement'],
  [/^\/(unlocks|access|users)\.html/, 'action'],
  [/^\/(attendance|checkin)\.html/, 'attendance'],
  [/^\/(meetings|minutes|meeting-minutes|session-[a-z]+|diary|elections|poll-desk)\.html/, 'meetings'],
  [/^\/(fundraising|finance-weekly)\.html/, 'money'],
  [/^\/(entry|planning|reports|goals)\.html/, 'reports'],
  [/^\/(marriage|counselling|visitors)\.html/, 'pastoral'],
  [/^\/(correspondence|documents)\.html/, 'letters'],
];
const BY_TITLE = [
  [/reopen|approv|request|access|confirm|sign-?off|verify|propos/i, 'action'],
  [/attendance|sunday/i, 'attendance'],
  [/meeting|minutes|session|agenda|diary|election/i, 'meetings'],
  [/fundrais|harvest|finance|weekly|iou|pledge|offering|money|treasur/i, 'money'],
  [/report|quarter|plan|kpi|goal|deadline|form c|district/i, 'reports'],
  [/marriage|bann|wedding|counsel|visitor/i, 'pastoral'],
  [/letter|correspondence|document|sharehub/i, 'letters'],
  [/announce/i, 'announcement'],
];
function categoryOf(n) {
  if (n.kind === 'message' || n.kind === 'announcement') return n.kind;
  if (n.kind === 'approval') return 'action';
  if (n.kind === 'announcement-status') return 'announcement';
  const url = String(n.url || '');
  for (const [re, c] of BY_PATH) if (re.test(url)) return c;
  if (/^\/messages\.html/.test(url)) return 'message';
  const t = `${n.title || ''} ${n.body || ''}`;
  for (const [re, c] of BY_TITLE) if (re.test(t)) return c;
  return 'other';
}

// GET /api/inbox → { items (newest first, max 50), unread }
router.get('/', requireAuth, (req, res) => {
  const mine = db.findAll('user_notifications', n => Number(n.userId) === Number(req.user.id))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  // Light housekeeping: keep the store from growing forever.
  mine.slice(MAX_ITEMS).forEach(n => db.remove('user_notifications', n.id));
  res.json({
    items: mine.slice(0, PAGE).map(n => ({
      id: n.id, title: n.title, body: n.body, url: n.url, cat: categoryOf(n),
      readAt: n.readAt || null, createdAt: n.createdAt,
    })),
    unread: mine.filter(n => !n.readAt).length,
  });
});

// POST /api/inbox/read { ids?: [] } → mark given ids (or ALL unread) as read
router.post('/read', requireAuth, (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number) : null;
  const now = new Date().toISOString();
  const mine = db.findAll('user_notifications', n =>
    Number(n.userId) === Number(req.user.id) && !n.readAt && (!ids || ids.includes(Number(n.id))));
  mine.forEach(n => db.update('user_notifications', n.id, { readAt: now }));
  res.json({ ok: true, marked: mine.length });
});

module.exports = router;
module.exports.categoryOf = categoryOf;
