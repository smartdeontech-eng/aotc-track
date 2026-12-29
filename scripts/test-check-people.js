// Meetings, attendance, marriage, counselling, diary, elections and reminders:
// the faults found in the whole-app check of December 2026, each with at least
// one check that failed before it was put right. Real routes, throwaway data.
const os = require('os'); const path = require('path'); const fs = require('fs'); const root = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-people-'));
process.env.AOTC_DATA_DIR = DIR;
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth, requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); } } };
const db = require(path.join(root, 'utils/db'));
const pushed = [], texted = [];
require(path.join(root, 'utils/push')).sendPushToUsers = async (ids, payload) => { if (ids.length) pushed.push({ ids: ids.map(Number), payload }); return { sent: ids.length }; };
require(path.join(root, 'utils/sms')).sendSms = async m => { texted.push(m); return { ok: true }; };
const mails = []; require(path.join(root, 'utils/mailer')).sendMail = async m => { mails.push(m); return {}; };
const R = require(path.join(root, 'utils/reminders'));
const SM = require(path.join(root, 'utils/specialMeetings'));
const pad = v => String(v).padStart(2, '0'); const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inDays = k => { const d = new Date(); d.setDate(d.getDate() + k); return key(d); };
const quarterOf = d => Math.ceil(Number(d.slice(5, 7)) / 3);
const at = (d, h, mi = 0) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, h, mi); };
const wait = () => new Promise(r => setTimeout(r, 30));

const user = (id, name, role, permissions = [], entity = null) => ({ id, name, email: `u${id}@t.test`, phone: `024000${1000 + id}`, role, permissions, ...(entity ? { entity } : {}) });
const ADMIN = 1, LOCAL = 2, CLERK = 3, COORD = 4, WSEC = 6, WSEC2 = 7, CFL = 8, VIEWER = 9, CS = 10, NOBODY = 11, YPG = 12;
db.writeAll('users', [
  user(ADMIN, 'Ama Admin', 'admin'), user(LOCAL, 'Kofi Local', 'localadmin'),
  user(CLERK, 'Esi Clerk', 'clerk', ['approvals.manage', 'meetings.manage', 'attendance.manage', 'session.manage']),
  user(COORD, 'Yaw Coordinator', 'coordinator', ['congregation.manage', 'congregation.view', 'meetings.manage', 'attendance.manage']),
  user(WSEC, 'Welfare Secretary', 'secretary', ['meetings.manage', 'attendance.manage'], { type: 'committee', id: 1 }),
  user(WSEC2, 'Welfare Assistant', 'secretary', ['meetings.manage', 'attendance.manage'], { type: 'committee', id: 1 }),
  user(CFL, 'CFL Secretary', 'secretary', ['counselling.manage', 'meetings.manage'], { type: 'committee', id: 2 }),
  user(VIEWER, 'Plain Viewer', 'viewer', []),
  user(CS, 'CS Recorder', 'secretary', ['attendance.cs']), user(NOBODY, 'No Access', 'secretary', []),
  user(YPG, 'YPG Secretary', 'secretary', ['meetings.manage', 'attendance.manage'], { type: 'group', id: 1 }),
]);
db.writeAll('committees', [{ id: 1, code: 'WEL', name: 'Welfare', active: true }, { id: 2, code: 'CFL', name: 'Christian Family Life', active: true }]);
db.writeAll('groups', [{ id: 1, code: 'YPG', name: 'YPG', active: true }]);
const member = (id, name, position, type = 'committee', eid = 1) => ({ id, name, position, entityType: type, entityId: eid, createdAt: '2026-01-01T00:00:00.000Z' });
db.writeAll('members', [member(1, 'Akua Head', 'Chairperson'), member(2, 'Ben Pen', 'Secretary'), member(3, 'Cee Gone', 'Treasurer'), member(4, 'Dan New', 'Member'), member(5, 'Efo Lead', 'President', 'group')]);
db.writeAll('session_members', [{ id: 1, name: 'Presbyter', phone: '0245550001', active: true }]);
db.writeAll('counsellors', [{ id: 1, name: 'Rev. Counsel', active: true }]);
const meeting = o => db.insert('meetings', { entityType: 'committee', entityId: 1, entityName: 'Welfare', kind: '', title: 'Meeting', time: '10:00', durationMins: 60, mode: 'in-person', venueName: 'Hall', agenda: '1. Budget', status: 'held', attendance: null, minutes: null, year: Number(o.date.slice(0, 4)), quarter: quarterOf(o.date), ...o });

