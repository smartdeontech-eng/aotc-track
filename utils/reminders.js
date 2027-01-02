// AOTC Track — Reminder engine (Phase 7).
// Three job families, all deduplicated through reminder_log so restarting
// the server never double-sends:
//   1. Meeting reminders     — 24h and 2h before start, to the relevant roster
//   2. Quarter-end reminders — from 30 days before quarter end until the
//      entity submits; weekly, then daily in the last 5 days (due = 5th of
//      the month after the quarter; District deadline is the 7th)
//   3. Statutory deadlines   — fixed PCG dates, reminded 14 and 3 days ahead
// None of them sends at night: utils/quietHours.js.
// Channels: SMS (mNotify) for anyone with a phone, email (SMTP) for anyone
// with an address, and device push notifications for any login user who has
// enabled them — all three degrade gracefully when unconfigured.
const db = require('./db');
const { activeUsers } = require('./accountStatus');
const { sendSms } = require('./sms');
const { sendMail } = require('./mailer');
const { esc } = require('./html');
const push = require('./push');
const { toLocalDate, toDayKey } = require('./dates');
const { attendanceCoordinators } = require('./attendanceCoordinators');
const { specialsBetween, attendanceTitle } = require('./serviceDays');
const { daytime, sameDayHours } = require('./quietHours');
const { toText } = require('./textLimit');
const { conferenceRow, conferenceStatus } = require('./reportPeriod');

const STATUTORY = [
  { key: 'form-c', label: 'Membership Form C submission to the District', month: 0, day: 7, code: 'AHRM' },
  { key: 'annual-plan', label: 'Congregational Annual Plan + Q4 report to the District', month: 0, day: 7, code: 'OG' },
  { key: 'audited-accounts', label: 'Annual audited accounts to the District Minister', month: 3, day: 30, code: 'Fin' },
];

function alreadySent(key) { return !!db.findOne('reminder_log', r => r.key === key); }
function logSent(key, type, detail, results) {
  db.insert('reminder_log', {
    key, type, detail,
    sms: results.sms, emails: results.emails, pushes: results.pushes || 0,
    sentAt: new Date().toISOString(),
  });
}

// Contacts for an entity: its login users (email + phone) and any
// office-holders on the roster who have contacts on file.
function entityContacts(entityType, entityId, executivesOnly) {
  const phones = new Set(); const emails = new Set(); const userIds = new Set();
  activeUsers(u => u.entity && u.entity.type === entityType && Number(u.entity.id) === Number(entityId))
    .forEach(u => { if (u.phone) phones.add(u.phone); if (u.email) emails.add(u.email); userIds.add(u.id); });
  db.findAll('members', m => m.entityType === entityType && Number(m.entityId) === Number(entityId))
    .filter(m => !executivesOnly || (m.position || 'Member') !== 'Member')
    .forEach(m => { if (m.phone) phones.add(m.phone); if (m.email) emails.add(m.email); });
  return { phones: [...phones], emails: [...emails], userIds: [...userIds] };
}
// The Session is its own body — its roll lives in session_members, not in the
// committee/group members table — so its meeting reminders resolve here.
// Push goes to the Session Clerk's login (approvals.manage); the members
// themselves are reached by SMS and email.
function sessionContacts() {
  const phones = new Set(); const emails = new Set();
  db.findAll('session_members', m => m.active !== false).forEach(m => {
    if (m.phone) phones.add(m.phone);
    if (m.email) emails.add(m.email);
  });
  let userIds = [];
  try { userIds = push.userIdsWithPermission('approvals.manage'); } catch (e) {}
  return { phones: [...phones], emails: [...emails], userIds };
}
function rosterContacts(entityType, entityId, executivesOnly) {
  const phones = new Set();
  db.findAll('members', m => m.entityType === entityType && Number(m.entityId) === Number(entityId))
    .filter(m => !executivesOnly || (m.position || 'Member') !== 'Member')
    .forEach(m => { if (m.phone) phones.add(m.phone); });
  return [...phones];
}

async function deliver(message, subject, { phones = [], emails = [], userIds = [] }, url = '/') {
  let sms = 0, mails = 0, pushes = 0;
  for (const to of toText(phones, subject)) {
    try { const r = await sendSms({ to, message }); if (r && !r.skipped && !r.error) sms++; } catch (e) {}
  }
  for (const to of emails.slice(0, 60)) {
    try { const r = await sendMail({ to, subject, html: `<p>${esc(message)}</p><p style="color:#667">— AOTC Track</p>` }); if (!r || !r.error) mails++; } catch (e) {}
  }
  try { const r = await push.sendPushToUsers(userIds, { title: subject, body: message, url }); pushes = r.sent || 0; } catch (e) {}
  return { sms, emails: mails, pushes };
}

// ---- 1. Meeting reminders ----
// Who a congregation-wide meeting's reminder reaches (Dec 2026 fix: it used to
// look for a roster and accounts attached to "congregation", which is almost
// nobody, so the 24h/2h reminders went nowhere). Now: the meeting's own
// roster (everyone / office-holders / the chosen bodies), and the login
// accounts that are those same people (matched by email or phone).
function congregationMeetingContacts(m) {
  const roster = require('../routes/meetings').resolveMeetingRoster(m);
  const pk = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
  const phones = new Set(roster.map(x => pk(x.phone)).filter(Boolean));
  const emails = new Set(roster.map(x => String(x.email || '').trim().toLowerCase()).filter(Boolean));
  const userIds = activeUsers(u => !u.linkedTo && ((pk(u.phone) && phones.has(pk(u.phone))) || (u.email && emails.has(String(u.email).trim().toLowerCase())))).map(u => u.id);
  return { phones: roster.map(x => x.phone).filter(Boolean), emails: [], userIds };
}

