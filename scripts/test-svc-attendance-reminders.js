// Sunday attendance notifications go ONLY to the people who still owe something
// (Dec 2026). Covers the escalation reminders (utils/reminders.js) and the pushes
// the attendance page sends (routes/attendance.js). Throwaway data in $HOME/sbx.
process.env.AOTC_DATA_DIR = process.env.HOME + '/sbx';
const path = require('path'); const root = require('path').join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);

// Stub auth before the route loads.
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth,
  requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); },
  requirePermission: p => (q, r, nx) => { q.user = CURRENT; return (['admin', 'localadmin'].includes(CURRENT.role) || (CURRENT.permissions || []).includes(p)) ? nx() : r.status(403).json({ error: 'no' }); } } };

const db = require(path.join(root, 'utils/db'));
// Capture every send instead of sending.
const sent = { push: [], sms: [], mail: [] };
const push = require(path.join(root, 'utils/push'));
push.sendPushToUsers = async (ids, payload) => { sent.push.push({ ids: [...new Set(ids.map(Number))].sort((a, b) => a - b), payload }); return { sent: ids.length }; };
const sms = require(path.join(root, 'utils/sms')); sms.sendSms = async ({ to, message }) => { sent.sms.push({ to, message }); return { ok: true }; };
const mailer = require(path.join(root, 'utils/mailer')); mailer.sendMail = async ({ to, subject }) => { sent.mail.push({ to, subject }); return {}; };
const R = require(path.join(root, 'utils/reminders'));
const reset = () => { sent.push = []; sent.sms = []; sent.mail = []; };

const mk = (id, name, role, perms = [], extra = {}) => ({ id, name, email: `u${id}@t.test`, phone: `02400000${id}`, role, permissions: perms, ...extra });
const USERS = [
  mk(1, 'Admin', 'admin'), mk(2, 'Local Admin', 'localadmin'),
  mk(8, 'Session Clerk', 'clerk', ['approvals.manage']),
  mk(20, 'CS Recorder', 'secretary', ['attendance.cs']),
  mk(21, 'JY Recorder', 'secretary', ['attendance.jy']),
  mk(22, 'Church Administrator', 'staff', ['attendance.main']),
  mk(23, 'Main Recorder 2', 'staff', ['attendance.main']),
  mk(24, 'Switched off', 'staff', ['attendance.main'], { disabled: true }),
  mk(25, 'WF Secretary', 'secretary', ['planning.manage']),
];
const SUN = '2026-11-29';
const at = (d, h) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, h, 30); };
const setDay = day => db.writeAll('service_days', day ? [{ id: 1, date: SUN, shape: 'joint', status: 'open', ...day }] : []);
const sec = (cs, jy, adult) => ({ cs: { status: cs }, jy: { status: jy }, adult: { status: adult } });
const owedIds = () => [...R.serviceAttendanceOwed(db.findOne('service_days', d => d.date === SUN)).keys()].sort((a, b) => a - b);
const allPushIds = () => [...new Set(sent.push.flatMap(p => p.ids))].sort((a, b) => a - b);

