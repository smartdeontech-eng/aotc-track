// AOTC Track — in-app messaging (DMs + group threads).
// A conversation is either a 2-person DM or a 3+ person group. Messages are
// polled by the client (no websockets); every new message also fires a push
// notification that deep-links straight into the conversation.
const express = require('express');
const router = express.Router();
const db = require('../utils/db');
const { activeUsers } = require('../utils/accountStatus');
const { requireAuth } = require('../middleware/auth');
const push = require('../utils/push');
const SmsText = require('../public/js/sms-text');

// Sending by SMS: only the admin, Session Clerk, Assistant Session Clerk and
// Reporting Coordinator (Dec 2026, the user's rule) — see utils/smsSenders.js.
function canSms(req) {
  return require('../utils/smsSenders').canSendSms(db.findById('users', req.user.id));
}
// Roster officers without a login, added to a group as text-only (Dec 2026).
function textOnlyMembers(conv) {
  return (conv.textOnlyIds || []).map(id => db.findById('members', Number(id))).filter(Boolean);
}

function me(req) { return db.findById('users', req.user.id) || { id: req.user.id, name: 'Unknown' }; }
function userLabel(u) {
  if (!u) return { id: 0, name: 'Unknown', sub: '' };
  const sub = u.entity && u.entity.name ? u.entity.name
    : (u.role === 'admin' ? 'Administrator' : (u.role === 'localadmin' ? 'Local admin' : ''));
  return { id: u.id, name: u.name || u.email || 'User', sub };
}
function isMember(conv, userId) { return conv && (conv.memberIds || []).map(Number).includes(Number(userId)); }
function nameOf(id) { const u = db.findById('users', id); return u ? (u.name || u.email || 'User') : 'Someone'; }

function readMarker(convId, userId) {
  return db.findOne('conversation_reads', r => Number(r.conversationId) === Number(convId) && Number(r.userId) === Number(userId));
}
function setRead(convId, userId) {
  const now = new Date().toISOString();
  // Opening a chat also clears its lines in the Notifications inbox (Dec 2026).
  db.findAll('user_notifications', n => Number(n.userId) === Number(userId) && !n.readAt && n.url === `/messages.html?c=${Number(convId)}`)
    .forEach(n => db.update('user_notifications', n.id, { readAt: now }));
  const existing = readMarker(convId, userId);
  if (existing) db.update('conversation_reads', existing.id, { lastReadAt: now });
  else db.insert('conversation_reads', { conversationId: Number(convId), userId: Number(userId), lastReadAt: now });
}
function unreadCount(conv, userId) {
  const mark = readMarker(conv.id, userId);
  const since = mark ? mark.lastReadAt : '';
  return db.findAll('messages', m => Number(m.conversationId) === Number(conv.id)
    && Number(m.fromUserId) !== Number(userId)
    && (m.createdAt || '') > since).length;
}
// Display info for a conversation from one user's point of view.
function convView(conv, userId) {
  const others = (conv.memberIds || []).filter(id => Number(id) !== Number(userId));
  const title = conv.type === 'group'
    ? (conv.title || 'Group')
    : nameOf(others[0]);
  return {
    id: conv.id, type: conv.type, title,
    memberNames: (conv.memberIds || []).map(nameOf),
    textOnly: textOnlyMembers(conv).map(m => ({ id: m.id, name: m.name, phone: !!m.phone })),
    lastText: conv.lastText || '', lastFrom: conv.lastFrom || '',
    lastMessageAt: conv.lastMessageAt || conv.createdAt,
    unread: unreadCount(conv, userId),
  };
}

// People you can message (everyone but yourself).
router.get('/users', requireAuth, (req, res) => {
  const list = activeUsers(u => Number(u.id) !== Number(req.user.id))
    .map(userLabel)
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json(list);
});