async function checkMeetingReminders(now = new Date()) {
  // A special meeting whose invitations still wait for approval (or were
  // declined) has told nobody, so it reminds nobody (Dec 2026).
  const meetings = db.findAll('meetings', m => m.status === 'scheduled' && !(m.kind === 'special' && m.inviteStatus !== 'approved'));
  for (const m of meetings) {
    const start = new Date(`${m.date}T${m.time || '09:00'}:00`);
    const hoursAway = (start - now) / 36e5;
    if (hoursAway < 0) continue;
    // A Session meeting follows its minutes. Deleted, or moved to another date
    // without being put on the Meetings page again, this one no longer stands.
    if (m.sessionMinutesId) {
      const sitting = db.findById('minutes_docs', m.sessionMinutesId);
      if (!sitting || sitting.date !== m.date) continue;
    }
    // "Today" or "tomorrow" by the calendar: a meeting arranged this morning for
    // this afternoon is inside the first window too.
    const when = ymd(start) === ymd(now) ? 'today' : 'tomorrow';
    const windows = [
      { tag: 'h24', min: 2.5, max: 24, open: daytime },
      { tag: 'h2', min: 0, max: 2.5, open: sameDayHours },
    ];
    for (const w of windows) {
      if (hoursAway > w.max || hoursAway < w.min) continue;
      if (!w.open(now)) continue; // not at night: the check runs again in 15 minutes
      // The date and time are part of the key: a meeting moved after its
      // reminder went out is reminded again at its new time.
      const key = `meeting:${m.id}:${m.date}T${m.time}:${w.tag}`;
      if (alreadySent(key)) continue;
      // Logged by an earlier version without them: counts if it was for this date and time.
      const old = db.findOne('reminder_log', r => r.key === `meeting:${m.id}:${w.tag}`);
      if (old && String(old.detail || '').includes(` ${m.date} ${m.time} (`)) continue;
      const where = m.mode === 'online' ? `online${m.link ? ': ' + m.link : ''}` : (m.venueName || 'venue TBA') + (m.link ? ` / online: ${m.link}` : '');
      // A Session meeting is titled on its own ("Session Meeting"), not
      // "Session Session Meeting".
      const isSession = !!m.sessionMinutesId;
      const who = isSession ? m.title : `${m.entityName} ${m.title}`;
      let msg = `PCG-AOTC: Reminder — ${who} on ${toLocalDate(m.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} at ${m.time}, ${where}.`;
      if (m.conflicts && m.conflicts.memberClashes && m.conflicts.memberClashes.length) {
        msg += ' Note: this clashes with another meeting for some members.';
      }
      if (m.kind === 'special') {
        // Invitees only; one short text; and not those who said they are not coming.
        const SMx = require('./specialMeetings');
        const going = { ...m, invitees: (m.invitees || []).filter(i => !(m.rsvps && m.rsvps[i.rid] && m.rsvps[i.rid].answer === 'no')) };
        const results = await SMx.notifyInvitees(going, `Reminder: ${m.specialType}: ${m.title}`, `Reminder (${when}):`);
        logSent(key, 'meeting', `${m.entityName} ${m.date} ${m.time} (${w.tag})`, { sms: results.sms, emails: 0, pushes: results.pushes });
        continue;
      }
      const to = isSession
        ? sessionContacts()
        : m.entityType === 'congregation'
          ? congregationMeetingContacts(m)
          : { phones: rosterContacts(m.entityType, m.entityId, m.kind === 'executive'), emails: [], userIds: push.userIdsForEntity(m.entityType, m.entityId) };
      const results = await deliver(msg, `Meeting reminder: ${m.title}`, to, isSession ? '/minutes.html' : '/meetings.html');
      logSent(key, 'meeting', `${m.entityName} ${m.date} ${m.time} (${w.tag})`, results);
    }
  }
}

