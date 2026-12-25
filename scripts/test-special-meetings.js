// Special meetings (Dec 2026): a training for chosen people — invitees from the
// groups (Secretaries, Chairpersons…) plus guests by name; scheduled by the
// admin, Session Clerk, Assistant Session Clerk or Reporting Coordinator; the
// Assistant Clerk's / Coordinator's invitations wait for the Session Clerk or
// an admin; Coming / Not coming replies; reminders to invitees only; the
// congregation-meeting reminder fix; the KPI link. Throwaway data in $HOME/sbx.
process.env.AOTC_DATA_DIR = process.env.HOME + '/sbx';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
const path = require('path'), fs = require('fs'); const root = require('path').join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
const allow = (u, p) => ['admin', 'localadmin'].includes(u.role) || (u.permissions || []).includes(p);
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth,
  requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); },
  requirePermission: p => (q, r, nx) => { q.user = CURRENT; return allow(CURRENT, p) ? nx() : r.status(403).json({ error: 'no' }); },
  canManageAllEntities: q => ['admin', 'localadmin'].includes((q.user || {}).role) || ((q.user || {}).permissions || []).includes('congregation.manage') } };
const db = require(path.join(root, 'utils/db'));
const push = require(path.join(root, 'utils/push'));
const pushed = []; const realSend = push.sendPushToUsers;
push.sendPushToUsers = async (ids, payload) => { pushed.push({ ids: ids.map(Number).sort((a, b) => a - b), payload }); return realSend(ids, payload); };
const texts = []; require(path.join(root, 'utils/sms')).sendSms = async ({ to, message }) => { texts.push({ to, message }); return { ok: true }; };
require(path.join(root, 'utils/mailer')).sendMail = async () => ({});
const S = require(path.join(root, 'public/js/sms-text'));

const MP = ['meetings.manage', 'attendance.manage'];
const U = (id, name, role, extra = {}) => ({ id, name, role, email: `u${id}@t.test`, phone: `02440000${id}`, permissions: [], position: '', ...extra });
const USERS = [U(1, 'Admin', 'admin'), U(8, 'Clerk', 'clerk', { permissions: ['approvals.manage', ...MP] }), U(9, 'Coord', 'coordinator', { permissions: ['congregation.manage', ...MP] }),
  U(10, 'Choir Sec', 'secretary', { position: 'Secretary', entity: { type: 'group', id: 7 }, permissions: MP }),
  U(11, 'WF Chair', 'secretary', { position: 'Chairperson', entity: { type: 'group', id: 6 }, permissions: MP }),
  U(20, 'Outsider', 'secretary', { entity: { type: 'group', id: 6 }, permissions: MP, position: 'Member' })];
const MEMBERS = [
  { id: 301, name: 'MF President', phone: '0207000301', email: '', entityType: 'group', entityId: 5, position: 'President' },
  { id: 302, name: 'YPG Secretary', phone: '', email: '', entityType: 'group', entityId: 3, position: 'Secretary' },
  { id: 303, name: 'Plain member', phone: '0207000303', email: '', entityType: 'group', entityId: 5, position: 'Member' },
];

