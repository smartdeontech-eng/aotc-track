// Attendance coordinators (attendance.notify) get EVERY Sunday attendance
// notification (Dec 2026); everyone else only what they owe. Also the one-time
// migration that gives existing Coordinator accounts the right. Throwaway data in $HOME/sbx.
process.env.AOTC_DATA_DIR = process.env.HOME + '/sbx';
const path = require('path'); const root = require('path').join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth,
  requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); },
  requirePermission: p => (q, r, nx) => { q.user = CURRENT; return (['admin', 'localadmin'].includes(CURRENT.role) || (CURRENT.permissions || []).includes(p)) ? nx() : r.status(403).json({ error: 'no' }); } } };
const db = require(path.join(root, 'utils/db'));
const sent = { push: [], sms: [], mail: [] };
const push = require(path.join(root, 'utils/push'));
push.sendPushToUsers = async (ids, payload) => { sent.push.push({ ids: [...new Set(ids.map(Number))].sort((a, b) => a - b), payload }); return { sent: ids.length }; };
const sms = require(path.join(root, 'utils/sms')); sms.sendSms = async ({ to, message }) => { sent.sms.push({ to, message }); return { ok: true }; };
const mailer = require(path.join(root, 'utils/mailer')); mailer.sendMail = async ({ to, subject }) => { sent.mail.push({ to, subject }); return {}; };
const R = require(path.join(root, 'utils/reminders'));
const M = require(path.join(root, 'utils/migrations/attendanceNotify2026'));
const reset = () => { sent.push = []; sent.sms = []; sent.mail = []; };
const mk = (id, name, role, perms = [], extra = {}) => ({ id, name, email: `u${id}@t.test`, phone: `02400000${id}`, role, permissions: perms, ...extra });
const USERS = [
  mk(1, 'Admin', 'admin'),
  mk(8, 'Session Clerk', 'clerk', ['approvals.manage']),
  mk(20, 'CS Recorder', 'secretary', ['attendance.cs']),
  mk(21, 'JY Recorder', 'secretary', ['attendance.jy']),
  mk(22, 'Main Recorder', 'staff', ['attendance.main']),
  mk(26, 'Coordinator', 'coordinator', ['congregation.view']),            // gets it from the migration
  mk(27, 'Ticked by hand', 'viewer', ['attendance.notify']),
  mk(28, 'Coordinator switched off', 'coordinator', [], { disabled: true }),
  mk(29, 'Coordinator who unticked', 'coordinator', ['congregation.view']),
];
const SUN = '2026-11-29';
const at = (d, h) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, h, 30); };
const setDay = day => db.writeAll('service_days', day ? [{ id: 1, date: SUN, shape: 'joint', status: 'open', ...day }] : []);
const sec = (cs, jy, adult) => ({ cs: { status: cs }, jy: { status: jy }, adult: { status: adult } });
const ids = () => [...new Set(sent.push.flatMap(p => p.ids))].sort((a, b) => a - b);
const pushTo = id => sent.push.filter(p => p.ids.includes(id));