// ---- 2. Quarter-end report reminders ----
function quarterInfo(now = new Date()) {
  const q = Math.floor(now.getMonth() / 3) + 1;
  const year = now.getFullYear();
  const qEnd = new Date(year, q * 3, 0);
  const due = new Date(year, q * 3, 5);
  return { q, year, qEnd, due };
}
async function checkQuarterReminders(now = new Date()) {
  if (!daytime(now)) return;
  // The report is due on the 5th of the month AFTER the quarter, so on those
  // first days it is still the quarter before that is being chased.
  if (now.getMonth() % 3 === 0 && now.getDate() <= 5) {
    await chaseQuarter(quarterInfo(new Date(now.getFullYear(), now.getMonth(), 0)), now);
  }
  await chaseQuarter(quarterInfo(now), now);
}
async function chaseQuarter({ q, year, qEnd, due }, now) {
  const daysToEnd = Math.ceil((qEnd - now) / 864e5);
  const daysToDue = Math.ceil((due - now) / 864e5);
  if (daysToEnd > 30 && daysToDue > 30) return;
  // bucket: weekly until 5 days before due, then daily
  const bucket = daysToDue <= 5 ? `final-${Math.max(0, daysToDue)}` : `week-${Math.ceil(daysToDue / 7)}`;

  const entities = [
    ...db.findAll('committees').filter(c => c.active !== false).map(c => ({ type: 'committee', id: c.id, code: c.code, name: c.name })),
    ...db.findAll('groups').filter(g => g.active !== false).map(g => ({ type: 'group', id: g.id, code: g.code, name: g.name })),
  ];
  for (const ent of entities) {
    const submitted = db.findOne('submissions', s => s.year === year && s.quarter === q &&
      s.entityType === ent.type && Number(s.entityId) === Number(ent.id) && s.status === 'submitted');
    // The annual report for the Conference is due with the fourth quarter's.
    const annualOwed = q === 4 && conferenceStatus(conferenceRow(year, ent.type, ent.id)) !== 'submitted';
    if (submitted) {
      if (annualOwed) await chaseAnnual(ent, year, due, bucket, now);
      continue;
    }
    const key = `quarter:${year}:${q}:${ent.type}:${ent.id}:${bucket}`;
    if (alreadySent(key)) continue;

    const goals = db.findAll('goals', g => g.year === year && g.ownerCode === ent.code);
    const entered = new Set(db.findAll('kpi_entries', e => e.year === year && e.quarter === q).map(e => e.goalId));
    const missingKpis = goals.filter(g => (g.kpis || []).length && !entered.has(g.id)).length;
    const acts = db.findAll('activities', a => a.year === year && a.entityType === ent.type && Number(a.entityId) === Number(ent.id));
    const updated = new Set(db.findAll('activity_updates', u => u.year === year && u.quarter === q).map(u => u.activityId));
    const missingActs = acts.filter(a => !updated.has(a.id)).length;

    const dueStr = due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const today = ymd(due) === ymd(now);
    let msg = `PCG-AOTC: Q${q} ${year} ${now > qEnd && ymd(now) !== ymd(qEnd) ? 'has ended' : 'ends soon'} — ${ent.name}'s report is due ${today ? 'today' : `by ${dueStr}`}.`;
    if (missingKpis || missingActs) msg += ` Outstanding: ${missingKpis} goal figure(s), ${missingActs} activity update(s).`;
    if (annualOwed) msg += ` The ${year} annual report is due the same day.`;
    msg += ' Please complete and submit on AOTC Track.';
    const contacts = entityContacts(ent.type, ent.id, true);
    const results = await deliver(msg, `Q${q} report due ${dueStr} — ${ent.name}`, contacts, '/entry.html');
    logSent(key, 'quarter', `${ent.name} Q${q} (${bucket})`, results);
  }
}

// A body whose quarter is in and whose annual report is not: on the phone or
// computer and in Notifications only, so it adds no text messages.
async function chaseAnnual(ent, year, due, bucket, now) {
  const key = `annual:${year}:${ent.type}:${ent.id}:${bucket}`;
  if (alreadySent(key)) return;
  const dueStr = due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const { userIds } = entityContacts(ent.type, ent.id, true);
  const results = await deliver(`${ent.name}'s ${year} annual report for the Congregational Conference is due ${ymd(due) === ymd(now) ? 'today' : `by ${dueStr}`}, with the fourth quarter's. Please submit it on AOTC Track, under Annual Reports.`,
    `Annual report due ${dueStr}`, { userIds }, '/annual-reports.html');
  logSent(key, 'annual', `${ent.name} annual ${year} (${bucket})`, results);
}

// ---- 3. Statutory deadlines ----
async function checkStatutoryReminders(now = new Date()) {
  if (!daytime(now)) return;
  for (const s of STATUTORY) {
    const dueThisYear = new Date(now.getFullYear(), s.month, s.day);
    const dueNext = new Date(now.getFullYear() + 1, s.month, s.day);
    const dueDate = dueThisYear >= now ? dueThisYear : dueNext;
    const days = Math.ceil((dueDate - now) / 864e5);
    for (const lead of [14, 3]) {
      if (days !== lead) continue;
      const key = `statutory:${dueDate.getFullYear()}:${s.key}:d${lead}`;
      if (alreadySent(key)) continue;
      const msg = `PCG-AOTC: ${s.label} is due ${dueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} (${days} days away).`;
      let contacts;
      if (s.code === 'OG') {
        const clerkish = activeUsers(u => u.role === 'admin' || (u.permissions || []).includes('approvals.manage'));
        contacts = {
          phones: clerkish.filter(u => u.phone).map(u => u.phone),
          emails: clerkish.map(u => u.email).filter(Boolean),
          userIds: clerkish.map(u => u.id),
        };
      } else {
        const com = db.findOne('committees', c => c.code === s.code);
        contacts = com ? entityContacts('committee', com.id, true) : { phones: [], emails: [], userIds: [] };
      }
      const results = await deliver(msg, s.label, contacts);
      logSent(key, 'statutory', `${s.label} (${lead}d ahead)`, results);
    }
  }
}

