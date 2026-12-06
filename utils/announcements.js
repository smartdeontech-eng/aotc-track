// Announcements (Dec 2026): one-off notices to everyone, or to the people of
// the groups ticked (Secretaries, Chairpersons & Presidents…). Each is kept in
// the `announcements` collection so it can be read again on the noticeboard
// (Messages & Announcements → Announcements), not only as an inbox line.
//
// Who may send: the same four who may send by SMS — admin, Session Clerk,
// Assistant Session Clerk, Reporting Coordinator (utils/smsSenders.js).
// Accounts get push + an inbox line (kind 'announcement') linking to it; SMS
// and email if ticked; roster officers without a login get SMS/email only.
// With SMS ticked, "<title>: <message>" must fit in ONE text.
const db = require('./db');
const push = require('./push');
const { activeUsers } = require('./accountStatus');
const { sendSms } = require('./sms');
const { sendMail } = require('./mailer');
const SmsText = require('../public/js/sms-text');
const { canSendSms } = require('./smsSenders');

const MAX_MESSAGE = 300;
const phoneKey = s => String(s || '').replace(/\D/g, '').slice(-9);

function linkFor(id) { return `/messages.html?tab=announcements&a=${id}`; }

// → { status, body } (status 200 = sent)
async function sendAnnouncement(sender, input) {
  if (!canSendSms(sender)) return { status: 403, body: { error: 'Only the admin, Session Clerk, Assistant Session Clerk and Reporting Coordinator can send announcements.' } };
  const title = String(input.title || '').trim().slice(0, 80) || 'Announcement';
  const message = String(input.message || '').trim().slice(0, MAX_MESSAGE);
  if (!message) return { status: 400, body: { error: 'A message is required.' } };
  const wantSms = !!input.sms, wantEmail = !!input.email;
  let smsText = null;
  if (wantSms) {
    const info = SmsText.smsInfo(SmsText.smsBody(title, message));
    if (!info.fits) return { status: 400, body: { error: `Too long for one text message: ${info.chars} of ${info.limit} characters (the title is included)${info.unicode ? ` — ${info.odd.join(' ')} makes it a 70-character text` : ''}. Shorten it, or untick SMS.`, sms: info } };
    smsText = info.text;
  }

  // Who gets it.
  let users, members = [], everyone = false, people = 0;
  if (Array.isArray(input.to)) {
    const { audiencePeople } = require('./audiences');
    const allowed = new Map(audiencePeople().map(p => [p.key, p]));
    const keys = [...new Set(input.to.map(String))].filter(k => allowed.has(k));
    if (!keys.length) return { status: 400, body: { error: 'Tick at least one person to send to.' } };
    users = keys.filter(k => k.startsWith('u:')).map(k => db.findById('users', Number(k.slice(2)))).filter(Boolean);
    members = keys.filter(k => k.startsWith('m:')).map(k => db.findById('members', Number(k.slice(2)))).filter(Boolean);
    people = keys.length;
  } else {
    everyone = true;
    // Every active main account (linked workspaces are the same person).
    users = activeUsers(u => !u.linkedTo);
    people = users.length;
  }
  const audiences = Array.isArray(input.audiences) ? input.audiences.map(String).slice(0, 12) : [];

  const rec = db.insert('announcements', {
    title, message, everyone, audiences,
    recipientUserIds: users.map(u => Number(u.id)), rosterIds: members.map(m => Number(m.id)),
    sms: wantSms, email: wantEmail,
    sentBy: Number(sender.id), sentByName: sender.name || '', sentAt: new Date().toISOString(),
  });

  const userIds = users.map(u => u.id);
  const r = userIds.length
    ? await push.sendPushToUsers(userIds, { title: `📣 ${title}`, body: message, url: linkFor(rec.id), kind: 'announcement' })
    : { sent: 0 };
  let smsSent = 0, mailSent = 0;
  const all = [...users, ...members];
  if (wantSms) {
    const seen = new Set();
    for (const p of all.filter(p => p.phone).slice(0, 400)) {
      const k = phoneKey(p.phone); if (!k || seen.has(k)) continue; seen.add(k);
      try { const s = await sendSms({ to: p.phone, message: smsText }); if (s && !s.skipped && !s.error) smsSent++; } catch (e) {}
    }
  }
  if (wantEmail) {
    const seen = new Set();
    for (const p of all.filter(p => p.email).slice(0, 400)) {
      const k = String(p.email).trim().toLowerCase(); if (seen.has(k)) continue; seen.add(k);
      try { const m = await sendMail({ to: p.email, subject: title, html: `<p>${String(message).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</p><p style="color:#667">— AOTC Track</p>` }); if (!m || !m.error) mailSent++; } catch (e) {}
    }
  }
  const unreached = (!wantSms && !wantEmail) ? members.length
    : members.filter(m => !(wantSms && m.phone) && !(wantEmail && m.email)).length;
  const counts = { people, accounts: users.length, rosterOnly: members.length, unreached, pushSent: r.sent || 0, smsSent, mailSent };
  db.update('announcements', rec.id, { counts });
  try {
    require('./activityLog').logActivity({ userId: sender.id, userName: sender.name, action: `Sent announcement "${title}" to ${everyone ? 'everyone' : `${people} people`}${audiences.length ? ` (${audiences.join(', ')})` : ''}`, entityType: 'announcement', entityId: rec.id, entityLabel: title });
  } catch (e) {}
  return { status: 200, body: { id: rec.id, targeted: !everyone, ...counts } };
}

// The noticeboard: what this person may read. Senders see every announcement
// (with how many it reached); everyone else sees those sent to them.
function announcementsFor(user) {
  if (!user) return [];
  const sender = canSendSms(user);
  const ids = new Set([Number(user.id), Number(user.linkedTo || 0)].filter(Boolean));
  db.findAll('users', u => Number(u.linkedTo) === Number(user.id)).forEach(u => ids.add(Number(u.id)));
  return db.findAll('announcements')
    .filter(a => sender || a.everyone || (a.recipientUserIds || []).some(id => ids.has(Number(id))))
    .sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''))
    .slice(0, 100)
    .map(a => ({
      id: a.id, title: a.title, message: a.message, sentAt: a.sentAt, sentByName: a.sentByName,
      everyone: !!a.everyone, audiences: a.audiences || [], sms: !!a.sms, email: !!a.email,
      counts: sender ? (a.counts || null) : undefined,
    }));
}

module.exports = { sendAnnouncement, announcementsFor, linkFor, MAX_MESSAGE };
