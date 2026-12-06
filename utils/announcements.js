// Announcements (Dec 2026): one-off notices to everyone, or to the people of
// the groups ticked (Secretaries, Chairpersons & Presidents…). Each is kept in
// the `announcements` collection and shown on the noticeboard (Messages &
// Announcements → Announcements), not only as an inbox line.
//
// Who may send: the admin, Session Clerk, Assistant Session Clerk and Reporting
// Coordinator (utils/smsSenders.js canSendSms).
// APPROVAL (Dec 2026, the user: "anything that goes out should go through
// approval … by the Session Clerk or an admin"): an announcement from anyone
// who is not an approver (isMessageApprover) is kept as status 'pending' and
// nothing goes out until a Session Clerk or admin approves it (Messages &
// Announcements → Approvals). Approvers' own go straight out. Declined ones
// never go out; the sender is told why.
// Going out: accounts get push + an inbox line (kind 'announcement'); SMS and
// email if ticked; roster officers without a login get SMS/email only. With
// SMS ticked, "<title>: <message>" must fit in ONE text.
const db = require('./db');
const push = require('./push');
const { activeUsers } = require('./accountStatus');
const { sendSms } = require('./sms');
const { sendMail } = require('./mailer');
const SmsText = require('../public/js/sms-text');
const { canSendSms, isMessageApprover, messageApproverIds } = require('./smsSenders');

const MAX_MESSAGE = 300;
const phoneKey = s => String(s || '').replace(/\D/g, '').slice(-9);
const htmlEsc = s => String(s).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
function linkFor(id) { return `/messages.html?tab=announcements&a=${id}`; }
const APPROVALS_LINK = '/messages.html?tab=approvals';
const SENDER_REFUSAL = 'Only the admin, Session Clerk, Assistant Session Clerk and Reporting Coordinator can send announcements.';

function smsFits(title, message) {
  const info = SmsText.smsInfo(SmsText.smsBody(title, message));
  return info;
}
function tooLong(info) {
  return `Too long for one text message: ${info.chars} of ${info.limit} characters (the title is included)${info.unicode ? ` — ${info.odd.join(' ')} makes it a 70-character text` : ''}. Shorten it, or untick SMS.`;
}

// Who it goes to, worked out now (at sending or at approval).
function resolveRecipients(rec) {
  if (rec.everyone) return { users: activeUsers(u => !u.linkedTo), members: [] };
  const { audiencePeople } = require('./audiences');
  const allowed = new Set(audiencePeople().map(p => p.key));
  const keys = (rec.toKeys || []).filter(k => allowed.has(k));
  return {
    users: keys.filter(k => k.startsWith('u:')).map(k => db.findById('users', Number(k.slice(2)))).filter(u => u && !u.disabled),
    members: keys.filter(k => k.startsWith('m:')).map(k => db.findById('members', Number(k.slice(2)))).filter(Boolean),
  };
}

// Actually send a stored announcement. → counts
async function deliver(rec) {
  const { users, members } = resolveRecipients(rec);
  const userIds = users.map(u => u.id);
  const r = userIds.length
    ? await push.sendPushToUsers(userIds, { title: `📣 ${rec.title}`, body: rec.message, url: linkFor(rec.id), kind: 'announcement' })
    : { sent: 0 };
  let smsSent = 0, mailSent = 0;
  const all = [...users, ...members];
  if (rec.sms) {
    const text = smsFits(rec.title, rec.message).text;
    const seen = new Set();
    for (const p of all.filter(p => p.phone).slice(0, 400)) {
      const k = phoneKey(p.phone); if (!k || seen.has(k)) continue; seen.add(k);
      try { const s = await sendSms({ to: p.phone, message: text }); if (s && !s.skipped && !s.error) smsSent++; } catch (e) {}
    }
  }
  if (rec.email) {
    const seen = new Set();
    for (const p of all.filter(p => p.email).slice(0, 400)) {
      const k = String(p.email).trim().toLowerCase(); if (seen.has(k)) continue; seen.add(k);
      try { const m = await sendMail({ to: p.email, subject: rec.title, html: `<p>${htmlEsc(rec.message)}</p><p style="color:#667">— AOTC Track</p>` }); if (!m || !m.error) mailSent++; } catch (e) {}
    }
  }
  const unreached = (!rec.sms && !rec.email) ? members.length
    : members.filter(m => !(rec.sms && m.phone) && !(rec.email && m.email)).length;
  const counts = { people: users.length + members.length, accounts: users.length, rosterOnly: members.length, unreached, pushSent: r.sent || 0, smsSent, mailSent };
  db.update('announcements', rec.id, { status: 'sent', sentAt: new Date().toISOString(), recipientUserIds: userIds.map(Number), rosterIds: members.map(m => Number(m.id)), counts });
  return counts;
}