// ---- 4. Stalled new-member follow-ups (weekly nudge to M&E) ----
async function checkVisitorFollowups(now = new Date()) {
  if (!daytime(now)) return;
  const people = db.findAll('visitors', v => v.status === 'new-member');
  const stalled = people.filter(v => {
    const created = new Date(v.createdAt || v.firstSeen);
    const ageDays = (now - created) / 864e5;
    const call = (v.steps || []).find(s => s.key === 'call7');
    if (call && !call.done && ageDays > 7) return true;
    const lastTouch = (v.followups || []).length
      ? new Date(v.followups[v.followups.length - 1].at)
      : created;
    return (now - lastTouch) / 864e5 > 14;
  });
  if (!stalled.length) return;
  const week = `${now.getFullYear()}-w${Math.ceil(((now - new Date(now.getFullYear(), 0, 1)) / 864e5 + 1) / 7)}`;
  const key = `visitors:stalled:${week}`;
  if (alreadySent(key)) return;
  const me = db.findOne('committees', c => c.code === 'ME');
  if (!me) return;
  const names = stalled.slice(0, 5).map(v => v.name).join(', ');
  const msg = `PCG-AOTC: ${stalled.length} new member(s) need follow-up (${names}${stalled.length > 5 ? '…' : ''}). Please check Visitors & New Members on AOTC Track.`;
  const results = await deliver(msg, 'New members needing follow-up', entityContacts('committee', me.id, true), '/visitors.html');
  logSent(key, 'visitors', `${stalled.length} stalled new member(s)`, results);
}

// ---- 5. Harvest IOU reminders ----
// Cadence (confirmed with the Harvest Committee): a halfway reminder between
// pledge and proposed payment date, then 3 days before, then on the day,
// then flagged OVERDUE weekly until marked paid. The debtor gets an SMS;
// the Harvest Committee (fundraising.manage) and Financial Secretary
// (finance.quarterly) get push + SMS. Dedupe via reminder_log as usual.
function mid(dateStr) { const d = toLocalDate(dateStr); return isNaN(d) ? null : d; }
async function checkIouReminders(now = new Date()) {
  if (!daytime(now)) return;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const ious = db.findAll('fundraising_ious', i => i.status !== 'paid' && i.dueDate);
  const officers = activeUsers(u =>
    (u.permissions || []).includes('fundraising.manage') || (u.permissions || []).includes('finance.quarterly'));
  for (const iou of ious) {
    const due = mid(iou.dueDate);
    if (!due) continue;
    const created = mid((iou.createdAt || '').slice(0, 10)) || due;
    const daysToDue = Math.round((due - today) / 864e5);
    const totalDays = Math.round((due - created) / 864e5);
    let tag = null, when = null;
    if (daysToDue < 0 && (-daysToDue) % 7 === 0) { tag = `over-${-daysToDue / 7}`; when = 'overdue'; }
    else if (daysToDue === 0) { tag = 'd0'; when = 'due TODAY'; }
    else if (daysToDue === 3) { tag = 'd3'; when = 'due in 3 days'; }
    else if (totalDays >= 6 && daysToDue === Math.ceil(totalDays / 2)) { tag = 'half'; when = `due in ${daysToDue} days`; }
    if (!tag) continue;
    const key = `iou:${iou.id}:${tag}`;
    if (alreadySent(key)) continue;

    const dueStr = due.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const amt = (iou.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 });
    let sms = 0, pushes = 0;
    // Debtor SMS
    if (iou.contact) {
      const msg = when === 'overdue'
        ? `PCG-AOTC Harvest: Dear ${iou.name}, your Harvest pledge of GHS ${amt} was due ${dueStr}. Kindly redeem it at your earliest convenience. Thank you and God bless you.`
        : `PCG-AOTC Harvest: Dear ${iou.name}, a gentle reminder of your Harvest pledge of GHS ${amt}, ${when === 'due TODAY' ? 'due today' : 'due ' + dueStr}. Thank you and God bless you.`;
      try { const r = await sendSms({ to: iou.contact, message: msg }); if (r && !r.skipped && !r.error) sms++; } catch (e) {}
    }
    // Harvest Chairperson + Financial Secretary: push + SMS
    const offMsg = `PCG-AOTC: IOU ${when.toUpperCase()} — ${iou.name}, GHS ${amt} (${iou.eventName} ${iou.date}), proposed payment ${dueStr}.${iou.contact ? '' : ' No contact on file — debtor NOT reminded directly.'}`;
    try {
      const r = await push.sendPushToUsers(officers.map(u => u.id), { title: `IOU ${when}`, body: offMsg, url: '/fundraising.html' });
      pushes = (r && r.sent) || 0;
    } catch (e) {}
    for (const u of officers) {
      if (u.phone) { try { const r = await sendSms({ to: u.phone, message: offMsg }); if (r && !r.skipped && !r.error) sms++; } catch (e) {} }
    }
    logSent(key, 'iou', `${iou.name} GHS ${amt} (${tag})`, { sms, emails: 0, push: pushes });
  }
}