(async () => {
  db.writeAll('users', USERS); db.writeAll('members', MEMBERS);
  db.writeAll('groups', [{ id: 3, code: 'YPG', name: 'YPG', active: true }, { id: 5, code: 'MF', name: "Men's Fellowship", active: true }, { id: 6, code: 'WF', name: "Women's Fellowship", active: true }, { id: 7, code: 'CC', name: 'Church Choir', active: true }]);
  db.writeAll('committees', [{ id: 1, code: 'CLN', name: 'Church Life and Nurture', active: true }]);
  db.writeAll('session_members', []); db.writeAll('venues', [{ id: 1, name: 'Chapel' }]);
  db.writeAll('goals', [{ id: 50, year: 2027, code: 'CLN-05', description: 'Train leaders', ownerType: 'committee', ownerCode: 'CLN', kpis: [{ description: 'Number of leadership trainings', unit: 'No.', target: 4 }, { description: 'Share trained', unit: '%', target: 0.5 }] }]);
  ['meetings', 'user_notifications', 'announcements', 'messages', 'conversations', 'activity_logs', 'notifications', 'reminder_log', 'kpi_entries'].forEach(c => db.writeAll(c, []));

  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json());
  app.use('/api/meetings', require(path.join(root, 'routes/meetings')));
  app.use('/api/announcements', require(path.join(root, 'routes/announcements')));
  app.use('/api/diary', require(path.join(root, 'routes/diary')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (who, method, url, body) => { CURRENT = db.findById('users', who); const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const D = '2027-01-16', T = '09:00';

  head('Who may schedule');
  let r = await call(9, 'GET', '/api/meetings/special/options?year=2027');
  ok(r.body.canSchedule && r.body.needsApproval && r.body.types.includes('Training'), 'the Reporting Coordinator may schedule; his invitations need approval');
  ok(r.body.kpis.length === 1 && r.body.kpis[0].kpis.length === 1, 'KPI choices: countable ones only (the % KPI is left out)');
  r = await call(8, 'GET', '/api/meetings/special/options');
  ok(r.body.canSchedule && !r.body.needsApproval, 'the Session Clerk may schedule without approval');
  r = await call(10, 'GET', '/api/meetings/special/options');
  ok(!r.body.canSchedule, 'a secretary may not');
  r = await call(10, 'POST', '/api/meetings/special', { date: D, time: T, agenda: 'x', to: ['u:11'] });
  ok(r.status === 403, '…and is refused by the server');

  head('Coordinator schedules a training — waits for approval');
  r = await call(9, 'POST', '/api/meetings/special', { specialType: 'Training', title: 'Leadership training', agenda: '1. Roles\n2. Reporting on AOTC Track', date: D, time: T, venueId: 1,
    to: ['u:10', 'u:11', 'm:301', 'm:302', 'm:303', 'u:999'], audiences: ['Secretaries', 'Chairpersons & Presidents'], guests: [{ name: 'Rev. Facilitator', phone: '0209990001', role: 'Facilitator' }, { name: '' }],
    kpiLink: { goalId: 50, index: 0, counts: 'meetings' } });
  const mid = r.body.id;
  ok(r.status === 200 && r.body.pending && r.body.inviteStatus === 'pending', 'scheduled, invitations pending');
  const inv = db.findById('meetings', mid).invitees;
  ok(inv.map(i => i.key).join() === 'u:10,u:11,m:301,m:302,g:1', 'invitees: the ticked people the groups offer + the guest (not a plain member, not an unknown id): ' + inv.map(i => i.key));
  ok(inv.find(i => i.key === 'm:301').rid === 301 && inv.find(i => i.key === 'u:10').rid === -10 && inv.find(i => i.key === 'g:1').rid < -1000000, 'roll ids: roster member keeps its id; logins and guests are negative');
  ok(db.findById('meetings', mid).kpiLink.code === 'CLN-05', 'linked to CLN-05');
  ok(texts.length === 0 && !pushed.some(p => p.payload.url && p.payload.url.startsWith('/meetings.html?m=')), 'nobody invited has been told');
  ok(pushed.some(p => p.payload.kind === 'approval' && p.ids.join() === '1,8'), 'the Clerk and admin are told it is waiting');
  r = await call(10, 'GET', '/api/meetings');
  ok(!r.body.some(m => m.id === mid), 'an invitee does not see it on the list yet');
  r = await call(10, 'GET', '/api/diary?from=2027-01-01&to=2027-01-31');
  ok(!JSON.stringify(r.body).includes('Leadership training'), '…nor on the Church Diary');
  r = await call(8, 'GET', '/api/announcements/approvals');
  ok(r.body.meetings.length === 1 && r.body.meetings[0].invited === 5 && /CLN-05/.test(r.body.meetings[0].kpi), 'the Clerk sees it in Approvals: 5 invited, counts toward CLN-05');

  head('Approved → invitations go out');
  r = await call(8, 'POST', `/api/announcements/meetings/${mid}/approve`);
  ok(r.status === 200 && r.body.people === 5 && r.body.sms === 4, 'approved: 5 invited, 4 texts (the YPG secretary has no phone): ' + JSON.stringify(r.body));
  ok(texts.every(t => S.smsInfo(t.message).fits) && /You are invited: Training: Leadership training/.test(texts[0].message), 'each text fits in one SMS: ' + texts[0].message);
  ok(texts.some(t => t.to === '0209990001'), 'the guest facilitator gets the text');
  ok(pushed.some(p => p.payload.url === `/meetings.html?m=${mid}` && p.ids.join() === '10,11'), 'the two invitees with logins get the push');
  ok(pushed.some(p => p.payload.title === 'Invitations approved and sent' && p.ids.join() === '9'), 'the Coordinator is told');
  r = await call(8, 'POST', `/api/announcements/meetings/${mid}/approve`);
  ok(r.status === 409, 'cannot be sent twice');

  head('Replies');
  r = await call(10, 'GET', '/api/meetings');
  let m = r.body.find(x => x.id === mid);
  ok(m && m.invited && m.myRsvp === null && !m.canManage && m.invitees === undefined, 'Choir Sec sees it as invited, no reply yet, cannot manage, no list of others');
  r = await call(10, 'POST', `/api/meetings/${mid}/rsvp`, { answer: 'yes' });
  ok(r.status === 200 && r.body.summary.yes === 1, 'Choir Sec: Coming');
  r = await call(11, 'POST', `/api/meetings/${mid}/rsvp`, { answer: 'no' });
  ok(r.status === 200 && r.body.summary.no === 1, 'WF Chair: Not coming');
  r = await call(20, 'POST', `/api/meetings/${mid}/rsvp`, { answer: 'yes' });
  ok(r.status === 403, 'someone not invited cannot reply');
  r = await call(10, 'POST', `/api/meetings/${mid}/rsvp`, { rid: -1000001, answer: 'yes' });
  ok(r.status === 403, 'an invitee cannot answer for someone else');
  r = await call(9, 'POST', `/api/meetings/${mid}/rsvp`, { rid: -1000001, answer: 'yes' });
  ok(r.status === 200 && r.body.summary.yes === 2, 'the organiser marks the facilitator as coming (after a call)');
  r = await call(9, 'GET', '/api/meetings');
  m = r.body.find(x => x.id === mid);
  ok(m.canManage && m.rsvpSummary.yes === 2 && m.rsvpSummary.no === 1 && m.rsvpSummary.waiting === 2 && m.invitees.find(i => i.key === 'u:11').rsvp === 'no' && m.invitees.every(i => i.phone === undefined), 'organiser: 2 coming, 1 not, 2 no reply; who said what (no phone numbers sent)');

  head('Reminders');
  const R = require(path.join(root, 'utils/reminders'));
  texts.length = 0;
  await R.checkMeetingReminders(new Date('2027-01-15T12:00:00'));
  const to = texts.map(t => t.to).sort();
  ok(!to.includes('0244000011') && to.includes('0244000010') && to.includes('0207000301') && to.includes('0209990001'), 'the 24h reminder goes to invitees, but not to the one who said Not coming: ' + to);
  ok(texts.every(t => /Reminder \(tomorrow\)/.test(t.message) && S.smsInfo(t.message).fits), 'reminder text, one SMS: ' + (texts[0] && texts[0].message));
  // the congregation-wide reminder fix
  texts.length = 0;
  db.insert('meetings', { entityType: 'congregation', entityId: 0, kind: 'congregation', audience: 'leaders', entityName: 'Leadership', title: 'Leaders meeting', date: D, time: '15:00', status: 'scheduled', venueName: 'Chapel' });
  await R.checkMeetingReminders(new Date('2027-01-15T16:00:00'));
  ok(texts.some(t => t.to === '0207000301') && !texts.some(t => t.to === '0207000303'), 'a congregation-wide "leaders" meeting now reminds the office-holders (not plain members): ' + texts.map(t => t.to));

  head('Attendance and the KPI');
  r = await call(9, 'GET', `/api/meetings/${mid}/roster`);
  ok(r.status === 200 && r.body.length === 5 && r.body.some(x => x.id === -10) && r.body.some(x => x.name === 'Rev. Facilitator'), 'the roll is the 5 invitees');
  const { derivedKpiValue } = require(path.join(root, 'utils/derivedKpi'));
  const goal = db.findById('goals', 50);
  ok(derivedKpiValue(goal, 0, { year: 2027, quarter: 1 }) === 0, 'linked KPI reads 0 before the training is held (and is no longer typed)');
  db.update('meetings', mid, { date: '2026-01-16', year: 2026 }); // pretend it is past, so attendance can be taken
  db.update('goals', 50, { year: 2026 });
  r = await call(9, 'POST', `/api/meetings/${mid}/attendance`, { presentMemberIds: [-10, 301, -1000001], apologyMemberIds: [-11], guestsPresent: ['Walk-in Visitor'] });
  ok(r.status === 200 && r.body.status === 'held' && r.body.attendance.absentMemberIds.join() === '302', 'attendance: 3 present + a walk-in, 1 apology, the YPG secretary absent');
  ok(derivedKpiValue(db.findById('goals', 50), 0, { year: 2026, quarter: 1 }) === 1, 'CLN-05 "trainings held" now counts 1 for Q1');
  db.update('meetings', mid, { kpiLink: { ...db.findById('meetings', mid).kpiLink, counts: 'attendees' } });
  ok(derivedKpiValue(db.findById('goals', 50), 0, { year: 2026, quarter: 1 }) === 4, 'counted as attendees instead: 4 (3 invitees + the walk-in)');
  ok(derivedKpiValue(db.findById('goals', 50), 0, { year: 2026, quarter: 2 }) === 0, 'Q2: 0');
  ok(derivedKpiValue(db.findById('goals', 50), 1, { year: 2026, quarter: 1 }) === null, 'the unlinked KPI is untouched (typed as before)');

  head('Declined, and the Clerk scheduling');
  texts.length = 0;
  r = await call(9, 'POST', '/api/meetings/special', { specialType: 'Workshop', title: 'Minutes writing', agenda: 'x', date: D, time: '14:00', to: ['u:10'] });
  const m2 = r.body.id;
  r = await call(1, 'POST', `/api/announcements/meetings/${m2}/decline`, { reason: 'Clashes with the harvest' });
  ok(r.status === 200 && texts.length === 0 && db.findById('meetings', m2).status === 'cancelled', 'declined: nobody told, meeting cancelled');
  ok(pushed.some(p => p.payload.title === 'Invitations not approved' && /harvest/.test(p.payload.body)), 'the Coordinator is told why');
  r = await call(8, 'POST', '/api/meetings/special', { specialType: 'Orientation', title: 'New secretaries', agenda: 'x', date: D, time: '16:00', to: ['u:10', 'm:302'] });
  ok(r.status === 200 && !r.body.pending && r.body.sent && r.body.sent.people === 2 && texts.length === 1, "the Session Clerk's own goes straight out: 2 invited, 1 text");
  r = await call(8, 'POST', '/api/meetings/special', { specialType: 'Training', title: 'x', agenda: 'x', date: D, time: '18:00', to: [] });
  ok(r.status === 400, 'nobody invited → refused');
  server.close();
  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
