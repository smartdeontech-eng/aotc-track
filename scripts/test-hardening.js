// Faults found in the 25 Dec 2026 review (0.4.52, 0.4.53). Each check failed before its fix.
//   node scripts/test-hardening.js      (its own throwaway records folder)
const fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-hard-'));
process.env.AOTC_DATA_DIR = dir;
process.env.JWT_SECRET = 'h'.repeat(48);
delete process.env.SMS_API_KEY; delete process.env.SMTP_HOST;
let n = 0, fail = 0; const ok = (c, m) => { n++; if (!c) fail++; console.log((c ? '  PASS ' : '  FAIL ') + m); };
const bcrypt = require('bcryptjs'), express = require('express');
const db = require('../utils/db');
const mailer = require('../utils/mailer');
const live = path.join(root, 'data', 'settings.json');
const liveBefore = fs.existsSync(live) ? fs.readFileSync(live, 'utf8') : null;

(async () => {
  // ---- settings go beside the records in use, never into the live folder
  require('../utils/settings').updateSettings({ companyName: 'Throwaway' });
  ok(fs.existsSync(path.join(dir, 'settings.json')), 'settings are written to the folder in use');
  ok((fs.existsSync(live) ? fs.readFileSync(live, 'utf8') : null) === liveBefore, 'the live settings file is untouched');

  // ---- the minutes engine: the app's own copy, everywhere
  const bad = [];
  for (const d of ['routes', 'utils']) for (const f of fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.js') && f !== 'minutesLib.js'))
    if (/require\(['"]@deontech\/minutes/.test(fs.readFileSync(path.join(root, d, f), 'utf8'))) bad.push(`${d}/${f}`);
  ok(!bad.length, `nothing loads the engine from node_modules, which a release does not install ${bad.join(', ')}`);

  // ---- every right has a heading on User Accounts
  const { PERMISSIONS } = require('../middleware/auth');
  const page = fs.readFileSync(path.join(root, 'public/js/page-users.js'), 'utf8');
  const groups = page.slice(page.indexOf('const PERM_GROUPS'), page.indexOf('];\n', page.indexOf('const PERM_GROUPS')));
  const left = Object.keys(PERMISSIONS).filter(k => !groups.includes(`'${k}'`));
  ok(!left.length, `no right is left under "Other" ${left.join(', ')}`);

  // ---- sign-in
  const app = express(); app.use(express.json()); app.use(require('cookie-parser')()); app.use('/api/auth', require('../routes/auth'));
  const srv = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const post = async (u, body) => { const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/auth${u}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const mk = (email, o = {}) => db.insert('users', { name: 'A Person', email, role: 'secretary', permissions: [], passwordHash: bcrypt.hashSync('One-Time-Pass-1!', 4), mustChangePassword: true, twoFactorEnabled: true, twoFactorMethod: 'email', ...o });
  const u = mk('a@t.com');
  const s = await post('/login', { email: 'a@t.com', password: 'One-Time-Pass-1!' });
  const first = await post('/login/complete-password-change', { pendingToken: s.body.pendingToken, newPassword: 'My-Own-Choice-22!' });
  ok(first.status === 200 && first.body.twoFactorRequired, 'choosing a password still leads to the code');
  const again = await post('/login/complete-password-change', { pendingToken: s.body.pendingToken, newPassword: 'Somebody-Elses-33!' });
  ok(again.status === 401 && bcrypt.compareSync('My-Own-Choice-22!', db.findById('users', u.id).passwordHash), 'the same step cannot set the password again');
  const off = mk('off@t.com'); const so = await post('/login', { email: 'off@t.com', password: 'One-Time-Pass-1!' });
  db.update('users', off.id, { disabled: true });
  ok((await post('/login/complete-password-change', { pendingToken: so.body.pendingToken, newPassword: 'My-Own-Choice-22!' })).status === 403, 'nor can an account switched off meanwhile');
  ok([400, 401].includes((await post('/login', { email: 'a@t.com', password: 12345 })).status), 'a password that is not text is refused, not a server error');

  // ---- the public "forgot my login email" form
  const sent = []; mailer.setTransport({ sendMail: async m => { sent.push(m); return {}; } });
  mk('admin@t.com', { role: 'admin' }); mk('b@t.com', { phone: '0241234567' });
  await post('/forgot-email', { phone: '0241234567', name: '<a href="https://evil.example">Click to verify</a>' });
  await new Promise(r => setTimeout(r, 100));
  ok(sent.length === 1 && !/<a href="https:\/\/evil/.test(sent[0].html) && /&lt;a href/.test(sent[0].html), 'what a stranger types there arrives as text, not as a link');

  // ---- calendar days on a clock west of Greenwich
  const out = require('child_process').execFileSync(process.execPath, ['-e', "const d=require('./utils/dates');console.log(d.yearOfDay('2027-01-01'),d.quarterOfDay('2027-07-01'))"], { cwd: root, env: { ...process.env, TZ: 'America/Toronto' }, encoding: 'utf8' }).trim();
  ok(out === '2027 3', `1 January is in its own year and 1 July in Q3 (${out})`);

  // ---- a test run can never text or email real people
  const env = path.join(dir, 'x'); fs.mkdirSync(env); fs.writeFileSync(path.join(env, '.env'), 'SMS_API_KEY=live-key\nSMTP_HOST=live.example\n');
  const head = fs.readFileSync(path.join(root, 'server.js'), 'utf8').split("const express = require('express');")[0];
  const run = extra => require('child_process').execFileSync(process.execPath, ['-e', head.replace(/require\('dotenv'\)/, `require(${JSON.stringify(path.join(root, 'node_modules/dotenv'))})`) + ';console.log(process.env.SMS_API_KEY||"none", process.env.SMTP_HOST||"none")'], { cwd: env, env: { PATH: process.env.PATH, ...extra }, encoding: 'utf8' }).trim();
  ok(run({ AOTC_DATA_DIR: dir }) === 'none none', 'on a throwaway copy the live keys in .env are not loaded');
  ok(run({ AOTC_DATA_DIR: dir, SMS_API_KEY: 'stub' }).startsWith('stub'), 'a key the test sets itself is kept');
  ok(run({ NODE_ENV: 'production', AOTC_DATA_DIR: dir }) === 'live-key live.example', 'the live server is unchanged');

  // ---------- 0.4.53 ----------
  // ---- access level: as it is now, not as it was at sign-in
  const probe = express(); probe.use(require('cookie-parser')());
  const { requireAuth, requireRole } = require('../middleware/auth');
  probe.get('/admin', requireAuth, requireRole('admin', 'localadmin'), (q, r) => r.json({ role: q.user.role, name: q.user.name }));
  const ps = await new Promise(r => { const x = probe.listen(0, '127.0.0.1', () => r(x)); });
  const was = mk('was-admin@t.com', { role: 'localadmin', mustChangePassword: false });
  const cookie = 'token=' + require('jsonwebtoken').sign({ id: was.id, name: was.name, email: was.email, role: 'localadmin', sv: 0 }, process.env.JWT_SECRET);
  const asAdmin = () => fetch(`http://127.0.0.1:${ps.address().port}/admin`, { headers: { cookie } }).then(r => r.status);
  ok(await asAdmin() === 200, 'an administrator is let in');
  db.update('users', was.id, { role: 'viewer', permissions: ['congregation.view'] });
  ok(await asAdmin() === 403, 'made a viewer, the open session stops being an administrator at once');
  ps.close();

  // ---- nothing the app sends by itself goes out at night
  const texts = []; const sms = require('../utils/sms'); sms.sendSms = async m => { texts.push(m); return {}; };
  require('../utils/push').sendPushToUsers = async () => ({ sent: 0 });
  for (const k of ['../utils/reminders', '../utils/specialMeetings']) delete require.cache[require.resolve(k)];
  const R = require('../utils/reminders');
  mk('clerk@t.com', { role: 'clerk', permissions: ['approvals.manage', 'fundraising.manage'], phone: '0201111111', mustChangePassword: false });
  db.insert('committees', { code: 'ME', name: 'Mission', active: true }); const com = db.findOne('committees', c => c.code === 'ME');
  db.insert('members', { entityType: 'committee', entityId: com.id, name: 'Secretary One', position: 'Secretary', phone: '0202222222' });
  db.insert('fundraising_ious', { name: 'Ama', contact: '0203333333', amount: 100, status: 'open', dueDate: '2027-03-10', createdAt: '2027-03-09T10:00:00Z' });
  db.insert('marriage_cases', { refNo: 'M1', stage: 'approved', banns: [{ no: 1, date: '2027-03-10' }], form: {}, dates: {} });
  db.insert('visitors', { name: 'New Person', status: 'new-member', createdAt: '2027-02-01T10:00:00Z', steps: [{ key: 'call7', done: false }] });
  db.insert('action_points', { status: 'open', targetDate: '2027-03-10', text: 'Paint', entityName: 'Mission', entityType: 'committee', entityId: com.id, responsibleMemberId: db.findOne('members', m => m.name === 'Secretary One').id });
  const all = async at => { const b = texts.length; for (const f of ['checkQuarterReminders', 'checkStatutoryReminders', 'checkVisitorFollowups', 'checkIouReminders', 'checkBannsReminders', 'checkActionPointReminders']) await R[f](at); return texts.length - b; };
  ok(await all(new Date(2027, 2, 10, 0, 20)) === 0, 'twenty past midnight: nobody is texted');
  const day = await all(new Date(2027, 2, 10, 8, 20));
  ok(day >= 5, `the same reminders go out in the morning (${day} texts)`);
  ok(await all(new Date(2027, 2, 10, 9, 20)) === 0, 'and only once');
  const n0 = texts.length;
  const mtg = o => db.insert('meetings', { status: 'scheduled', kind: 'general', entityType: 'committee', entityId: com.id, entityName: 'Mission', title: 'Meeting', mode: 'physical', venueName: 'Hall', ...o });
  mtg({ date: '2027-03-12', time: '22:00' });
  await R.checkMeetingReminders(new Date(2027, 2, 11, 22, 30)); ok(texts.length === n0, 'a meeting reminder that falls due at 10.30 at night waits');
  await R.checkMeetingReminders(new Date(2027, 2, 12, 8, 0)); ok(texts.length === n0 + 1, 'and goes out in the morning');
  mtg({ date: '2027-03-14', time: '07:30', title: 'Early' });
  await R.checkMeetingReminders(new Date(2027, 2, 13, 9, 0)); await R.checkMeetingReminders(new Date(2027, 2, 14, 6, 0));
  ok(texts.filter(t => /Early/.test(t.message)).length === 2, 'an early meeting still gets both of its reminders');
  mtg({ kind: 'special', inviteStatus: 'approved', specialType: 'Training', title: 'Books', date: '2027-03-16', time: '15:00', invitees: [{ rid: -1000001, key: 'g:1', name: 'Ama', phone: '0204444444' }] });
  await R.checkMeetingReminders(new Date(2027, 2, 16, 10, 0));
  ok(/Reminder \(today\)/.test(texts[texts.length - 1].message), 'a meeting this afternoon is "today", not "tomorrow"');

  // ---- texting a whole roster
  const { toText, MAX_TEXTS } = require('../utils/textLimit');
  ok(toText(['0244000001', '+233 244000001', '244000001', '', null], 'x').length === 1, 'the same number is texted once, however it is written');
  const many = Array.from({ length: MAX_TEXTS + 7 }, (_, i) => '02440' + String(10000 + i));
  ok(toText(many, 'Big meeting').length === MAX_TEXTS && db.findOne('notifications', x => /Big meeting.*other 7 got no text/.test(x.message)), 'when a roster is longer than the limit, it says how many were left out');

  // ---- backups: days, not number of releases
  const { toPrune } = require('../utils/backup');
  const names = []; for (let d = 1; d <= 20; d++) { const dd = String(d).padStart(2, '0'); names.push(`backup-202612${dd}-020000`); if (d === 20) for (let k = 0; k < 14; k++) names.push(`backup-202612${dd}-10${String(k).padStart(2, '0')}00`); }
  const left2 = names.filter(x => !toPrune(names).includes(x));
  ok(new Set(left2.map(x => x.slice(7, 15))).size === 14, 'fourteen releases in one day still leave fourteen days of backups');

  srv.close();
  console.log(`\n${n - fail}/${n} checks — ${fail ? fail + ' FAILED' : 'all green'}`);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