// ---- 6. Banns of marriage reminders ----
// After Session's final approval, each of the three banns Sundays gets:
// a reminder 2 days ahead (Friday), one on the Sunday itself, and a
// "missed" flag the day after if it wasn't marked published. Goes to the
// Session Clerk (approvals.manage) — push + inbox + SMS.
async function checkBannsReminders(now = new Date()) {
  if (!daytime(now)) return;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cases = db.findAll('marriage_cases', k => k.stage === 'approved' && Array.isArray(k.banns));
  const clerks = activeUsers(u => (u.permissions || []).includes('approvals.manage'));
  for (const kase of cases) {
    const b = ((kase.form || {}).b) || {};
    const couple = `${((b.husband || {}).name) || '?'} & ${((b.wife || {}).name) || '?'}`;
    for (const bann of kase.banns) {
      if (bann.published) continue;
      const due = mid(bann.date);
      if (!due) continue;
      const days = Math.round((due - today) / 864e5);
      let tag = null, msg = null;
      const dStr = due.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
      if (days === 2) { tag = 'd2'; msg = `PCG-AOTC: Banns of marriage ${bann.no} of 3 for ${couple} (${kase.refNo}) are to be published this ${dStr}. Marriage: ${(kase.dates || {}).marriageDate}.`; }
      else if (days === 0) { tag = 'd0'; msg = `PCG-AOTC: TODAY — publish banns ${bann.no} of 3 for ${couple} (${kase.refNo}). Mark them as published on AOTC Track afterwards.`; }
      else if (days === -1) { tag = 'missed'; msg = `PCG-AOTC: Banns ${bann.no} of 3 for ${couple} (${kase.refNo}) were due ${dStr} but are NOT marked as published. Please confirm on AOTC Track.`; }
      if (!tag) continue;
      const key = `banns:${kase.id}:${bann.no}:${tag}`;
      if (alreadySent(key)) continue;
      let sms = 0, pushes = 0;
      try {
        const r = await push.sendPushToUsers(clerks.map(u => u.id), { title: `Banns ${bann.no} of 3 — ${couple}`, body: msg, url: '/marriage.html' });
        pushes = (r && r.sent) || 0;
      } catch (e) {}
      for (const u of clerks) {
        if (u.phone) { try { const r = await sendSms({ to: u.phone, message: msg }); if (r && !r.skipped && !r.error) sms++; } catch (e) {} }
      }
      logSent(key, 'banns', `${kase.refNo} bann ${bann.no} (${tag})`, { sms, emails: 0, push: pushes });
    }
  }
}

