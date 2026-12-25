// Faults found in the 25 Dec 2026 review (0.4.52). Each check failed before its fix.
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

  srv.close();
  console.log(`\n${n - fail}/${n} checks — ${fail ? fail + ' FAILED' : 'all green'}`);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