// Quick-pick groups for a new group chat (Dec 2026): Secretaries, Assistant
// secretaries, Chairpersons & Presidents, Coordinators… — login accounts only,
// since a chat needs a login. `rosterOnly` counts the roster officers without
// one (reachable by SMS/email from Notifications → announcement instead).
router.get('/audiences', requireAuth, (req, res) => {
  const { audienceList } = require('../utils/audiences');
  const all = audienceList({ excludeUserId: req.user.id });
  const sms = canSms(req);
  res.json(all.map(a => ({
    key: a.key, label: a.label,
    ids: a.people.filter(p => p.account).map(p => p.id),
    rosterOnly: a.people.filter(p => !p.account).length,
    // Only someone who may send by SMS can add them, as text-only members.
    roster: sms ? a.people.filter(p => !p.account).map(p => ({ id: p.id, name: p.name, where: p.where, position: p.position, phone: p.phone })) : undefined,
  })));
});

// My conversations, most recent activity first.
router.get('/conversations', requireAuth, (req, res) => {
  const mine = db.findAll('conversations', c => isMember(c, req.user.id))
    .map(c => convView(c, req.user.id))
    .sort((a, b) => (b.lastMessageAt || '').localeCompare(a.lastMessageAt || ''));
  res.json(mine);
});