// ---- 7. Sunday service attendance escalation ----
// If a Sunday's service figures aren't submitted + confirmed, nag the people
// responsible. On the service Sunday the first push goes out ~1pm (after the
// 12:30 deadline), then ~4pm, then ~6pm; the 6pm one — the last of each day —
// also goes by SMS + email. If it's still not done, the same 3-a-day cadence
// repeats on the following days until the Clerk confirms the day (we stop
// chasing a Sunday once it's >14 days old).
//
// Recipients are ONLY the people who still owe something, and each is told
// only what they owe (Dec 2026, the user's rule):
//   - day not set up        → the Session Clerk only (recorders can't enter
//                             anything until it is, so they are not chased);
//   - a section not in      → that section's recorders only ("enter and submit",
//                             or "submit" if they saved a draft). A recorder
//                             whose section is in hears nothing more. If a
//                             section has no recorder, the Clerk owes it;
//   - all sections in       → the Session Clerk only, to confirm and lock.
// "Session Clerk" = active accounts holding approvals.manage; admins are only
// a fallback when nobody holds it — being an admin is not owing data.
// Attendance coordinators (attendance.notify) are the one exception: they get
// EVERY reminder, by the same channels, as a summary of everything still
// outstanding — one message, not the owers' messages as well.
const SVC_SECTION_PERM = { cs: 'attendance.cs', jy: 'attendance.jy', adult: 'attendance.main' };
const SVC_SECTION_LABEL = { cs: "Children's Service", jy: 'JY', adult: 'Main Church' };
// Three daily slots; the last one each day escalates to SMS + email too.
// On the service Sunday the first push waits until after the 12:30 deadline
// (1pm), then 4pm, then 6pm. On the following days the three are spread evenly
// across the day at sensible hours (morning / midday / evening).
const SVC_SLOTS_SUNDAY = [{ tag: '1pm', hour: 13 }, { tag: '4pm', hour: 16 }, { tag: '6pm', hour: 18, full: true }];
const SVC_SLOTS_AFTER = [{ tag: 'am', hour: 9 }, { tag: 'midday', hour: 13 }, { tag: 'eve', hour: 18, full: true }];

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function mostRecentSunday(now) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - d.getDay()); // getDay(): 0 = Sunday
  return d;
}
// Who owes what for a Sunday, right now. Map userId -> { user, items, what }.
// `items` are the sentences for that person; `what` the short labels for the log.
function svcClerks() {
  const c = activeUsers(u => (u.permissions || []).includes('approvals.manage'));
  return c.length ? c : activeUsers(u => u.role === 'admin' || u.role === 'localadmin');
}
function serviceAttendanceOwed(day) {
  const owes = new Map();
  const owe = (u, item, what) => {
    if (!owes.has(u.id)) owes.set(u.id, { user: u, items: [], what: [] });
    const o = owes.get(u.id);
    if (!o.items.includes(item)) { o.items.push(item); o.what.push(what); }
  };
  if (day && day.status === 'confirmed') return owes;
  if (!day) {
    svcClerks().forEach(u => owe(u, 'set up the day (joint or 1st + 2nd service)', 'day not set up'));
    return owes;
  }
  const sec = day.sections || {};
  const pending = ['cs', 'jy', 'adult'].filter(s => !(sec[s] && sec[s].status === 'submitted'));
  if (!pending.length) {
    svcClerks().forEach(u => owe(u, 'confirm and lock the day — all sections are in', 'final confirmation'));
    return owes;
  }
  pending.forEach(s => {
    const label = SVC_SECTION_LABEL[s];
    const drafted = sec[s] && sec[s].status === 'draft';
    const item = drafted
      ? `submit the ${label} figures (saved but not yet submitted)`
      : `enter and submit the ${label} figures`;
    let who = activeUsers(u => (u.permissions || []).includes(SVC_SECTION_PERM[s]));
    if (!who.length) who = svcClerks(); // nobody records this section — the Clerk enters it
    who.forEach(u => owe(u, item, label));
  });
  return owes;
}
// The latest Sunday, then any special day (Christmas Day…) of the last week:
// a Sunday is chased until the next one takes over, a special day as long.
async function checkServiceAttendanceReminders(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekAgo = new Date(today); weekAgo.setDate(weekAgo.getDate() - 6);
  const sunday = ymd(mostRecentSunday(now));
  const specials = specialsBetween(ymd(weekAgo), ymd(today)).map(s => s.date).filter(d => d !== sunday);
  for (const date of [sunday, ...specials]) await chaseServiceDay(date, now);
}
async function chaseServiceDay(dateStr, now) {
  const date = toLocalDate(dateStr);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const ageDays = Math.round((today - date) / 864e5);
  const title = attendanceTitle(dateStr);

  const day = db.findOne('service_days', d => d.date === dateStr);
  if (day && day.status === 'confirmed') return; // fully done

  // The day itself uses the 1/4/6pm escalation; later days spread evenly (9am/1pm/6pm).
  const slots = ageDays === 0 ? SVC_SLOTS_SUNDAY : SVC_SLOTS_AFTER;
  // Only the current (most-recent passed) slot fires each run — no backfilling
  // a burst if the server was down across several slot times.
  const passed = slots.filter(s => now.getHours() >= s.hour);
  if (!passed.length) return; // before ~1pm today
  const slot = passed[passed.length - 1];
  const key = `svcatt:${dateStr}:${ymd(today)}:${slot.tag}`;
  if (alreadySent(key)) return;

  const owes = serviceAttendanceOwed(day);
  if (!owes.size) return;
  // Coordinators: one summary of everything outstanding, instead of (not as
  // well as) any "you owe" message of their own.
  const coords = attendanceCoordinators();
  coords.forEach(u => owes.delete(u.id));

  const dayLabel = date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const subject = `${title} outstanding — ${dayLabel}`;
  // One message per distinct "what you owe", so a JY recorder is never told
  // about the Main Church figures and vice versa.
  const groups = new Map(); // message -> users
  for (const { user, items } of owes.values()) {
    const msg = `PCG-AOTC: ${title} for ${dayLabel} — still to do: ${items.join('; ')}. Please do this on AOTC Track.`;
    if (!groups.has(msg)) groups.set(msg, []);
    groups.get(msg).push(user);
  }

  if (coords.length) {
    const all = serviceAttendanceOwed(day);
    const parts = [];
    for (const { what, items } of all.values()) what.forEach((w, i) => {
      const t = /saved but not yet submitted/.test(items[i]) ? `${w} (saved, not submitted)` : w;
      if (!parts.includes(t)) parts.push(t);
    });
    const msg = `PCG-AOTC: ${title} for ${dayLabel} is not complete — outstanding: ${parts.join(', ')}. (Sent to you as attendance coordinator.)`;
    groups.set(msg, coords);
  }

  const results = { sms: 0, emails: 0, pushes: 0 };
  const phonesDone = new Set(); const emailsDone = new Set();
  for (const [msg, users] of groups) {
    const userIds = users.map(u => u.id);
    let r;
    if (slot.full) {
      // Last push of the day → also SMS + email (one per number/address).
      const phones = [...new Set(users.map(u => u.phone).filter(p => p && !phonesDone.has(p)))];
      const emails = [...new Set(users.map(u => u.email).filter(e => e && !emailsDone.has(e)))];
      phones.forEach(p => phonesDone.add(p)); emails.forEach(e => emailsDone.add(e));
      r = await deliver(msg, subject, { phones, emails, userIds }, `/attendance.html?date=${dateStr}`);
    } else {
      let pushes = 0;
      try { const x = await push.sendPushToUsers(userIds, { title: subject, body: msg, url: `/attendance.html?date=${dateStr}` }); pushes = (x && x.sent) || 0; } catch (e) {}
      r = { sms: 0, emails: 0, pushes };
    }
    results.sms += r.sms || 0; results.emails += r.emails || 0; results.pushes += r.pushes || 0;
  }
  const outStr = [...new Set([...serviceAttendanceOwed(day).values()].flatMap(o => o.what))].join(', ');
  logSent(key, 'svc-attendance', `${dateStr} ${slot.tag} — ${outStr} — to ${owes.size} + ${coords.length} coordinator(s)`, results);
}

// ---- 8. Close-of-day approval escalation ----
// Approval requests notify approvers by PUSH (+ email) the moment they're
// raised. This is the SECOND level: if a request is still pending at close of
// day, send the approvers a summary by SMS (and one more push) so it isn't
// forgotten overnight. Repeats each evening until the queue is cleared.
const APPROVAL_CLOSE_HOUR = 18; // 6pm — close of day
async function checkPendingApprovalReminders(now = new Date()) {
  if (now.getHours() < APPROVAL_CLOSE_HOUR) return;
  const today = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const key = `approvals-eod:${today}`;
  if (alreadySent(key)) return;

  const rosterPending = db.findAll('roster_requests', r => r.status === 'pending').length;
  const changePending = db.findAll('change_requests', r => r.status === 'pending').length;
  const total = rosterPending + changePending;
  if (!total) return;

  const approvers = activeUsers(u =>
    u.role === 'admin' || u.role === 'localadmin' || (u.permissions || []).includes('approvals.manage'));
  if (!approvers.length) return;

  const parts = [];
  if (rosterPending) parts.push(`${rosterPending} roster request${rosterPending === 1 ? '' : 's'}`);
  if (changePending) parts.push(`${changePending} change request${changePending === 1 ? '' : 's'}`);
  const msg = `PCG-AOTC: ${total} approval${total === 1 ? '' : 's'} still awaiting your decision (${parts.join(', ')}). Please review on AOTC Track.`;

  // Second level = push + SMS + email to every approver. Deep-link to where the
  // bulk of the queue is handled (roster requests live on Committees/Groups).
  const url = rosterPending ? '/committees.html' : '/entry.html';
  const results = await deliver(msg, 'Approvals still pending', {
    phones: approvers.map(u => u.phone).filter(Boolean),
    emails: approvers.map(u => u.email).filter(Boolean),
    userIds: approvers.map(u => u.id),
  }, url);
  logSent(key, 'approvals-eod', `${total} pending (${parts.join(', ')})`, results);
}

