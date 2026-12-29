// Sign-in, accounts, workspaces, ShareHub, check-in and backups — the faults
// found in the whole-app test of Dec 2026, one check or more for each.
// Real routes and real sign-in cookies, throwaway data in its own temp folder.
const fs = require('fs'); const os = require('os'); const path = require('path'); const vm = require('vm');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-access-'));
process.env.AOTC_DATA_DIR = path.join(TMP, 'data'); fs.mkdirSync(process.env.AOTC_DATA_DIR);
process.env.JWT_SECRET = 'test-check-access-'.repeat(4);
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const need = m => require(path.join(root, 'node_modules', m));
const mod = m => require(path.join(root, m));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// Nothing leaves the machine; codes are read from here.
mod('utils/mailer').sendMail = async () => ({});
let lastCode = null; // without a mail server the code is printed
const log = console.log; console.log = (...a) => { const m = /\[dev-otp\].*?(\d{6})\s*$/.exec(String(a[0])); if (m) lastCode = m[1]; else log(...a); };
mod('utils/sms').sendSms = async () => ({ ok: true });
mod('utils/push').sendPushToUsers = async () => ({ sent: 0 });

const db = mod('utils/db'); const { ROLE_DEFAULT_PERMISSIONS } = mod('middleware/auth');
const jwt = need('jsonwebtoken'); const bcrypt = need('bcryptjs'); const express = need('express');
const PW = 'Old#Pass12345', NEW = 'Brand#New98765'; const hash = bcrypt.hashSync(PW, 4);
const user = (name, role, x = {}) => db.insert('users', { name, email: `${name.toLowerCase().replace(/\W/g, '')}@t.test`, phone: '', role, entity: null, permissions: [...(ROLE_DEFAULT_PERMISSIONS[role] || [])], passwordHash: hash, twoFactorEnabled: false, ...x });
const cookie = id => 'token=' + jwt.sign({ id, sv: (db.findById('users', id) || {}).sessionVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });

(async () => {
  const app = express(); app.use(express.json()); app.use(need('cookie-parser')());
  [['auth', 'auth'], ['checkin', 'checkin'], ['documents', 'documents'], ['unlocks', 'unlocks'], ['inbox', 'inbox']].forEach(([u, f]) => app.use('/api/' + u, mod('routes/' + f)));
  app.use((e, _q, r, _n) => r.status(500).json({ error: String(e.message) }));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}/api`;
  const raw = (ck, method, url, body) => fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(ck ? { cookie: ck } : {}) }, body: body && JSON.stringify(body) });
  const call = async (who, method, url, body) => {
    const r = await raw(typeof who === 'number' ? cookie(who) : who, method, url, body);
    const set = (r.headers.getSetCookie() || []).find(c => c.startsWith('token='));
    return { s: r.status, b: await r.json().catch(() => ({})), cookie: set && set.split(';')[0] };
  };

  const com = {}; [['ME', 'visitors'], ['FIN', 'finance'], ['CFL', 'counselling'], ['WEL', null]].forEach(([code, special]) => { com[code] = db.insert('committees', { code, name: code, special, active: true }).id; });
  const grp = db.insert('groups', { code: 'WF', name: "Women's Fellowship", active: true }).id;
  const admin = user('Admin', 'admin').id;
  const clerk = user('Clerk', 'clerk').id;
  const manager = user('Manager', 'coordinator', { permissions: ['staff.manage', 'users.request'] }).id;
  const sec = user('Sec', 'secretary', { entity: { type: 'group', id: grp }, phone: '0244000001' }).id;
  const secWs = user('Sec ws', 'secretary', { name: 'Sec', entity: { type: 'committee', id: com.WEL }, linkedTo: sec, passwordHash: bcrypt.hashSync('random', 4) }).id;

  head('1  Meeting dates');
  const XSS = '2026-01-01<img src=x onerror=alert(1)>';
  ok((await call(sec, 'POST', '/checkin/meetings', { entityId: grp, date: XSS })).s === 400, 'markup is refused');
  ok((await call(sec, 'POST', '/checkin/meetings', { entityId: grp, date: '2026-02-31' })).s === 400, '31 February is refused');
  const mt = await call(sec, 'POST', '/checkin/meetings', { entityId: grp, date: '2026-02-03' });
  ok(mt.s === 200 && (await call(sec, 'PUT', `/checkin/meetings/${mt.b.id}`, { date: XSS })).s === 400, 'a real day is kept, and cannot be changed to markup');
  ok(!/\$\{m\.date\}/.test(read('public/js/page-checkin.js')), 'the page escapes the date');

  head('2  Ids are never given out twice');
  const a = user('Gone', 'viewer').id;
  db.insert('user_notifications', { userId: a, title: 'private' }); db.insert('push_subscriptions', { userId: a, endpoint: 'https://x.test/1' });
  const oldCookie = cookie(a);
  ok((await call(admin, 'DELETE', `/auth/users/${a}`)).s === 200 && !db.findOne('user_notifications', x => x.userId === a) && !db.findOne('push_subscriptions', x => x.userId === a), 'deleting an account clears its notifications and devices');
  const mk = await call(admin, 'POST', '/auth/users', { name: 'New Person', email: ' new@t.test ', password: NEW, role: 'viewer' });
  ok(mk.s === 201 && mk.b.id > a, 'the next account gets a new id');
  ok((await call(oldCookie, 'GET', '/auth/me')).s === 401, 'the old cookie opens nothing');
  ok(db.findById('users', mk.b.id).sessionVersion > 0, 'a new account starts from a random session version');
  const child = execFileSync(process.execPath, ['-e', `const db=require(${JSON.stringify(path.join(root, 'utils/db'))});const r=db.insert('t',{});db.remove('t',r.id);console.log(r.id)`], { env: process.env }).toString().trim();
  ok(db.insert('t', { id: undefined }).id === Number(child) + 1, 'also between two processes, and with an empty id passed in');

  head('3  A new password signs the person out everywhere');
  let there = cookie(secWs), here = cookie(sec);
  let r = await call(here, 'POST', '/auth/change-password', { currentPassword: PW, newPassword: NEW });
  ok(r.s === 200 && (await call(there, 'GET', '/auth/me')).s === 401, 'the session in the other workspace ends');
  ok((await call(r.cookie, 'GET', '/auth/me')).s === 200, 'the one that changed it stays');
  db.update('users', sec, { passkeys: [{ id: 'k1' }] }); db.update('users', secWs, { passkeys: [{ id: 'k2' }] }); there = cookie(secWs);
  r = await call(admin, 'POST', `/auth/users/${sec}/reset-password`, { newPassword: PW });
  ok(r.s === 200 && (await call(there, 'GET', '/auth/me')).s === 401 && [sec, secWs].every(i => !(db.findById('users', i).passkeys || []).length), 'a reset by an administrator too, and clears every passkey');

  head('4  ShareHub: "no access" follows the person');
  const { PDFDocument } = need('pdf-lib'); const pdf = await PDFDocument.create(); pdf.addPage([200, 200]); const bytes = Buffer.from(await pdf.save());
  const docDir = path.join(root, 'document-files'); const hadDir = fs.existsSync(docDir) && fs.readdirSync(docDir).length;
  const file = `doc-test-access-${process.pid}.pdf`; fs.mkdirSync(docDir, { recursive: true });
  process.on('exit', () => { fs.rmSync(path.join(docDir, file), { force: true }); if (!hadDir) { try { fs.rmdirSync(docDir); } catch (e) { /* in use */ } } });
  fs.writeFileSync(path.join(docDir, file), bytes);
  const doc = access => db.insert('documents', { title: 'D', category: 'General', filename: file, originalName: 'd.pdf', mimetype: 'application/pdf', size: bytes.length, uploadedBy: { userId: admin }, access }).id;
  const none = doc({ everyone: 'view', roles: {}, users: { [sec]: 'none' } });
  ok((await call(sec, 'GET', `/documents/${none}/file`)).s === 403 && (await call(secWs, 'GET', `/documents/${none}/file`)).s === 403, 'blocked in one workspace is blocked in all');
  const best = doc({ everyone: 'none', roles: {}, users: { [secWs]: 'download' } });
  ok((await call(sec, 'GET', `/documents/${best}/download`)).s === 200, 'given in one workspace is given in all');

  head('5  The Session workspace');
  const js = read('public/js/app.js');
  ok(/The Session/.test(js) && /session-meetings\.html/.test(js) && /ses\w*\s*:/.test(js.slice(js.indexOf('WS_ICON'), js.indexOf('WS_ICON') + 900)), 'the switcher and menu know it by name');

  head('6  Requests to reopen');
  const S = (status, x = {}) => db.insert('submissions', { year: 2026, quarter: 1, entityType: 'committee', entityId: com.FIN, ownerCode: 'FIN', status, ...x });
  S('unlocked'); S('submitted');
  r = await call(sec, 'POST', '/unlocks', { kind: 'quarter', reason: 'wrong figure', target: { year: 2026, quarter: 1, entityType: 'committee', entityId: com.FIN, ownerCode: 'WF' } });
  ok(r.s === 200, 'a quarter submitted a second time can be asked for');
  ok(/FIN/.test(r.b.label || '') && !/WF/.test(r.b.label || ''), 'and is named from the record, not by the asker');
  const FW = mod('utils/financeWeekly'); const realApply = FW.applyToQuarter; const applied = []; FW.applyToQuarter = (y, q) => applied.push([y, q]);
  const wk = db.insert('finance_weekly', { date: '2026-01-04', year: 2026, quarter: 1, status: 'confirmed' });
  mod('utils/unlockKinds').kind('finance-week').open(wk, { actorName: 'x', reason: 'y' }); FW.applyToQuarter = realApply;
  ok(applied.join() === '2026,1', 'reopening a week takes its figures out of the quarter');

  head('7  Backups hold the files');
  const site = path.join(TMP, 'site'), shared = path.join(TMP, 'shared');
  fs.mkdirSync(path.join(site, 'utils'), { recursive: true }); fs.cpSync(path.join(root, 'utils'), path.join(site, 'utils'), { recursive: true });
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(site, 'node_modules')); fs.symlinkSync(path.join(root, 'middleware'), path.join(site, 'middleware')); fs.mkdirSync(path.join(site, 'data')); fs.mkdirSync(path.join(site, 'public'));
  const folders = ['document-files', 'marriage-files', 'minutes'];
  folders.forEach(f => { fs.mkdirSync(path.join(shared, f), { recursive: true }); fs.writeFileSync(path.join(shared, f, 'a.txt'), f); fs.symlinkSync(path.join(shared, f), path.join(site, f)); });
  const env = { ...process.env, AOTC_DATA_DIR: path.join(site, 'data') };
  execFileSync(process.execPath, ['-e', `const b=require('./utils/backup');Promise.resolve(b.runBackup()).then(()=>new Promise(r=>setTimeout(r,1100))).then(()=>b.runBackup())`], { cwd: site, env });
  const made = fs.readdirSync(path.join(site, 'backups')).filter(d => d.startsWith('backup-')).sort().map(d => path.join(site, 'backups', d));
  ok(made.length === 2 && made.every(b => folders.every(f => !fs.lstatSync(path.join(b, f)).isSymbolicLink() && fs.readFileSync(path.join(b, f, 'a.txt'), 'utf8') === f)), 'ShareHub, marriage and minutes files are real copies, through links');
  const ino = (...p) => fs.statSync(path.join(...p)).ino;
  ok(made.length === 2 && ino(made[0], 'minutes', 'a.txt') === ino(made[1], 'minutes', 'a.txt') && ino(made[0], 'minutes', 'a.txt') !== ino(shared, 'minutes', 'a.txt'), 'an unchanged file is stored once, never tied to the live one');

  head('8  Who may give access');
  const ask = (who, email, role, entity) => call(who, 'POST', '/auth/access-requests', { name: 'Asked For', email, assignments: [{ role, entity }] });
  r = await ask(manager, 'q1@t.test', 'secretary', { type: 'group', id: grp });
  const approve = (who, id) => call(who, 'POST', `/auth/access-requests/${id}/approve`, { password: NEW });
  ok(r.s === 200 && (await approve(manager, r.b.request.id)).s === 403, 'nobody approves their own request');
  ok((await approve(clerk, r.b.request.id)).s === 200, 'the Session Clerk still approves it');
  r = await ask(clerk, 'q0@t.test', 'secretary', { type: 'group', id: grp });
  const c1 = await ask(user('Coord', 'coordinator').id, 'q2@t.test', 'secretary', { type: 'committee', id: com.CFL });
  ok((await approve(manager, c1.b.request.id)).s === 403 && (await approve(clerk, c1.b.request.id)).s === 200, 'a counselling account: the Clerk may, a staff manager may not');
  ok((await call(manager, 'POST', '/auth/users', { name: 'T', email: 't9@t.test', password: NEW, role: 'treasurer' })).s === 403, 'a staff manager cannot make a Treasurer');
  ok((await call(manager, 'PUT', `/auth/users/${manager}`, { entity: { type: 'committee', id: com.CFL } })).s === 403, 'nor move themselves to another committee');
  ok((await call(manager, 'PUT', `/auth/users/${clerk}`, { email: 'mine@t.test' })).s === 403, 'nor redirect the Clerk\'s sign-in email');
  ok((await call(manager, 'PUT', `/auth/users/${sec}`, { position: 'Chair' })).s === 200, 'ordinary changes still work');

  head('9  Moving committee moves the special right');
  const cfl = user('Counsellor', 'secretary', { entity: { type: 'committee', id: com.CFL }, permissions: [...ROLE_DEFAULT_PERMISSIONS.secretary, 'counselling.manage'] }).id;
  await call(admin, 'PUT', `/auth/users/${cfl}`, { entity: { type: 'committee', id: com.ME } });
  const perms = db.findById('users', cfl).permissions;
  ok(!perms.includes('counselling.manage') && perms.includes('visitors.manage'), 'counselling goes, visitors comes');

  head('10  My Account inside a second workspace');
  db.insert('user_notifications', { userId: secWs, title: 'x' });
  r = await call(secWs, 'GET', '/auth/me');
  ok(r.b.email === 'sec@t.test' && r.b.phone === '0244000001', 'shows the details the person signs in with');
  const me = (await call(sec, 'GET', '/auth/me')).b;
  ok(JSON.stringify(me).includes(`"id":${secWs}`) && (me.accounts || me.workspaces || me.linkedAccounts || []).some(w => w.id === secWs && w.unread === 1), 'unread notices are counted for each workspace');
  r = await call(secWs, 'POST', '/auth/change-password', { currentPassword: PW, newPassword: NEW });
  ok(r.s === 200 && bcrypt.compareSync(NEW, db.findById('users', sec).passwordHash), 'the password is checked and changed on the login');

  head('11  One phone number, one person');
  ok((await call(admin, 'POST', '/auth/users', { name: 'P', email: 'p@t.test', password: NEW, role: 'viewer', phone: '+233 24 400 0001' })).s === 409, 'another person\'s number is refused, however written');
  ok((await call(admin, 'PUT', `/auth/users/${secWs}`, { phone: '0244000001' })).s === 200, 'the person\'s own workspaces may share it');
  const twin = user('Twin', 'viewer', { phone: '0244000001' }).id;
  ok((await call(admin, 'PUT', `/auth/users/${twin}`, { phone: '0244000001', position: 'Usher' })).s === 200, 'a number already there does not block other changes');

  head('12  Administrators and two-factor');
  const local = user('Local', 'localadmin').id;
  ok((await call(admin, 'DELETE', `/auth/users/${local}`)).s === 200, 'a Local Admin can be deleted with one administrator');
  user('Off Admin', 'admin', { disabled: true });
  const la2 = user('Local2', 'localadmin').id;
  ok((await call(admin, 'PUT', `/auth/users/${admin}`, { role: 'viewer' })).s === 400 && db.findById('users', admin).role === 'admin', 'an administrator who is switched off does not count as one');
  db.update('users', la2, { twoFactorEnabled: true, twoFactorMethod: 'email' });
  r = await call(la2, 'POST', '/auth/2fa/setup', { method: 'totp', password: PW });
  ok(r.b.currentCodeRequired === true && !r.b.secret && !db.findById('users', la2).twoFactorPending, 'the password alone no longer changes the method');
  ok((await call(la2, 'POST', '/auth/2fa/setup', { method: 'totp', password: PW, currentCode: '000000' })).s === 401, 'a wrong code is refused');
  const code = lastCode;
  r = await call(la2, 'POST', '/auth/2fa/setup', { method: 'totp', password: PW, currentCode: code });
  ok(code && r.s === 200 && !r.b.currentCodeRequired, 'the code from the current method lets it through');

  head('13  Small ones');
  ok((await call(sec, 'POST', '/auth/change-password', { newPassword: 'Another#Pass777' })).s === 401, 'a missing current password is a wrong one, not a crash');
  const viewer = user('Group Viewer', 'viewer', { entity: { type: 'group', id: grp } }).id;
  ok((await call(viewer, 'POST', '/checkin/meetings', { entityId: grp, date: '2026-03-03' })).s === 403 && (await call(viewer, 'DELETE', `/checkin/meetings/${mt.b.id}`)).s === 403, 'a viewer cannot make or delete a meeting');
  db.insert('push_subscriptions', { userId: viewer, endpoint: 'https://x.test/2', subscription: { endpoint: 'https://x.test/2' } });
  await call(viewer, 'POST', '/auth/logout', { pushEndpoint: 'https://x.test/2' });
  ok(!db.findOne('push_subscriptions', x => x.endpoint === 'https://x.test/2'), 'signing out stops notices on that device');

  head('14  View-only PDFs are stamped');
  ok(['package.json', 'package-lock.json'].every(f => read(f).includes('pdf-lib')), 'pdf-lib is installed with the app');
  const plain = doc({ everyone: 'view', roles: {}, users: {} });
  const got = Buffer.from(await (await raw(cookie(viewer), 'GET', `/documents/${plain}/file`)).arrayBuffer());
  ok(got.slice(0, 4).toString() === '%PDF' && !got.equals(bytes), 'the copy a viewer sees is not the clean file');

  head('15–18  Pages');
  const css = read('public/css/style.css'), pd = read('public/js/page-documents.js');
  ok(/openDocViewer\(`\/api\/documents/.test(pd) && /viewOnly/.test(pd) && ['.pdfviewer ', '.doc-row ', '.doc-main ', '.doc-more ', '.doc-detail '].every(c => css.includes('\n' + c)), 'documents open in the shared viewer and the list is styled');
  ok(/openDocViewer\(`?['"]?\/api\/checkin\/cards\.pdf|openDocViewer\([^)]*cards/.test(js), 'print cards opens the PDF in the viewer');
  const mine = ['app', 'page-checkin', 'page-documents', 'page-users', 'page-account', 'page-access', 'page-unlocks', 'page-settings'];
  const bad = mine.filter(f => /onclick="[^"]*'\$\{\s*esc\(/.test(read(`public/js/${f}.js`)));
  ok(!bad.length, 'no name is written into an onclick ' + bad);
  const dark = css.slice(css.indexOf('html[data-theme="dark"] {'), css.indexOf('}', css.indexOf('html[data-theme="dark"] {')));
  ok(['--surface', '--surface-2', '--card', '--line', '--primary-text'].every(v => css.includes(`\n  ${v}:`)) && ['--surface-2', '--line', '--primary-text'].every(v => dark.includes(v + ':')), 'the colours pages use exist, light and dark');

  head('19  Menu');
  const cut = (from, to) => js.slice(js.indexOf(from), js.indexOf(to, js.indexOf(from)) + to.length);
  const box = { location: { pathname: '/' }, window: {} }; vm.createContext(box);
  vm.runInContext(cut('const NAV_ITEMS', '\n];') + '\n' + cut('function isElevated', '\n}') + '\n' + cut('function visibleNavItems', '\n}') + '\nthis.nav = visibleNavItems;', box);
  const sees = (role, x = {}) => box.nav({ role, permissions: ROLE_DEFAULT_PERMISSIONS[role] || [], ...x }).map(i => i.href);
  const both = h => h.some(x => /entry\.html/.test(x)) && h.some(x => /checkin\.html/.test(x)), neither = h => !h.some(x => /^\/(entry|checkin)\.html/.test(x));
  ok(both(sees('secretary', { entity: { type: 'group', id: grp } })) && both(sees('admin')), 'secretaries and administrators keep Quarterly Entry and Check-in');
  ok(neither(sees('viewer')) && neither(sees('treasurer')), 'those the server turns away do not see them');

  head('20  When the server cannot be reached');
  ok(/if \(e\.status === 401\) window\.location\.href = '\/login\.html'/.test(js) && /Could not reach the server/.test(js) && css.includes('\n.unreachable '), 'only "not signed in" goes to the sign-in page');
  ok(/\.main, \.modal \{ overflow-wrap: anywhere; \}/.test(css), 'long words wrap');

  console.log(`\n${n - fail}/${n} passed`);
  server.close(); fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(1); });