(async () => {
  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json());
  for (const f of ['attendance', 'meetings', 'marriage', 'counselling', 'visitors', 'diary', 'elections']) app.use('/api/' + f, require(path.join(root, 'routes', f)));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (who, method, url, body) => {
    CURRENT = db.findById('users', who);
    const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    const t = await r.text(); let b; try { b = JSON.parse(t); } catch (e) { b = t; }
    return { s: r.status, b, t };
  };
  const G = (w, u) => call(w, 'GET', u), P = (w, u, b) => call(w, 'POST', u, b || {}), U = (w, u, b) => call(w, 'PUT', u, b || {});
  let r;

  head('1. Parents’ consent forms are guarded like the rest of the case');
  const formOf = name => ({ b: { husband: { name, phone: '0241112222' }, wife: { name: 'Wife ' + name } }, d: { q6: { h: 'SECRETANSWER' } }, f: 'SECRETREMARK', g: { recommendation: 'concerns', details: 'SECRETCONCERN' } });
  const kase = (stage, o = {}) => db.insert('marriage_cases', { refNo: 'CFL-M-2020-001', stage, form: formOf('Kwame'), signedScan: null, createdBy: 'CFL', ...o });
  fs.mkdirSync(path.join(DIR, 'marriage'), { recursive: true });
  const k1 = kase('with-session', { consents: { husband: { filename: 'x.pdf', pages: 1, uploadedBy: 'CFL' } } });
  for (const who of [VIEWER, WSEC, CLERK]) ok((await G(who, `/marriage/cases/${k1.id}/consent/husband.pdf`)).s === 403, `${db.findById('users', who).name} cannot open one`);
  for (const u of ['form.pdf', 'signed.pdf', 'questionnaire.pdf?who=wife']) ok((await G(CLERK, `/marriage/cases/${k1.id}/${u}`)).s === 403, `nor the Clerk ${u}`);
  ok((await G(VIEWER, '/marriage/cases')).s === 403 && (await G(VIEWER, `/marriage/cases/${k1.id}`)).s === 403 && (await G(VIEWER, '/counselling/cases')).s === 403, 'a viewer reads no marriage or counselling case');

  head('2. The Session agenda is for those who may read Session minutes');
  const sitting = db.insert('minutes_docs', { kind: 'session', date: inDays(3), time: '18:00', title: 'Session Meeting' });
  const ses = meeting({ entityType: 'congregation', entityId: 0, entityName: 'Session', kind: 'congregation', title: 'Session Meeting', date: inDays(3), time: '18:00', status: 'scheduled', sessionMinutesId: sitting.id, agenda: '1. SECRETCASE', audience: 'leaders' });
  for (const who of [VIEWER, WSEC, YPG]) { r = await G(who, '/meetings'); ok(r.b.some(m => m.id === ses.id) && !/SECRETCASE/.test(r.t), `${db.findById('users', who).name}: sees the meeting, not its agenda`); }
  for (const who of [CLERK, ADMIN, LOCAL]) ok(/SECRETCASE/.test((await G(who, '/meetings')).t), `${db.findById('users', who).name}: still reads it`);
  ok(!/SECRETCASE/.test((await G(VIEWER, '/diary?from=' + inDays(0) + '&to=' + inDays(10))).t), 'nor through the diary');
  ok([403, 404].includes((await G(VIEWER, `/meetings/${ses.id}/minutes-template.docx`)).s), 'nor through the minutes template');
  mails.length = 0;
  ok((await U(COORD, `/meetings/${ses.id}`, { agenda: 'x' })).s === 400 && !mails.length, 'it is changed on Session Meetings, so its agenda is never mailed to every office-holder');

  head('3. Two people on the same minutes');
  const today = inDays(0), past = inDays(-2);
  const mm = meeting({ date: past });
  const a1 = (await G(WSEC, `/meetings/${mm.id}/write`)).b.doc, b1 = (await G(WSEC2, `/meetings/${mm.id}/write`)).b.doc;
  const baseA = a1.updatedAt || a1.createdAt, baseB = b1.updatedAt || b1.createdAt;
  const row = body => [{ subject: 'Budget', body, action: '' }];
  await wait();
  ok((await U(WSEC, `/meetings/${mm.id}/write`, { baseUpdatedAt: baseA, main: row('from A') })).s === 200, 'A writes Main Business');
  ok((await U(WSEC, `/meetings/${mm.id}/write`, { baseUpdatedAt: baseA, main: row('from A, more') })).s === 200, 'A goes on writing: no clash with oneself');
  ok((await U(WSEC2, `/meetings/${mm.id}/write`, { baseUpdatedAt: baseB, closingNote: 'from B' })).s === 200, 'B writes the Closure at the same time');
  r = await U(WSEC2, `/meetings/${mm.id}/write`, { baseUpdatedAt: baseB, main: row('B over A') });
  ok(r.s === 409 && /Changed by Welfare Secretary at .*reload/.test(r.b.error) && r.b.clash.join() === 'main', 'B on Main Business too is refused: ' + r.b.error);
  const doc = () => db.findOne('meeting_minutes', d => Number(d.meetingId) === mm.id);
  ok(doc().main[0].body === 'from A, more' && doc().closingNote === 'from B', 'both people’s work is there');
  const late = (await G(WSEC2, `/meetings/${mm.id}/write`)).b.doc;
  ok((await U(WSEC2, `/meetings/${mm.id}/write`, { baseUpdatedAt: late.updatedAt, main: row('B after reading A') })).s === 200, 'after reloading B may change it');

  head('4. A member who leaves stays in the minutes already written');
  r = await P(WSEC, `/meetings/${mm.id}/attendance`, { presentMemberIds: [1, 3], onlinePresentMemberIds: [2], apologyMemberIds: [4] });
  ok(r.s === 200 && (r.b.attendance.people || []).some(p => p.id === 3 && p.name === 'Cee Gone' && p.position === 'Treasurer'), 'names and positions are kept with the attendance');
  const older = meeting({ date: inDays(-9), attendance: { locked: true, recordedAt: '2026-02-01T00:00:00.000Z', recordedBy: 'X', presentMemberIds: [1, 3], onlinePresentMemberIds: [], apologyMemberIds: [], absentMemberIds: [2], guestsPresent: [], guestsApology: [], guestsOnline: [] } });
  db.insert('activity_logs', { entityType: 'member', entityId: 3, action: 'Removed member', snapshot: db.findById('members', 3) });
  db.remove('members', 3);
  const zip = require(path.join(root, 'node_modules/jszip'));
  const docText = async id => { CURRENT = db.findById('users', WSEC); const q = await fetch(`${base}/meetings/${id}/write.docx`); return (await (await zip.loadAsync(Buffer.from(await q.arrayBuffer()))).file('word/document.xml').async('string')); };
  ok(/Cee Gone/i.test(await docText(mm.id)), 'the minutes still name them');
  ok(/Cee Gone/i.test(await docText(older.id)), 'and minutes from before this, by the activity log');
  { const { id, createdAt, ...m } = member(0, 'Wrong Person', 'Member'); db.insert('members', m); }
  const reused = db.findAll('members').find(m => m.name === 'Wrong Person'); if (reused.id !== 3) { db.writeAll('members', db.findAll('members').map(m => (m.id === reused.id ? { ...m, id: 3 } : m))); }
  let t = await docText(mm.id);
  ok(/Cee Gone/i.test(t) && !/Wrong Person/i.test(t), 'a new member given the same number does not take their place');
  await P(ADMIN, `/meetings/${mm.id}/unlock-attendance`);
  await P(WSEC, `/meetings/${mm.id}/attendance`, { presentMemberIds: [1], onlinePresentMemberIds: [2], apologyMemberIds: [4] });
  ok(/Cee Gone/i.test(await docText(mm.id)), 'correcting the roll later keeps them');
  db.writeAll('members', db.findAll('members').filter(m => m.id !== 3));

  head('5. A day set up as the wrong kind');
  const D1 = '2026-11-01', counts = x => ({ male: x, female: x, online: 0 });
  await P(CLERK, '/attendance/days', { date: D1, shape: 'joint' });
  await U(CS, '/attendance/sections', { date: D1, section: 'cs', entries: { joint: counts(5) } });
  await P(CS, '/attendance/sections/submit', { date: D1, section: 'cs' });
  r = await P(CLERK, '/attendance/days', { date: D1, shape: 'dual' });
  ok(r.s === 400 && r.b.needsClear === true, 'the Clerk is asked before figures are cleared');
  ok((await P(CS, '/attendance/days', { date: D1, shape: 'dual', clearFigures: true })).s === 403, 'a recorder cannot');
  r = await P(CLERK, '/attendance/days', { date: D1, shape: 'dual', clearFigures: true });
  ok(r.s === 200 && r.b.shape === 'dual' && r.b.sections.cs.status === 'pending' && !db.findAll('service_attendance', s => s.date === D1).length, 'then the day changes, empty and pending');
  ok(db.findAll('activity_logs').some(a => /CLEARED/.test(a.action) && a.snapshot?.services[0].counts.cs), 'what was cleared is in the activity log');
  db.update('service_days', db.findOne('service_days', d => d.date === D1).id, { status: 'confirmed' });
  ok((await P(CLERK, '/attendance/days', { date: D1, shape: 'joint', clearFigures: true })).s === 400, 'never a confirmed day');
  const D2 = '2026-11-08';
  await P(CLERK, '/attendance/days', { date: D2, shape: 'joint' });
  await U(CS, '/attendance/sections', { date: D2, section: 'cs', entries: { joint: counts(5) } });
  await P(CS, '/attendance/sections/submit', { date: D2, section: 'cs' });
  await call(CLERK, 'DELETE', `/attendance/services/${db.findOne('service_attendance', s => s.date === D2).id}`);
  ok(db.findOne('service_days', d => d.date === D2).sections.cs.status === 'pending', 'deleting the last figures puts the sections back to pending');

  head('6. A postponed meeting is reminded again');
  db.writeAll('reminder_log', []);
  const keep = db.findAll('meetings'); db.writeAll('meetings', []);
  const pm = meeting({ date: '2027-02-10', time: '14:00', status: 'scheduled' });
  const nRem = async (d, h) => { texted.length = pushed.length = 0; await R.checkMeetingReminders(at(d, h)); return texted.length + pushed.length; };
  ok(await nRem('2027-02-09', 14) > 0 && await nRem('2027-02-09', 14) === 0, 'reminded once the day before');
  db.update('meetings', pm.id, { date: '2027-02-17' });
  ok(await nRem('2027-02-16', 14) > 0, 'moved a week: reminded again');
  db.writeAll('reminder_log', [{ id: 1, key: `meeting:${pm.id}:24h`, kind: 'meeting', detail: 'Welfare 2027-02-17 14:00 (24h)', at: '2027-02-16' }]);
  const tags = fs.readFileSync(path.join(root, 'utils/reminders.js'), 'utf8').match(/tag: '([^']+)'/g).map(x => x.slice(6, -1));
  db.writeAll('reminder_log', tags.map((g, i) => ({ id: i + 1, key: `meeting:${pm.id}:${g}`, detail: 'Welfare 2027-02-17 14:00 (x)' })));
  ok(await nRem('2027-02-16', 14) === 0, 'one sent before the update, for this date, is not sent twice');
  db.writeAll('meetings', []);
  const live = db.insert('minutes_docs', { kind: 'session', date: '2027-02-10', time: '14:00' });
  const gone = meeting({ entityType: 'congregation', entityId: 0, entityName: 'Session', date: '2027-02-10', time: '14:00', status: 'scheduled', sessionMinutesId: live.id });
  ok(await nRem('2027-02-09', 14) > 0, 'a Session meeting is announced'); db.writeAll('reminder_log', []);
  db.update('minutes_docs', live.id, { date: '2027-02-12' }); ok(await nRem('2027-02-09', 14) === 0, 'not once its minutes have moved to another date');
  db.update('meetings', gone.id, { sessionMinutesId: 999 });
  ok(await nRem('2027-02-09', 14) === 0, 'a Session meeting whose minutes are gone is not announced');
  db.update('meetings', gone.id, { sessionMinutesId: null, entityType: 'committee', entityId: 1 }); db.writeAll('reminder_log', []);
  texted.length = pushed.length = 0; await Promise.all([R.checkMeetingReminders(at('2027-02-09', 14)), R.checkMeetingReminders(at('2027-02-09', 14))]);
  const twice = texted.length + pushed.length; db.writeAll('reminder_log', []); const single = await nRem('2027-02-09', 14);
  ok(twice === single && twice > 0, 'two runs at the same moment send once');
  db.writeAll('meetings', keep);

  head('7. Quarter reports are chased up to the day they are due');
  db.writeAll('reminder_log', []);
  db.writeAll('submissions', [{ id: 1, year: 2026, quarter: 3, entityType: 'committee', entityId: 1, status: 'submitted' }]);
  const chase = async (d, h) => { texted.length = pushed.length = mails.length = 0; await R.checkQuarterReminders(at(d, h)); return JSON.stringify([texted, pushed, mails]); };
  const days = []; for (let i = 1; i <= 5; i++) days.push(await chase(`2026-10-0${i}`, 9));
  ok(days.every(x => /Q3 2026/.test(x) && /YPG/.test(x)), '1 to 5 October: YPG is chased for Q3 every day');
  ok(days.every(x => !/Welfare's/.test(x)), 'Welfare, which submitted, is not');
  ok(!/Q3 2026/.test(await chase('2026-10-05', 15)) && !/Q3 2026/.test(await chase('2026-10-06', 9)), 'once a day, and not after the 5th');
  db.writeAll('reminder_log', []); ok(!/Q3/.test(await chase('2026-10-02', 22)), 'not at night');

  head('8. Turnout counts a person once');
  db.writeAll('meetings', []);
  const now = new Date(), Y = now.getFullYear(), Q = Math.floor(now.getMonth() / 3) + 1;
  const att = o => ({ locked: true, recordedAt: now.toISOString(), presentMemberIds: [], onlinePresentMemberIds: [], apologyMemberIds: [], absentMemberIds: [], guestsPresent: [], guestsApology: [], guestsOnline: [], ...o });
  meeting({ date: today, time: '00:00', year: Y, quarter: Q, attendance: att({ presentMemberIds: [1, 2], onlinePresentMemberIds: [2], absentMemberIds: [4, 5], guestsPresent: ['G'], guestsOnline: ['G'] }) });
  r = (await G(WSEC, '/meetings/overview')).b;
  ok(r.turnoutPct === 60, `3 of 5 is 60% (got ${r.turnoutPct})`);

  head('11, 12. Who may change a meeting, and when attendance is due');
  const soon = meeting({ date: inDays(5), year: Y, quarter: Q, status: 'scheduled' });
  const lapsed = meeting({ date: today, time: '00:00', year: Y, quarter: Q, status: 'scheduled' });
  r = (await G(WSEC, '/meetings/overview')).b;
  ok(r.attendanceMissing === 1 && r.scheduledInQuarter === 1 && r.attendanceDue === 2, 'a past meeting nobody recorded is missing, not “more scheduled”');
  for (const who of [CLERK, LOCAL]) ok((await U(who, `/meetings/${soon.id}`, { title: 'Moved by ' + who })).s === 200, `${db.findById('users', who).name} may edit a committee’s meeting`);
  ok((await U(YPG, `/meetings/${soon.id}`, { title: 'x' })).s === 403, 'another body’s secretary may not');
  ok((await P(CLERK, `/meetings/${soon.id}/attendance`, { presentMemberIds: [1] })).s === 400, 'no attendance before the day');
  ok((await P(CLERK, `/meetings/${lapsed.id}/attendance`, { presentMemberIds: [1] })).s === 200, 'the Clerk may record a past one');
  ok((await call(CLERK, 'DELETE', `/meetings/${soon.id}`)).s === 200, 'and cancel one');
  db.update('meetings', soon.id, { date: past });
  ok((await P(WSEC, `/meetings/${soon.id}/attendance`, { presentMemberIds: [1] })).s === 400, 'no attendance for a cancelled meeting');
  ok((await U(WSEC, `/meetings/${lapsed.id}`, {})).s === 400 && (await P(WSEC, '/meetings', { title: 'x', date: '2027-02-31', time: '10:00', agenda: 'a', entityType: 'committee', entityId: 1 })).s === 400, 'impossible dates are refused');

  head('13. A change to an approved special meeting is approved too');
  r = await P(COORD, '/meetings/special', { specialType: 'Training', title: 'Ushers', agenda: 'Greeting', date: inDays(6), time: '09:00', to: [`u:${WSEC}`], guests: [{ name: 'Guest One', phone: '0244556677' }] });
  const sp = r.b.id; ok(r.b.inviteStatus === 'pending', 'invitations wait');
  await SM.approveSpecialInvites(db.findById('users', CLERK), sp);
  texted.length = pushed.length = 0;
  r = await U(COORD, `/meetings/${sp}`, { title: 'Ushers', agenda: 'Greeting', date: inDays(7), time: '11:00' });
  ok(r.b.inviteStatus === 'pending' && r.b.pending && !texted.length && pushed.every(p => !p.ids.includes(WSEC)) && pushed.some(p => p.ids.includes(CLERK)), 'the approvers hear of it, the invitees do not');
  r = await U(COORD, `/meetings/${sp}`, { time: '12:00' });
  ok(r.b.pending && !texted.length && db.findById('meetings', sp).inviteBefore?.time === '09:00', 'changed again while waiting: still nothing sent, and the approved time is still known');
  r = (await G(WSEC, '/meetings')).b.find(m => m.id === sp);
  ok(r && r.date === inDays(6) && r.time === '09:00' && !('inviteBefore' in r), 'invitees go on seeing what was approved');
  await SM.approveSpecialInvites(db.findById('users', CLERK), sp);
  ok(pushed.some(p => p.ids.includes(WSEC)) && texted.some(x => /UPDATED/.test(JSON.stringify(x))), 'approved: then they are told of the change');
  await U(COORD, `/meetings/${sp}`, { time: '15:00' }); await SM.declineSpecialInvites(db.findById('users', CLERK), sp, 'no');
  ok(db.findById('meetings', sp).time === '12:00' && db.findById('meetings', sp).inviteStatus === 'approved', 'declined: it stays as it was approved');
  pushed.length = 0; await U(CLERK, `/meetings/${sp}`, { time: '16:00' }); await wait();
  ok(db.findById('meetings', sp).inviteStatus === 'approved' && pushed.some(p => p.ids.includes(WSEC)), 'the Clerk’s own change goes straight out');

  head('9, 10. Marriage cases');
  db.writeAll('marriage_cases', []); db.writeAll('activity_logs', []);
  for (const st of ['signed', 'counselling', 'cleared', 'approved', 'married']) ok((await U(CFL, `/marriage/cases/${kase(st).id}/form`, { form: formOf('Changed') })).s === 423, `${st}: the interview form is locked`);
  const kc = kase('counselling', { sessionApproval: { date: '2026-10-01', minuteRef: 'M1', counsellorId: 1, counsellorName: 'Rev. Counsel' }, counselling: { meetings: [{ date: '2026-10-05', note: 'SECRETNOTE' }], summary: 'SECRETSUMMARY' } });
  ok((await U(ADMIN, `/marriage/cases/${kc.id}/form`, { form: formOf('Corrected') })).s === 200, 'an admin may still correct it');
  ok((await P(CFL, `/marriage/cases/${kc.id}/send-to-session`)).s >= 400 && db.findById('marriage_cases', kc.id).stage === 'counselling', 'a case is not dragged back to Session');
  const fd = new FormData(); fd.append('pages', new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), 's.pdf');
  CURRENT = db.findById('users', CFL); r = await fetch(`${base}/marriage/cases/${kc.id}/signed`, { method: 'POST', body: fd });
  ok(r.status >= 400 && db.findById('marriage_cases', kc.id).stage === 'counselling', 'nor by uploading a signed copy again');
  const kd = kase('signed', { counselling: { meetings: [{ date: '2026-10-05', note: 'kept' }] } });
  r = await P(CLERK, `/marriage/cases/${kd.id}/session-approval`, { date: '2026-11-01', minuteRef: 'M2', counsellorId: 1 });
  ok(r.s === 200 && db.findById('marriage_cases', kd.id).counselling.meetings.length === 1, 'recording the approval again keeps the counselling notes');
  const c1 = (await P(CFL, '/marriage/cases', { husbandName: 'A', wifeName: 'B' })).b, c2 = (await P(CFL, '/marriage/cases', { husbandName: 'C', wifeName: 'D' })).b;
  await call(ADMIN, 'DELETE', `/marriage/cases/${c1.id}`); const c3 = (await P(CFL, '/marriage/cases', { husbandName: 'E', wifeName: 'F' })).b;
  await call(ADMIN, 'DELETE', `/marriage/cases/${c3.id}`); const c4 = (await P(CFL, '/marriage/cases', { husbandName: 'G', wifeName: 'H' })).b;
  ok(new Set([c1, c2, c3, c4].map(k => k.refNo)).size === 4, 'case numbers are never given twice: ' + [c1, c2, c3, c4].map(k => k.refNo).join(' '));
  db.update('marriage_cases', kc.id, { clearanceSummary: 'SECRETCLEAR' });
  const list = await G(CLERK, '/marriage/cases'), one = await G(CLERK, `/marriage/cases/${kc.id}`);
  ok(list.s === 200 && [].concat(list.b).some(k => k.id === kc.id && /Corrected & Wife/.test(k.couple)), 'the Clerk sees the couples');
  ok(![].concat(list.b).some(k => k.id === c2.id), 'not those still being interviewed');
  ok(one.s === 200 && one.b.sessionApproval?.minuteRef === 'M1' && !/SECRET|0241112222|counsellorName|"form"|"counselling":/.test(list.t + one.t + r.t), 'names, dates, approvals; no answers, notes, phones or files');
  ok(/SECRETNOTE/.test((await G(CFL, `/marriage/cases/${kc.id}`)).t), 'CFL still has the whole case');

  head('14. Attendance figures: who sees what');
  db.writeAll('service_attendance', [{ id: 1, date: '2026-11-15', service: 'joint', year: 2026, quarter: 4, counts: { cs: counts(3), adult: counts(77) } }]);
  ok((await G(NOBODY, '/attendance/services')).s === 403, 'an account with no attendance access: none');
  r = await G(CS, '/attendance/services'); ok(r.s === 200 && r.b[0].counts.cs && !r.b[0].counts.adult, 'a recorder: their own section');
  ok((await G(CLERK, '/attendance/services')).b[0].counts.adult, 'the Clerk: all');

  head('15. Small ones');
  await P(CLERK, '/attendance/days', { date: '2026-11-22', shape: 'joint' });
  for (const v of [-5, 2.5]) ok((await U(CS, '/attendance/sections', { date: '2026-11-22', section: 'cs', entries: { joint: { male: v, female: 0, online: 0 } } })).s === 400, `a headcount of ${v} is refused`);
  ok((await P(CLERK, '/attendance/days', { date: '2026-02-31', shape: 'joint' })).s === 400 && (await P(CLERK, '/diary', { kind: 'event', title: 'X', date: '2026-02-31' })).s === 400, '31 February is refused');
  const v1 = db.insert('visitors', { name: 'Vee', steps: {} }); ok((await U(ADMIN, `/visitors/${v1.id}`, { name: ' ' })).s === 400, 'a visitor keeps a name');
  const d1 = (await P(CLERK, '/diary', { kind: 'event', title: 'Late', date: '2027-03-01', time: '10:00 am' })).b, d2 = (await P(CLERK, '/diary', { kind: 'event', title: 'Early', date: '2027-03-01', time: '9:00 am' })).b;
  ok((await U(CLERK, `/diary/${d1.id}`, { title: ' ' })).s === 400, 'a diary entry keeps a title');
  r = (await G(CLERK, '/diary?from=2027-03-01&to=2027-03-01')); const idx = s => r.t.indexOf(s); ok(d2.id && idx('Early') > -1 && idx('Early') < idx('Late'), '9 am comes before 10 am');
  const sit2 = db.insert('minutes_docs', { kind: 'session', date: '2027-04-01', time: '18:00', title: 'Session Meeting' });
  meeting({ entityType: 'congregation', entityId: 0, entityName: 'Session', title: 'Session Meeting', date: '2027-04-01', status: 'scheduled', sessionMinutesId: sit2.id });
  r = await G(CLERK, '/diary?from=2027-04-01&to=2027-04-01'); ok((r.t.match(/"key":"(minutes|session|sitting|meeting)[^"]*"/g) || []).length === 1, 'a Session meeting is in the diary once');
  const cc = db.insert('counselling_cases', { status: 'completed', sessions: [] }); ok((await P(CFL, `/counselling/cases/${cc.id}/sessions`, { note: 'x' })).s === 423, 'a completed counselling case takes no new session');
  db.writeAll('service_days', Array.from({ length: 40 }, (_, i) => ({ id: i + 1, date: key(new Date(2025, 0, 5 + 7 * i)), shape: 'joint', status: 'confirmed', sections: {} })));
  ok((await G(CLERK, '/attendance/days')).b.days.length === 40, 'the Clerk’s page knows every confirmed Sunday, not the last 30');
  const gm = meeting({ entityType: 'group', entityId: 1, entityName: 'YPG', kind: 'general', title: 'General', date: past });
  ok((await P(YPG, `/meetings/${gm.id}/attendance`, { membersMale: -3, membersFemale: 4 })).s === 400, 'nor a negative headcount at a general meeting');
  ok((await P(YPG, `/meetings/${gm.id}/attendance`, { membersMale: 3, membersFemale: 4 })).s === 200, 'a general meeting’s headcount is recorded');
  r = await U(YPG, '/attendance/groups', { date: past, membersMale: 9, membersFemale: 9 }); ok(r.s === 400 && /Meetings page/.test(r.b.error), 'and changed only where it was recorded: ' + r.b.error);
  const E = require(path.join(root, 'utils/elections'));
  const el = db.insert('elections', { title: 'E', status: 'draft' });
  r = E.reviewRows(el, [{ name: 'Kojo Two', phone: '0241000001', memberNo: 'M9' }, { name: 'Kojo Two', phone: '0241000002', memberNo: 'M9' }]);
  ok(r[1].status === 'ok' && r[1].warnings?.length === 1 && !r[0].warnings?.length, 'one voter on two phones: warned, not refused');
const e2 = db.insert('elections', { title: 'E2', status: 'confirmed', openAt: '2027-05-02T10:00:00.000Z', closeAt: '2027-05-02T16:00:00.000Z' });
  r = await P(ADMIN, `/elections/${e2.id}/extend`, { closeAt: '2027-05-01T10:00:00Z' }); ok(r.s === 400 && db.findById('elections', e2.id).closeAt.startsWith('2027-05-02'), 'polls cannot close before they open');

  head('16. Names never go into a page’s script');
  const pages = ['attendance', 'meetings', 'meeting-minutes', 'marriage', 'diary', 'visitors', 'counselling', 'elections'].map(p => `page-${p}.js`).concat('meetings-special.js');
  const bad = pages.flatMap(f => fs.readFileSync(path.join(root, 'public/js', f), 'utf8').split('\n').map((l, i) => [f, i + 1, l]).filter(([, , l]) => /on(click|change|input)="[^"]*'\$\{esc\(/.test(l))).map(([f, i]) => `${f}:${i}`);
  ok(!bad.length, 'no text inside onclick ' + bad.join(' '));

  server.close();
  console.log(`\n${n - fail}/${n} passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