// ---- Action point reminders ----
// Nudge the responsible member (SMS + email) and the entity office (push) as an
// open action point's target date approaches, on the day, and weekly while
// overdue. Deduped via reminder_log so hourly re-runs are harmless.
async function checkActionPointReminders(now = new Date()) {
  if (!daytime(now)) return;
  const day = 864e5;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const opens = db.findAll('action_points', a => a.status === 'open' && a.targetDate);
  for (const ap of opens) {
    const due = toLocalDate(ap.targetDate);
    if (isNaN(due)) continue;
    const daysTo = Math.round((due - today) / day);
    let tag = null, when = null;
    if (daysTo === 3) { tag = 'd3'; when = 'is due in 3 days'; }
    else if (daysTo === 0) { tag = 'due'; when = 'is due today'; }
    else if (daysTo < 0) {
      const wk = Math.ceil(-daysTo / 7);
      if (wk >= 1 && wk <= 8) { tag = `over-${wk}`; when = `is overdue (was due ${toLocalDate(ap.targetDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })})`; }
    }
    if (!tag) continue;
    const key = `action:${ap.id}:${tag}`;
    if (alreadySent(key)) continue;
    const mem = ap.responsibleMemberId ? db.findById('members', ap.responsibleMemberId) : null;
    const phones = mem && mem.phone ? [mem.phone] : [];
    const emails = mem && mem.email ? [mem.email] : [];
    const userIds = (ap.entityType && ap.entityType !== 'congregation') ? push.userIdsForEntity(ap.entityType, ap.entityId) : [];
    const who = ap.responsibleName ? ` for ${ap.responsibleName}` : '';
    const msg = `PCG-AOTC: Action point${who} ${when} — "${ap.text}" [${ap.entityName}].`;
    const results = await deliver(msg, 'Action point reminder', { phones, emails, userIds }, '/meetings.html');
    logSent(key, 'action', `${ap.entityName} #${ap.id} ${tag}`, results);
  }
}