(async () => {
  db.writeAll('users', USERS); db.writeAll('reminder_log', []); db.writeAll('push_subscriptions', []);

  head('Who owes what');
  setDay(null);
  ok(JSON.stringify(owedIds()) === '[8]', 'day not set up → Session Clerk only (not recorders, not admins): ' + owedIds());
  setDay({ sections: sec('submitted', 'draft', 'pending') });
  ok(JSON.stringify(owedIds()) === '[21,22,23]', 'CS in, JY draft, Main not in → JY + the two active Main recorders only: ' + owedIds());
  const o = R.serviceAttendanceOwed(db.findOne('service_days', d => d.date === SUN));
  ok(o.get(21).items.length === 1 && /submit the JY figures \(saved/.test(o.get(21).items[0]), 'JY recorder told to SUBMIT the JY draft, nothing about Main');
  ok(/enter and submit the Main Church/.test(o.get(22).items[0]) && o.get(22).items.length === 1, 'Main recorder told only about Main Church');
  setDay({ sections: sec('submitted', 'submitted', 'submitted') });
  ok(JSON.stringify(owedIds()) === '[8]', 'all sections in → Session Clerk only, to confirm');
  setDay({ status: 'confirmed', sections: sec('submitted', 'submitted', 'submitted') });
  ok(owedIds().length === 0, 'confirmed → nobody');
  db.writeAll('users', USERS.filter(u => u.id !== 21));
  setDay({ sections: sec('submitted', 'pending', 'submitted') });
  ok(JSON.stringify(owedIds()) === '[8]', 'JY has no recorder → the Clerk owes it');
  db.writeAll('users', USERS.map(u => u.id === 8 ? { ...u, permissions: [] } : u));
  setDay({ sections: sec('submitted', 'submitted', 'submitted') });
  ok(JSON.stringify(owedIds()) === '[1,2]', 'nobody holds approvals.manage → admins as the fallback');
  db.writeAll('users', USERS);

  head('Reminder runs');
  setDay({ sections: sec('submitted', 'draft', 'pending') });
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 13));
  ok(JSON.stringify(allPushIds()) === '[21,22,23]', '1pm push → only 21, 22, 23: ' + allPushIds());
  ok(sent.push.length === 2, 'two different messages (JY, Main), not one list of everything');
  ok(sent.push.every(p => !(/JY/.test(p.payload.body) && /Main Church/.test(p.payload.body))), 'no message mentions both sections');
  ok(sent.sms.length === 0 && sent.mail.length === 0, '1pm is push only');
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 13));
  ok(sent.push.length === 0, 'same slot again → nothing (deduplicated)');
  reset(); await R.checkServiceAttendanceReminders(at(SUN, 18));
  const smsTo = sent.sms.map(s => s.to).sort();
  ok(JSON.stringify(allPushIds()) === '[21,22,23]', '6pm push → still only 21, 22, 23');
  ok(!smsTo.includes('024000008') && !smsTo.includes('024000001') && !smsTo.includes('024000002') && !smsTo.includes('0240000020') && !smsTo.includes('0240000024'), '6pm SMS not to Clerk, admin, CS recorder (done) or switched-off account: ' + smsTo);
  ok(new Set(smsTo).size === smsTo.length, 'no number texted twice');
  ok(sent.mail.every(m => ['u21@t.test', 'u22@t.test', 'u23@t.test'].includes(m.to)), 'email only to those owing');

  head('Pushes from the attendance page');
  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json()); app.use('/api/attendance', require(path.join(root, 'routes/attendance')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (who, url, body) => { CURRENT = USERS.find(u => u.id === who); const r = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const wait = () => new Promise(r => setTimeout(r, 30));
  setDay(null); db.writeAll('service_attendance', []);
  reset(); await call(8, '/api/attendance/days', { date: SUN, shape: 'joint' }); await wait();
  ok(JSON.stringify(allPushIds()) === '[20,21,22,23]', '"day open" → active recorders only (no admins, not the switched-off one): ' + allPushIds());
  ok(!allPushIds().includes(1) && !allPushIds().includes(25), '"day open" does not reach admins or unrelated accounts');
  reset(); await call(21, '/api/attendance/days/request-setup', { date: '2026-12-06' }); await wait();
  ok(JSON.stringify(allPushIds()) === '[8]', 'setup request → Session Clerk only: ' + allPushIds());
  setDay({ sections: sec('submitted', 'submitted', 'submitted') });
  reset(); await call(8, '/api/attendance/sections/reopen', { date: SUN, section: 'jy' }); await wait();
  ok(JSON.stringify(allPushIds()) === '[21]', 'JY reopened → JY recorder only (was: every admin too): ' + allPushIds());
  setDay({ sections: sec('submitted', 'submitted', 'draft') });
  reset(); await call(22, '/api/attendance/sections/submit', { date: SUN, section: 'adult' }); await wait();
  ok(JSON.stringify(allPushIds()) === '[8]', 'Main submitted → Session Clerk only: ' + allPushIds());
  server.close();
  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