function log(user, action, rec) {
  try { require('./activityLog').logActivity({ userId: user.id, userName: user.name, action, entityType: 'announcement', entityId: rec.id, entityLabel: rec.title }); } catch (e) {}
}
function whoLine(rec) {
  return rec.everyone ? 'everyone' : `${(rec.toKeys || []).length} people${(rec.audiences || []).length ? ` (${rec.audiences.join(', ')})` : ''}`;
}

// → { status, body } (200 = sent or waiting for approval)
async function sendAnnouncement(sender, input) {
  if (!canSendSms(sender)) return { status: 403, body: { error: SENDER_REFUSAL } };
  const title = String(input.title || '').trim().slice(0, 80) || 'Announcement';
  const message = String(input.message || '').trim().slice(0, MAX_MESSAGE);
  if (!message) return { status: 400, body: { error: 'A message is required.' } };
  const wantSms = !!input.sms, wantEmail = !!input.email;
  if (wantSms) { const info = smsFits(title, message); if (!info.fits) return { status: 400, body: { error: tooLong(info), sms: info } }; }

  let everyone = false, toKeys = [];
  if (Array.isArray(input.to)) {
    const { audiencePeople } = require('./audiences');
    const allowed = new Set(audiencePeople().map(p => p.key));
    toKeys = [...new Set(input.to.map(String))].filter(k => allowed.has(k));
    if (!toKeys.length) return { status: 400, body: { error: 'Tick at least one person to send to.' } };
  } else everyone = true;
  const audiences = Array.isArray(input.audiences) ? input.audiences.map(String).slice(0, 12) : [];
  const approver = isMessageApprover(sender);
  const now = new Date().toISOString();

  const rec = db.insert('announcements', {
    title, message, everyone, toKeys, audiences, sms: wantSms, email: wantEmail,
    sentBy: Number(sender.id), sentByName: sender.name || '', requestedAt: now,
    status: approver ? 'sending' : 'pending',
    ...(approver ? { decidedBy: Number(sender.id), decidedByName: sender.name || '', decidedAt: now, selfApproved: true } : {}),
  });

  if (!approver) {
    // Nothing goes out yet. Tell the approvers it is waiting.
    try {
      await push.sendPushToUsers(messageApproverIds().filter(id => Number(id) !== Number(sender.id)), {
        title: 'Announcement waiting for your approval',
        body: `${sender.name || 'Someone'}: "${title}" to ${whoLine(rec)}${wantSms ? ' (with SMS)' : ''}`,
        url: APPROVALS_LINK, kind: 'approval',
      });
    } catch (e) {}
    log(sender, `Asked for approval of announcement "${title}" to ${whoLine(rec)}`, rec);
    return { status: 200, body: { id: rec.id, pending: true, people: everyone ? null : toKeys.length } };
  }
  const counts = await deliver(db.findById('announcements', rec.id));
  log(sender, `Sent announcement "${title}" to ${whoLine(rec)}`, rec);
  return { status: 200, body: { id: rec.id, targeted: !everyone, ...counts } };
}