// ---- 10. Weekly finance return ----
// The Sunday money entry. Nothing goes out on the Sunday itself or the Monday
// - the counting and banking happen then, and a reminder while someone is
// still counting is noise. From the TUESDAY it chases once a day until the
// week is confirmed, and it chases WHOSE TURN IT IS rather than everybody:
// the Accounts Clerk while it is unentered, the Treasurer once it is waiting
// on confirmation. By the Friday it stops being a quiet push and goes out as
// SMS and email too.
//
// Chases the OLDEST outstanding Sunday inside the window, not the newest, so a
// week that slipped is not buried by the one after it. One message per run.
const FINWK_FIRST_DAY = 2;   // Tuesday
const FINWK_HOUR = 9;        // mid-morning
const FINWK_LOUD_FROM = 5;   // Friday onwards: SMS + email, not just push
const FINWK_GIVE_UP = 14;
async function checkFinanceWeeklyReminders(now = new Date()) {
  if (now.getHours() < FINWK_HOUR) return;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const latest = mostRecentSunday(now);

  // Every Sunday still inside the window, oldest first.
  const candidates = [];
  for (let back = FINWK_GIVE_UP; back >= 0; back -= 7) {
    const d = new Date(latest); d.setDate(d.getDate() - back);
    const age = Math.floor((today - d) / 864e5);
    if (age >= FINWK_FIRST_DAY && age <= FINWK_GIVE_UP) candidates.push({ date: ymd(d), age });
  }
  if (!candidates.length) return;

  const outstanding = candidates.find(c => {
    const rec = db.findOne('finance_weekly', w => w.date === c.date);
    return !rec || rec.status !== 'confirmed';
  });
  if (!outstanding) return;

  const key = `finweek:${outstanding.date}:${ymd(today)}`;
  if (alreadySent(key)) return;

  const rec = db.findOne('finance_weekly', w => w.date === outstanding.date);
  const waitingOnClerk = !rec || rec.status === 'draft';
  const users = waitingOnClerk
    ? activeUsers(u => (u.permissions || []).includes('finance.weekly') || u.role === 'accounts')
    : activeUsers(u => (u.permissions || []).includes('finance.weekly.confirm') || u.role === 'treasurer');
  if (!users.length) return;

  const dayLabel = toLocalDate(outstanding.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const msg = waitingOnClerk
    ? `PCG-AOTC: the weekly finance return for ${dayLabel} has not been entered yet. Please record the week's receipts and payments on AOTC Track.`
    : `PCG-AOTC: the weekly finance return for ${dayLabel} is entered and waiting for the Treasurer to confirm it. It does not count towards the quarter until then.`;
  const subject = `Weekly finance return outstanding \u2014 ${dayLabel}`;
  const userIds = users.map(u => u.id);
  const url = `/finance-weekly.html?date=${outstanding.date}`;

  let results;
  if (outstanding.age >= FINWK_LOUD_FROM) {
    results = await deliver(msg, subject, {
      phones: users.map(u => u.phone).filter(Boolean),
      emails: users.map(u => u.email).filter(Boolean),
      userIds,
    }, url);
  } else {
    let pushes = 0;
    try { const r = await push.sendPushToUsers(userIds, { title: subject, body: msg, url }); pushes = (r && r.sent) || 0; } catch (e) {}
    results = { sms: 0, emails: 0, pushes };
  }
  logSent(key, 'finance-weekly', `${outstanding.date} \u2014 ${waitingOnClerk ? 'not entered' : 'awaiting Treasurer'} (day ${outstanding.age})`, results);
}

// One run of each check at a time. The hourly run, the start-up run and an
// admin's "Run now" can overlap, and a check writes its log only after sending,
// so two at once both found nothing logged and both sent. A second call gets the
// run already going.
const once = fn => { let going = null; return now => going || (going = fn(now).finally(() => { going = null; })); };
const jobs = Object.fromEntries(Object.entries({
  checkMeetingReminders, checkActionPointReminders, checkQuarterReminders, checkStatutoryReminders,
  checkVisitorFollowups, checkIouReminders, checkBannsReminders, checkServiceAttendanceReminders,
  checkPendingApprovalReminders, checkFinanceWeeklyReminders, checkConferenceReminders,
}).map(([name, fn]) => [name, once(fn)]));

// ---- Workshop groups of the Congregational Conference ----
// In the app only. Three days and one day before a group's report is due, and on
// the day it is due, its members with a login hear if it is not in; the Clerk
// hears on the day which groups are left.
async function checkConferenceReminders(now = new Date()) {
  if (!daytime(now)) return;
  const today = toDayKey(now);
  for (const conf of db.findAll('congconf_conferences', c => c.groupsShared && c.reviewsDue && c.date >= today)) {
    const left = Math.round((toLocalDate(conf.reviewsDue) - toLocalDate(today)) / 86400000);
    if (![3, 1, 0].includes(left)) continue;
    const when = left === 0 ? 'today' : left === 1 ? 'tomorrow' : 'in 3 days';
    const groups = db.findAll('congconf_workshops', w => Number(w.year) === Number(conf.year) && w.status !== 'submitted' && db.findOne('congconf_papers', p => Number(p.workshopId) === Number(w.id)));
    for (const w of groups) {
      const key = `conference:${conf.year}:${w.id}:${conf.reviewsDue}:${left}`;
      if (alreadySent(key)) continue;
      const userIds = [...new Set(db.findAll('congconf_delegates', d => Number(d.year) === Number(conf.year) && Number(d.workshopId) === Number(w.id) && d.userId).map(d => Number(d.userId)))];
      if (!userIds.length) continue;
      const r = await deliver(`The ${w.name} workshop group’s report for the Conference is due ${when}.`, 'Workshop report due', { userIds }, '/conference.html');
      logSent(key, 'conference', `${w.name}, due ${conf.reviewsDue}`, r);
    }
    const key = `conference:${conf.year}:clerk:${conf.reviewsDue}`;
    if (left === 0 && groups.length && !alreadySent(key)) {
      const r = await deliver(`Workshop reports are due today. Not in yet: ${groups.map(w => w.name).join(', ')}.`, 'Workshop reports due today', { userIds: push.userIdsWithPermission('approvals.manage') }, '/conference.html');
      logSent(key, 'conference', `${groups.length} groups left`, r);
    }
  }
}

async function runAllReminders() {
  const now = new Date();
  await jobs.checkMeetingReminders(now);
  await jobs.checkActionPointReminders(now);
  await jobs.checkQuarterReminders(now);
  await jobs.checkStatutoryReminders(now);
  await jobs.checkVisitorFollowups(now);
  await jobs.checkIouReminders(now);
  await jobs.checkBannsReminders(now);
  await jobs.checkServiceAttendanceReminders(now);
  await jobs.checkPendingApprovalReminders(now);
  await jobs.checkFinanceWeeklyReminders(now);
  await jobs.checkConferenceReminders(now);
}

function scheduleReminderJobs() {
  // Meetings every 15 minutes; the daily families hourly (dedupe keys make
  // repeated runs harmless).
  setInterval(() => jobs.checkMeetingReminders().catch(e => console.error('[reminders]', e.message)), 15 * 60 * 1000);
  setInterval(() => {
    jobs.checkQuarterReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkStatutoryReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkVisitorFollowups().catch(e => console.error('[reminders]', e.message));
    jobs.checkIouReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkBannsReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkServiceAttendanceReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkPendingApprovalReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkActionPointReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkFinanceWeeklyReminders().catch(e => console.error('[reminders]', e.message));
    jobs.checkConferenceReminders().catch(e => console.error('[reminders]', e.message));
  }, 60 * 60 * 1000);
  setTimeout(() => runAllReminders().catch(e => console.error('[reminders]', e.message)), 20 * 1000);
  console.log('[reminders] jobs scheduled (meetings 15m, deadlines hourly)');
}

module.exports = { ...jobs, runAllReminders, scheduleReminderJobs, serviceAttendanceOwed, sessionContacts };