(async () => {
  db.writeAll('users', USERS); db.writeAll('reminder_log', []); db.writeAll('migrations', []); db.writeAll('activity_log', []);

  head('Permission and migration');
  const authSrc = require('fs').readFileSync(path.join(root, 'middleware/auth.js'), 'utf8');
  ok(/'attendance\.notify':/.test(authSrc), 'attendance.notify declared in middleware/auth.js');
  ok(/coordinator: \[[^\]]*'attendance\.notify'/.test(authSrc), 'Coordinator role carries it by default');
  ok(/'attendance\.notify'/.test(require('fs').readFileSync(path.join(root, 'public/js/page-users.js'), 'utf8')), 'offered on User Accounts (Attendance & Meetings group)');
  const ch = M.run();
  ok(ch && ch.map(c => c.id).sort().join() === '26,28,29', 'migration adds it to the three Coordinator accounts: ' + (ch || []).map(c => c.id));
  ok((db.findById('users', 26).permissions || []).includes('congregation.view'), 'their other rights kept');
  ok(M.run() === null, 'migration never runs twice');
  // 29 unticks it afterwards — must stick.
  db.update('users', 29, { permissions: ['congregation.view'] });
  ok(M.run() === null && !(db.findById('users', 29).permissions || []).includes('attendance.notify'), 'unticking afterwards sticks');

  head('Reminders');
  setDay({ sections: sec('submitted', 'draft', 'pending') });
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 13));
  ok(ids().join() === '21,22,26,27', '1pm → owers (21, 22) + coordinators (26, 27), not 28 (off) or 29 (unticked): ' + ids());
  const c = pushTo(26)[0];
  ok(c && /outstanding: JY \(saved, not submitted\), Main Church/.test(c.payload.body), 'coordinator gets one summary of everything: ' + (c && c.payload.body));
  ok(pushTo(26).length === 1, 'coordinator gets one message, not several');
  ok(!pushTo(21).some(p => /Main Church/.test(p.payload.body)), 'JY recorder still told only about JY');
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 18));
  const smsTo = sent.sms.map(s => s.to);
  ok(smsTo.includes('0240000026') && smsTo.includes('0240000027'), '6pm SMS reaches the coordinators: ' + smsTo);
  ok(!smsTo.includes('024000008') && !smsTo.includes('024000001'), '6pm SMS still not to Clerk or admin');
  setDay(null); db.writeAll('reminder_log', []);
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 13));
  ok(ids().join() === '8,26,27' && /outstanding: day not set up/.test(pushTo(26)[0].payload.body), 'day not set up → Clerk + coordinators');
  setDay({ sections: sec('submitted', 'submitted', 'submitted') }); db.writeAll('reminder_log', []);
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 13));
  ok(ids().join() === '8,26,27' && /final confirmation/.test(pushTo(26)[0].payload.body), 'all in → Clerk + coordinators');
  setDay({ status: 'confirmed', sections: sec('submitted', 'submitted', 'submitted') }); db.writeAll('reminder_log', []);
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 13));
  ok(sent.push.length === 0, 'confirmed → nobody, coordinators included');

  head('Notices from the attendance page');
  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json()); app.use('/api/attendance', require(path.join(root, 'routes/attendance')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (who, url, body) => { CURRENT = db.findById('users', who); const r = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.status; };
  const wait = () => new Promise(r => setTimeout(r, 30));
  setDay(null); db.writeAll('service_attendance', []);
  reset(); await call(8, '/api/attendance/days', { date: SUN, shape: 'joint' }); await wait();
  ok(ids().join() === '20,21,22,26,27', 'day set up → recorders + coordinators: ' + ids());
  ok(/recorders can now enter/.test(pushTo(26)[0].payload.body) && !/you can now enter your section/.test(pushTo(26)[0].payload.body), 'coordinator not told to "enter your section"');
  reset(); await call(21, '/api/attendance/days/request-setup', { date: '2026-12-06' }); await wait();
  ok(ids().join() === '8,26,27', 'set-up requested → Clerk + coordinators');
  setDay({ sections: sec('submitted', 'submitted', 'draft') });
  reset(); await call(22, '/api/attendance/sections/submit', { date: SUN, section: 'adult' }); await wait();
  ok(ids().join() === '8,26,27', 'section submitted → Clerk + coordinators');
  setDay({ sections: sec('submitted', 'submitted', 'submitted') });
  reset(); await call(8, '/api/attendance/sections/reopen', { date: SUN, section: 'jy' }); await wait();
  ok(ids().join() === '21,26,27' && /reopened for correction by/.test(pushTo(26)[0].payload.body), 'section reopened → JY recorder + coordinators (neutral wording)');
  setDay({ sections: sec('submitted', 'submitted', 'submitted') });
  reset(); await call(8, '/api/attendance/days/confirm', { date: SUN }); await wait();
  ok(ids().join() === '20,21,22,26,27', 'day confirmed → recorders + coordinators (the Clerk confirmed it himself)');
  server.close();
  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
