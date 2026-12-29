// Special meetings (Dec 2026): a training, workshop, orientation, retreat… for
// chosen people, not a whole committee or group. The user: "it will go to
// particular groups — maybe just inviting chairpersons and secretaries. You
// should be able to select those, similar to how the messages are sent out."
//
// Stored in `meetings` like every other meeting (entityType 'congregation',
// entityId 0, kind 'special'), so venue clashes, reminders, the roll, minutes,
// action points, the Church Diary and Home all work unchanged.
//
//   specialType   'Training' | 'Workshop' | 'Orientation' | 'Retreat' | <typed>
//   invitees      [{ rid, key, name, position, where }] — fixed when scheduled.
//                 key 'u:<userId>' (a login), 'm:<memberId>' (roster, no login)
//                 or 'g:<n>' (a guest typed in: facilitator, visitor) + phone.
//                 rid = the id the attendance roll uses: the roster member's
//                 own id for 'm:', negative for logins and guests so it can
//                 never be mistaken for a roster member's attendance.
//   audiences     the group names ticked (Secretaries, Chairpersons…), for display
//   inviteStatus  'approved' | 'pending' | 'declined' — invitations from the
//                 Assistant Session Clerk or Reporting Coordinator wait for the
//                 Session Clerk or an admin (utils/smsSenders.js), like
//                 announcements. Nothing reaches invitees before approval;
//                 reminders run only once approved.
//   inviteBefore  the details as last approved, while a change to them waits
//                 (null otherwise). Invitees go on seeing these; a declined
//                 change puts them back.
//   rsvps         { [rid]: { answer: 'yes' | 'no', at, by } } — Coming / Not
//                 coming, in the app (an invitee with a login answers; the
//                 organiser can mark anyone's answer, e.g. after a phone call).
//   kpiLink       { goalId, index, counts: 'meetings' | 'attendees' } — the
//                 meeting counts toward that KPI once held (derivedKpiValue).
const db = require('./db');
const push = require('./push');
const { sendSms } = require('./sms');
const { yearOfDay, quarterOfDay } = require('./dates');
const SmsText = require('../public/js/sms-text');
const { toLocalDate } = require('./dates');

const TYPES = ['Training', 'Workshop', 'Orientation', 'Retreat', 'Seminar'];
const phoneKey = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
const norm = s => String(s || '').trim().toLowerCase();

// The invitee list from the ticked people and the typed guests.
function buildInvitees(toKeys, guests) {
  const { audiencePeople } = require('./audiences');
  const offered = new Map(audiencePeople().map(p => [p.key, p]));
  const out = []; const seen = new Set();
  (Array.isArray(toKeys) ? toKeys : []).map(String).forEach(k => {
    const p = offered.get(k); if (!p || seen.has(k)) return; seen.add(k);
    out.push({ rid: p.kind === 'member' ? Number(p.id) : -Number(p.id), key: k, name: p.name, position: p.position || '', where: p.where || '' });
  });
  let n = 0;
  (Array.isArray(guests) ? guests : []).slice(0, 60).forEach(g => {
    const name = String((g && g.name) || '').trim().slice(0, 80); if (!name) return;
    n++;
    out.push({ rid: -(1000000 + n), key: `g:${n}`, name, position: String((g && g.role) || '').trim().slice(0, 60) || 'Guest', where: '', phone: String((g && g.phone) || '').trim().slice(0, 20) });
  });
  return out;
}

// The person behind an invitee, now (phone/email may have changed).
function personOf(inv) {
  if (inv.key.startsWith('u:')) return db.findById('users', Number(inv.key.slice(2)));
  if (inv.key.startsWith('m:')) return db.findById('members', Number(inv.key.slice(2)));
  return { name: inv.name, phone: inv.phone || '' };
}
function contacts(rec) {
  const userIds = [], phones = [], emails = [];
  (rec.invitees || []).forEach(inv => {
    const p = personOf(inv); if (!p || p.disabled) return;
    if (inv.key.startsWith('u:')) userIds.push(Number(inv.key.slice(2)));
    if (p.phone) phones.push(p.phone);
    if (p.email) emails.push(p.email);
  });
  return { userIds, phones, emails };
}

// The roll for attendance: one row per invitee (looks like a roster member).
function rosterRows(rec) {
  return (rec.invitees || []).map(inv => ({ id: inv.rid, name: inv.name, position: inv.position || 'Invited', entityType: null, entityId: null, where: inv.where || '' }));
}

// Which invitee is this signed-in person? (their login, a linked workspace,
// or a roster entry with their email/phone)
function myInvitee(rec, user) {
  if (!user) return null;
  const ids = new Set([Number(user.id), Number(user.linkedTo || 0)].filter(Boolean));
  db.findAll('users', u => Number(u.linkedTo) === Number(user.id)).forEach(u => ids.add(Number(u.id)));
  return (rec.invitees || []).find(inv => {
    if (inv.key.startsWith('u:')) return ids.has(Number(inv.key.slice(2)));
    if (inv.key.startsWith('m:')) {
      const m = db.findById('members', Number(inv.key.slice(2))) || {};
      return (m.email && norm(m.email) === norm(user.email)) || (phoneKey(m.phone) && phoneKey(m.phone) === phoneKey(user.phone));
    }
    return false;
  }) || null;
}