// Create (or, for a DM, reuse) a conversation.
router.post('/conversations', requireAuth, (req, res) => {
  const { type } = req.body;
  if (type === 'group') {
    const ids = [...new Set([Number(req.user.id), ...((req.body.memberIds || []).map(Number))])].filter(n => n > 0);
    if (ids.length < 2) return res.status(400).json({ error: 'Pick at least one person for the group.' });
    const title = String(req.body.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Give the group a name.' });
    // Text-only people: roster officers without a login (Dec 2026). Only ids
    // the audiences offer, and only for someone who may send by SMS.
    let textOnlyIds = [];
    if (Array.isArray(req.body.textOnlyIds) && req.body.textOnlyIds.length) {
      if (!canSms(req)) return res.status(403).json({ error: 'Only someone who may send messages by SMS can add people without a login.' });
      const offered = new Set(require('../utils/audiences').audiencePeople().filter(p => p.kind === 'member').map(p => p.id));
      textOnlyIds = [...new Set(req.body.textOnlyIds.map(Number))].filter(id => offered.has(id));
    }
    const rec = db.insert('conversations', {
      type: 'group', title, memberIds: ids, textOnlyIds, createdBy: req.user.id,
      lastMessageAt: new Date().toISOString(), lastText: '', lastFrom: '',
    });
    return res.json(convView(rec, req.user.id));
  }
  // DM: find existing 2-person conversation, else create.
  const other = Number(req.body.userId);
  if (!other || other === Number(req.user.id) || !db.findById('users', other)) {
    return res.status(400).json({ error: 'Choose a valid person to message.' });
  }
  const pair = [Number(req.user.id), other].sort((a, b) => a - b);
  let conv = db.findOne('conversations', c => c.type === 'dm'
    && (c.memberIds || []).length === 2
    && [...c.memberIds].map(Number).sort((a, b) => a - b).join(',') === pair.join(','));
  if (!conv) {
    conv = db.insert('conversations', {
      type: 'dm', title: '', memberIds: pair, createdBy: req.user.id,
      lastMessageAt: new Date().toISOString(), lastText: '', lastFrom: '',
    });
  }
  res.json(convView(conv, req.user.id));
});

// One conversation + its messages (also marks it read for me).
router.get('/conversations/:id', requireAuth, (req, res) => {
  const conv = db.findById('conversations', Number(req.params.id));
  if (!conv || !isMember(conv, req.user.id)) return res.status(404).json({ error: 'Conversation not found.' });
  const msgs = db.findAll('messages', m => Number(m.conversationId) === conv.id)
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
    .slice(-200)
    .map(m => ({ id: m.id, fromUserId: m.fromUserId, fromName: m.fromName, text: m.text, createdAt: m.createdAt, mine: Number(m.fromUserId) === Number(req.user.id), sms: m.sms || null }));
  setRead(conv.id, req.user.id);
  const sms = canSms(req);
  res.json({ conversation: convView(conv, req.user.id), messages: msgs, canSms: sms,
    smsNeedsApproval: sms && !require('../utils/smsSenders').isMessageApprover(db.findById('users', req.user.id)) });
});

// Send a message.
router.post('/conversations/:id/messages', requireAuth, async (req, res) => {
  const conv = db.findById('conversations', Number(req.params.id));
  if (!conv || !isMember(conv, req.user.id)) return res.status(404).json({ error: 'Conversation not found.' });
  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Message is empty.' });
  if (text.length > 4000) return res.status(400).json({ error: 'Message is too long.' });
  const fromName = me(req).name;
  // Also by SMS (Dec 2026): one text message only — the sender's name and the
  // message must fit in 160 characters (70 with an emoji or a letter outside
  // the SMS alphabet), checked here with the same code as the page's counter.
  let smsPlan = null;
  if (req.body.sms) {
    if (!canSms(req)) return res.status(403).json({ error: 'You cannot send messages by SMS.' });
    const info = SmsText.smsInfo(SmsText.smsBody(fromName, text));
    if (!info.fits) {
      return res.status(400).json({ error: `Too long for one text message: ${info.chars} of ${info.limit} characters (your name is included)${info.unicode ? ` — ${info.odd.join(' ')} makes it a 70-character text` : ''}. Shorten it, or untick SMS.`, sms: info });
    }
    smsPlan = info;
  }
  const rec = db.insert('messages', { conversationId: conv.id, fromUserId: req.user.id, fromName, text, createdAt: new Date().toISOString() });
  db.update('conversations', conv.id, { lastMessageAt: rec.createdAt, lastText: text.slice(0, 120), lastFrom: fromName });
  setRead(conv.id, req.user.id); // sender has "read" their own message
  // Notify the other members (push → deep-links into this conversation).
  const others = (conv.memberIds || []).filter(id => Number(id) !== Number(req.user.id));
  const convTitle = conv.type === 'group' ? (conv.title || 'Group') : fromName;
  const body = conv.type === 'group' ? `${fromName}: ${text.slice(0, 100)}` : text.slice(0, 120);
  try { await push.sendPushToUsers(others, { title: convTitle, body, url: `/messages.html?c=${conv.id}`, kind: 'message' }); } catch (e) {}
  let sms = null;
  if (smsPlan) {
    // The texts wait for the Session Clerk or an admin (Dec 2026) — unless the
    // sender is one: then they go out now. See utils/chatSms.js.
    const ChatSms = require('../utils/chatSms');
    const sender = me(req);
    const base = { text: smsPlan.text, chars: smsPlan.chars, limit: smsPlan.limit, requestedAt: rec.createdAt };
    if (require('../utils/smsSenders').isMessageApprover(sender)) {
      const r = await ChatSms.deliverChatSms(conv, { ...rec, sms: base });
      sms = { ...base, status: 'sent', ...r, at: new Date().toISOString() };
      db.update('messages', rec.id, { sms });
    } else {
      sms = { ...base, status: 'pending' };
      db.update('messages', rec.id, { sms });
      await ChatSms.requestApproval(conv, { ...rec, sms }, sender);
    }
  }
  res.json({ id: rec.id, fromUserId: rec.fromUserId, fromName, text, createdAt: rec.createdAt, mine: true, sms });
});

// Mark a conversation read.
router.post('/conversations/:id/read', requireAuth, (req, res) => {
  const conv = db.findById('conversations', Number(req.params.id));
  if (!conv || !isMember(conv, req.user.id)) return res.status(404).json({ error: 'Conversation not found.' });
  setRead(conv.id, req.user.id);
  res.json({ ok: true });
});

// Total unread across all my conversations (for the nav badge), plus unread
// announcements (Dec 2026: Messages & Announcements is one place).
router.get('/unread', requireAuth, (req, res) => {
  const chats = db.findAll('conversations', c => isMember(c, req.user.id))
    .reduce((sum, c) => sum + unreadCount(c, req.user.id), 0);
  const announcements = db.findAll('user_notifications', n => Number(n.userId) === Number(req.user.id) && !n.readAt && n.kind === 'announcement').length;
  // For the Session Clerk / admins: what waits for their approval (Dec 2026).
  let approvals = 0;
  if (require('../utils/smsSenders').isMessageApprover(me(req))) {
    approvals = require('../utils/announcements').pendingAnnouncements().length + require('../utils/chatSms').pendingChatSms().length
      + require('../utils/specialMeetings').pendingSpecialMeetings().length;
  }
  res.json({ count: chats + announcements + approvals, chats, announcements, approvals });
});

module.exports = router;