async function approveAnnouncement(approver, id) {
  if (!isMessageApprover(approver)) return { status: 403, body: { error: 'Only the Session Clerk or an admin can approve what goes out.' } };
  const rec = db.findById('announcements', Number(id));
  if (!rec) return { status: 404, body: { error: 'Announcement not found.' } };
  if (rec.status !== 'pending') return { status: 409, body: { error: `This announcement is already ${rec.status === 'declined' ? 'declined' : 'sent'}.` } };
  db.update('announcements', rec.id, { status: 'sending', decidedBy: Number(approver.id), decidedByName: approver.name || '', decidedAt: new Date().toISOString() });
  const counts = await deliver(db.findById('announcements', rec.id));
  log(approver, `Approved and sent announcement "${rec.title}" from ${rec.sentByName}`, rec);
  try { await push.sendPushToUsers([rec.sentBy], { title: 'Announcement approved and sent', body: `"${rec.title}" — approved by ${approver.name || 'the Session Clerk'}; it reached ${counts.people} ${counts.people === 1 ? 'person' : 'people'}.`, url: linkFor(rec.id), kind: 'announcement-status' }); } catch (e) {}
  return { status: 200, body: { id: rec.id, ...counts } };
}

async function declineAnnouncement(approver, id, reason) {
  if (!isMessageApprover(approver)) return { status: 403, body: { error: 'Only the Session Clerk or an admin can approve what goes out.' } };
  const rec = db.findById('announcements', Number(id));
  if (!rec) return { status: 404, body: { error: 'Announcement not found.' } };
  if (rec.status !== 'pending') return { status: 409, body: { error: 'This announcement has already been decided.' } };
  const why = String(reason || '').trim().slice(0, 300);
  db.update('announcements', rec.id, { status: 'declined', decidedBy: Number(approver.id), decidedByName: approver.name || '', decidedAt: new Date().toISOString(), declineReason: why });
  log(approver, `Declined announcement "${rec.title}" from ${rec.sentByName}${why ? `: ${why}` : ''}`, rec);
  try { await push.sendPushToUsers([rec.sentBy], { title: 'Announcement not approved', body: `"${rec.title}" was not sent${why ? ` — ${why}` : ''}.`, url: linkFor(rec.id), kind: 'announcement-status' }); } catch (e) {}
  return { status: 200, body: { id: rec.id, declined: true } };
}

const isSent = a => !a.status || a.status === 'sent';

// The noticeboard: what this person may read. Readers see sent announcements
// addressed to them; senders also see every sent one (with reach) and their
// own waiting or declined ones; approvers see everything.
function announcementsFor(user) {
  if (!user) return [];
  const sender = canSendSms(user), approver = isMessageApprover(user);
  const ids = new Set([Number(user.id), Number(user.linkedTo || 0)].filter(Boolean));
  db.findAll('users', u => Number(u.linkedTo) === Number(user.id)).forEach(u => ids.add(Number(u.id)));
  return db.findAll('announcements')
    .filter(a => isSent(a)
      ? (sender || a.everyone || (a.recipientUserIds || []).some(id => ids.has(Number(id))))
      : (approver || ids.has(Number(a.sentBy))))
    .sort((a, b) => (b.sentAt || b.requestedAt || '').localeCompare(a.sentAt || a.requestedAt || ''))
    .slice(0, 100)
    .map(a => ({
      id: a.id, title: a.title, message: a.message, sentAt: a.sentAt || null, requestedAt: a.requestedAt || a.sentAt,
      sentByName: a.sentByName, status: isSent(a) ? 'sent' : a.status,
      decidedByName: a.selfApproved ? null : (a.decidedByName || null), declineReason: a.declineReason || '',
      everyone: !!a.everyone, audiences: a.audiences || [], sms: !!a.sms, email: !!a.email,
      people: a.everyone ? null : (a.toKeys || a.recipientUserIds || []).length,
      counts: sender ? (a.counts || null) : undefined,
    }));
}

function pendingAnnouncements() {
  return db.findAll('announcements', a => a.status === 'pending')
    .sort((a, b) => (a.requestedAt || '').localeCompare(b.requestedAt || ''));
}

module.exports = { sendAnnouncement, approveAnnouncement, declineAnnouncement, announcementsFor, pendingAnnouncements, deliver, linkFor, APPROVALS_LINK, MAX_MESSAGE };