function rsvpSummary(rec) {
  const r = rec.rsvps || {}; let yes = 0, no = 0;
  (rec.invitees || []).forEach(inv => { const a = r[inv.rid]; if (a && a.answer === 'yes') yes++; else if (a && a.answer === 'no') no++; });
  const invited = (rec.invitees || []).length;
  return { invited, yes, no, waiting: invited - yes - no };
}

// One short text (fits in one SMS: the label and venue are trimmed if needed).
function smsText(rec, lead) {
  const when = toLocalDate(rec.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const where = rec.mode === 'online' ? 'online' : (rec.venueName || 'venue TBA');
  const make = (title, place) => `PCG-AOTC: ${lead} ${title} on ${when} at ${rec.time}, ${place}. Details on AOTC Track.`;
  let title = `${rec.specialType || 'Meeting'}: ${rec.title}`, place = where;
  let t = make(title, place);
  for (let i = 0; i < 6 && !SmsText.smsInfo(t).fits; i++) {
    if (title.length > 30) title = title.slice(0, Math.max(20, title.length - 15)).trim() + '…';
    else if (place.length > 20) place = place.slice(0, 18).trim() + '…';
    t = make(title, place);
  }
  return SmsText.smsInfo(t).text;
}

async function notifyInvitees(rec, title, lead, pushBody) {
  const c = contacts(rec);
  const msg = smsText(rec, lead);
  const seen = new Set(); let sms = 0;
  for (const p of c.phones) {
    const k = phoneKey(p); if (!k || seen.has(k)) continue; seen.add(k);
    try { const r = await sendSms({ to: p, message: msg }); if (r && !r.skipped && !r.error) sms++; } catch (e) {}
  }
  let pushes = 0;
  if (c.userIds.length) { try { const r = await push.sendPushToUsers(c.userIds, { title, body: pushBody || msg, url: `/meetings.html?m=${rec.id}` }); pushes = (r && r.sent) || 0; } catch (e) {} }
  return { sms, pushes, people: (rec.invitees || []).length };
}

// ---- KPI link ----
const countable = k => !/%|date/i.test(String((k && k.unit) || '')) ;
function kpiOptions(year) {
  return db.findAll('goals', g => Number(g.year) === Number(year))
    .map(g => ({ goalId: g.id, code: g.code, description: g.description, ownerType: g.ownerType, ownerCode: g.ownerCode,
      kpis: (g.kpis || []).map((k, i) => ({ index: i, description: k.description, unit: k.unit || '', countable: countable(k) })).filter(k => k.countable) }))
    .filter(g => g.kpis.length)
    .sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
}
function cleanKpiLink(link, year) {
  if (!link || !link.goalId) return null;
  const g = db.findById('goals', Number(link.goalId));
  if (!g) return null;
  const k = (g.kpis || [])[Number(link.index)];
  if (!k || !countable(k)) return null;
  return { goalId: g.id, index: Number(link.index), counts: link.counts === 'attendees' ? 'attendees' : 'meetings', code: g.code, kpi: k.description };
}
const quarterOf = d => quarterOfDay(d);
function presentCount(m) {
  const a = m.attendance || {};
  return (a.presentMemberIds || []).length + (a.guestsPresent || []).length;
}
// { quarter, year, meetings } or null when no meeting is linked to this KPI.
function linkedKpiValue(goalId, index, year, quarter) {
  const linked = db.findAll('meetings', m => m.kpiLink && Number(m.kpiLink.goalId) === Number(goalId) && Number(m.kpiLink.index) === Number(index) && m.status !== 'cancelled');
  if (!linked.length) return null;
  const held = linked.filter(m => m.status === 'held' && m.attendance && m.attendance.locked && Number(yearOfDay(m.date)) === Number(year));
  const value = list => list.reduce((s, m) => s + (m.kpiLink.counts === 'attendees' ? presentCount(m) : 1), 0);
  const inQ = held.filter(m => quarterOf(m.date) === Number(quarter));
  const ytd = held.filter(m => quarterOf(m.date) <= Number(quarter));
  const counts = linked[0].kpiLink.counts;
  return { quarter: value(inQ), year: value(ytd), meetings: inQ.length, counts };
}

// ---- Approval of the invitations ----
function pendingSpecialMeetings() {
  return db.findAll('meetings', m => m.kind === 'special' && m.inviteStatus === 'pending' && m.status === 'scheduled')
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map(m => ({ id: m.id, specialType: m.specialType, title: m.title, date: m.date, time: m.time, venueName: m.venueName, mode: m.mode,
      agenda: m.agenda, createdBy: m.createdBy, invited: (m.invitees || []).length, audiences: m.audiences || [],
      invitees: (m.invitees || []).map(i => i.name), kpi: m.kpiLink ? `${m.kpiLink.code} — ${m.kpiLink.kpi}` : null }));
}
async function approveSpecialInvites(approver, id) {
  const { isMessageApprover } = require('./smsSenders');
  if (!isMessageApprover(approver)) return { status: 403, body: { error: 'Only the Session Clerk or an admin can approve what goes out.' } };
  const rec = db.findById('meetings', Number(id));
  if (!rec || rec.kind !== 'special') return { status: 404, body: { error: 'Meeting not found.' } };
  if (rec.inviteStatus !== 'pending') return { status: 409, body: { error: 'These invitations have already been decided.' } };
  // A change to a meeting people were already invited to reads as a change.
  const changed = !!rec.inviteBefore;
  const upd = db.update('meetings', rec.id, { inviteStatus: 'approved', inviteBefore: null, inviteDecidedBy: approver.name || '', inviteDecidedAt: new Date().toISOString() });
  const when = toLocalDate(rec.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const sent = await notifyInvitees(upd, `${changed ? 'Meeting updated: ' : ''}${rec.specialType}: ${rec.title}`, changed ? 'UPDATED —' : 'You are invited:', `${rec.title} — ${when} at ${rec.time}, ${rec.venueName || 'venue TBA'}.\n${rec.agenda || ''}`);
  try { require('./activityLog').logActivity({ userId: approver.id, userName: approver.name, action: `Approved ${String(rec.specialType).toLowerCase()} invitations — ${sent.people} people, ${sent.sms} by SMS`, entityType: 'meeting', entityId: rec.id, entityLabel: rec.title }); } catch (e) {}
  if (rec.createdById) { try { await push.sendPushToUsers([rec.createdById], { title: 'Invitations approved and sent', body: `"${rec.title}" — ${sent.people} invited, ${sent.sms} by SMS.`, url: `/meetings.html?m=${rec.id}`, kind: 'approval-status' }); } catch (e) {} }
  return { status: 200, body: { id: rec.id, ...sent } };
}
async function declineSpecialInvites(approver, id, reason) {
  const { isMessageApprover } = require('./smsSenders');
  if (!isMessageApprover(approver)) return { status: 403, body: { error: 'Only the Session Clerk or an admin can approve what goes out.' } };
  const rec = db.findById('meetings', Number(id));
  if (!rec || rec.kind !== 'special') return { status: 404, body: { error: 'Meeting not found.' } };
  if (rec.inviteStatus !== 'pending') return { status: 409, body: { error: 'These invitations have already been decided.' } };
  const why = String(reason || '').trim().slice(0, 300);
  // A declined CHANGE leaves the meeting as it was approved, and as people know it.
  if (rec.inviteBefore) {
    db.update('meetings', rec.id, { ...rec.inviteBefore, inviteBefore: null, inviteStatus: 'approved', declineReason: why });
    try { require('./activityLog').logActivity({ userId: approver.id, userName: approver.name, action: `Declined a change to a ${String(rec.specialType).toLowerCase()}${why ? `: ${why}` : ''}`, entityType: 'meeting', entityId: rec.id, entityLabel: rec.inviteBefore.title }); } catch (e) {}
    if (rec.createdById) { try { await push.sendPushToUsers([rec.createdById], { title: 'Change not approved', body: `"${rec.inviteBefore.title}" stays as it was${why ? ` — ${why}` : ''}.`, url: '/meetings.html', kind: 'approval-status' }); } catch (e) {} }
    return { status: 200, body: { id: rec.id, declined: true, kept: true } };
  }
  // Declined = the meeting does not go ahead as scheduled; nobody was told of it.
  db.update('meetings', rec.id, { inviteStatus: 'declined', status: 'cancelled', inviteDecidedBy: approver.name || '', inviteDecidedAt: new Date().toISOString(), declineReason: why });
  try { require('./activityLog').logActivity({ userId: approver.id, userName: approver.name, action: `Declined ${String(rec.specialType).toLowerCase()} invitations${why ? `: ${why}` : ''}`, entityType: 'meeting', entityId: rec.id, entityLabel: rec.title }); } catch (e) {}
  if (rec.createdById) { try { await push.sendPushToUsers([rec.createdById], { title: 'Invitations not approved', body: `"${rec.title}" was not sent${why ? ` — ${why}` : ''}. Schedule it again when ready.`, url: '/meetings.html', kind: 'approval-status' }); } catch (e) {} }
  return { status: 200, body: { id: rec.id, declined: true } };
}

module.exports = { pendingSpecialMeetings, approveSpecialInvites, declineSpecialInvites, TYPES, buildInvitees, contacts, rosterRows, myInvitee, rsvpSummary, smsText, notifyInvitees, kpiOptions, cleanKpiLink, linkedKpiValue, personOf };
