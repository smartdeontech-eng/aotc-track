// 0.4.58: the year rollover (whole, in one transaction, with the right previous-year
// figures), who may send texts, access requests, signing out linked workspaces,
// backups and deleted records, and names with an apostrophe inside buttons.
// Its own records in a temporary folder and its own server; no network.
// To see it fail on older code: APP_ROOT=/path/to/that/code node scripts/test-joined-accounts.js
const path = require('path'), fs = require('fs'), os = require('os'), { spawn } = require('child_process');
const root = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : path.join(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-fixA-'));
process.env.AOTC_DATA_DIR = dir; process.env.JWT_SECRET = 'x'.repeat(48); process.env.TZ = 'Africa/Accra';
const need = m => require(path.join(root, 'node_modules', m));
const jwt = need('jsonwebtoken'), bcrypt = need('bcryptjs');
const { ROLE_DEFAULT_PERMISSIONS: RP } = require(path.join(root, 'middleware/auth'));
let n = 0, fail = 0;
const ok = (c, m, got) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m + (c || got === undefined ? '' : ' (got ' + JSON.stringify(got) + ')')); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const Y = 2026, N = 2027, PW = 'Testing#2026', PW2 = 'Changed#2027x';

const db = require(path.join(root, 'utils/db'));
const fill = (c, list) => db.writeAll(c, list.map((r, i) => ({ id: i + 1, createdAt: '2026-01-05T09:00:00.000Z', ...r })));
fill('committees', [
  { code: 'CLN', name: 'Church Life & Nurture', active: true, signatories: {} }, { code: 'HRV', name: 'Harvest', special: 'fundraising', active: true, signatories: {} },
  { code: 'CFL', name: 'Christian Family Life', special: 'counselling', active: true, signatories: {} }, { code: 'EDU', name: 'Education', active: true, signatories: {} }]);
fill('groups', [{ code: 'WF', name: "Women's Fellowship", type: 'generational', active: true, signatories: {} }, { code: 'MF', name: "Men's Fellowship", type: 'generational', active: true, signatories: {} }]);
fill('years', [{ year: Y, active: true, quarters: {} }]);
const G = (code, ownerType, ownerCode, kpis, x = {}) => ({ year: Y, code, description: code, ownerType, ownerCode, source: 'local', kpis: kpis.map(([description, unit, target]) => ({ description, unit, target, prevActual: 1 })), ...x });
fill('goals', [
  G('CLN-01', 'committee', 'CLN', [['Average Attendance', 'No.', 600]]),
  G('CLN-02', 'committee', 'CLN', [['Average Attendance', 'No.', 300]]),
  G('CLN-02', 'group', 'WF', [['Average Attendance', 'No.', 50]]),
  G('CLN-02', 'group', 'MF', [['Average Attendance', 'No.', 50]]),
  G('SO-1.2', 'committee', 'CLN', [['Bible studies in Sunday worship', 'No.', 12]]),
  G('T-HRV-01', 'committee', 'HRV', [['Amount realised', 'GHS', 500000]], { source: 'tyrp' }),
  G('EDU-01', 'committee', 'EDU', [['Classes held', 'No.', 8], ['Pupils passing', '%', 80], ['Average class size', 'No.', 20], ['Nothing entered', 'No.', 2], ['Trainings', 'No.', 4]]),
]);
const goal = code => (c, o) => c.code === code && (!o || c.ownerCode === o);
fill('activities', [
  { year: Y, goalId: 7, entityType: 'committee', entityId: 4, ownerCode: 'EDU', description: 'Hold classes', targets: { q1: '2', q2: '2', q3: '2', q4: '2' }, annualCost: 100, actualSpend: 90 },
  { year: Y, goalId: 3, entityType: 'group', entityId: 1, ownerCode: 'WF', description: 'Visit members', targets: { q1: '1' }, annualCost: 50, actualSpend: null },
  { year: Y, goalId: null, entityType: 'committee', entityId: 4, ownerCode: 'EDU', description: 'General work', targets: {}, annualCost: null, actualSpend: null }]);
fill('kpi_entries', [1, 2, 3, 4].flatMap(q => [
  { year: Y, quarter: q, goalId: 7, values: [q, 50 + q, 18 + q, '', 9] },
  { year: Y, quarter: q, goalId: 3, values: [37 + q] },          // stored as the page used to: the quarter's average
  { year: Y, quarter: q, goalId: 6, values: [q === 1 ? 5 : ''] }]).concat([{ year: Y, quarter: 1, goalId: 4, values: [30] }, { year: Y, quarter: 2, goalId: 4, values: [32] }]));
// WF: 38, 39, 40, 41 (average 39.5, printed 40). MF: only its last two quarters were
// recorded meeting by meeting (34 and 36); the first two were typed (30 and 32).
const ga = (entityId, q, day, total) => ({ entityType: 'group', entityId, date: `${Y}-${String(q * 3 - 1).padStart(2, '0')}-${day}`, year: Y, quarter: q, members: total });
fill('group_attendance', [ga(1, 1, 11, 38), ga(1, 2, 11, 39), ga(1, 3, 11, 40), ga(1, 4, 11, 41), ga(2, 3, 11, 34), ga(2, 4, 11, 36)]);
const sv = (date, quarter, m, bibleStudy) => ({ date, service: 'joint', year: Y, quarter, bibleStudy, counts: { adult: { male: m, female: 0 } } });
fill('service_attendance', [sv('2026-01-11', 1, 100, true), sv('2026-01-18', 1, 200, false), sv('2026-05-10', 2, 330, true), sv('2026-08-09', 3, 100, true)]);
fill('fundraising_events', [{ year: Y, name: 'Main Harvest', target: 500000, plannedDate: '2026-11-22', order: 1 }, { year: N, name: 'main harvest', target: 90000, plannedDate: '2027-11-21', order: 1 }]);
fill('fundraising_entries', [{ year: Y, eventId: 1, eventName: 'Main Harvest', date: '2026-11-22', service: 'joint', total: 123456.5, status: 'confirmed', categories: { gratitude: 123456.5 } }]);
fill('fundraising_expenses', [{ year: Y, eventId: 1, eventName: 'Main Harvest', description: "Kofi's canopy", amount: 10, date: '2026-11-20' }]);
// A training linked to the last Education KPI, held in the 2nd quarter.
fill('meetings', [{ kind: 'special', title: 'Training', date: '2026-05-02', time: '09:00', year: Y, quarter: 2, status: 'held', attendance: { locked: true, presentMemberIds: [] }, kpiLink: { goalId: 7, index: 4, counts: 'meetings' } }]);
const hash = bcrypt.hashSync(PW, 4);
const U = (name, role, entity, phone, permissions, x = {}) => ({ name, email: name.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.test', phone, role, permissions: permissions || RP[role] || [], entity, passwordHash: hash, twoFactorEnabled: false, mustChangePassword: false, sessionVersion: 0, ...x });
const cg = { type: 'congregation', id: 0 };
const ID = { admin: 1, clerk: 2, wf: 3, mf: 4, edu: 5, manager: 6, coordinator: 7, asst: 8, ws: 9, clerk2: 10, spouse: 11, localadmin: 12, plain: 13 };
fill('users', [
  U('Admin One', 'admin', cg, '0240000001', []),
  U('Clerk Test', 'clerk', { type: 'session', id: 0 }, '0244555666'),
  U('WF Sec', 'secretary', { type: 'group', id: 1 }, '0240000003'),
  U('MF Sec', 'secretary', { type: 'group', id: 2 }, '0240000004'),
  U('Edu Sec', 'secretary', { type: 'committee', id: 4 }, '0240000005'),
  U('Manager Test', 'viewer', cg, '0240000006', ['congregation.view', 'staff.manage']),
  U('Coordinator Test', 'coordinator', cg, '0240000007'),
  U('Kofi Assistantson', 'secretary', { type: 'committee', id: 1 }, '0244777888'),
  U('WF Sec', 'secretary', { type: 'committee', id: 4 }, '', null, { email: 'wf.sec+committee4@example.test', linkedTo: 3 }),
  U('Ama Standin', 'secretary', { type: 'committee', id: 1 }, '', null, { email: 'ama@example.test' }),
  U('Partner Test', 'secretary', { type: 'group', id: 2 }, '0240000011'),
  U('Local Admin', 'localadmin', cg, '0240000012', []),
  U('Plain Test', 'secretary', { type: 'group', id: 2 }, '0240000013'),
]);
fill('session_members', [
  { name: 'Clerk Test', office: 'session_clerk', position: 'Session Clerk', phone: '024 455 5666', email: 'office.clerk@example.test', active: true, rank: 10 },
  { name: 'Kofi Assistantson', office: 'assistant_session_clerk', position: 'Assistant Session Clerk', phone: '+233244777888', email: '', active: true, rank: 20 },
  { name: 'Esi Presbyter', office: '', position: 'Member', phone: '0244111222', email: '', active: true, rank: 30 }]);
fill('members', [{ name: "Aaa D'Almeida", sex: 'female', phone: '1', email: '', entityType: 'group', entityId: 1, position: 'Member', memberNo: 1001, qrToken: 'a' },
  { name: "x','','');window.PWN=1;//", sex: 'female', phone: '1', email: '', entityType: 'group', entityId: 1, position: "Mothers' rep", memberNo: 1002, qrToken: 'b' }]);
fill('counselling_cases', [{ type: 'other', clientName: 'Secret Person', notes: 'SECRETNOTE', status: 'open', sessions: [] }]);
fill('venues', [{ name: "St. Peter's", active: true }]);

const port = 20000 + process.pid % 20000, base = `http://127.0.0.1:${port}`;
const token = (id, sv = 0) => jwt.sign({ id, sv }, process.env.JWT_SECRET, { expiresIn: '1d' });
const call = async (cookie, method, url, body) => {
  const r = await fetch(base + '/api' + url, { method, headers: { 'content-type': 'application/json', cookie: 'token=' + (typeof cookie === 'number' ? token(cookie) : cookie) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let b = t; try { b = JSON.parse(t); } catch (e) {}
  return { status: r.status, body: b, text: t, cookie: ((r.headers.get('set-cookie') || '').match(/token=([^;]+)/) || [])[1] };
};
const rows = c => db.findAll(c);
const user = id => db.findById('users', id);

async function rollover() {
  head('Year rollover');
  // A failure half way (the store refuses the third activity) must leave nothing behind.
  db.sql.exec(`CREATE TRIGGER stopit BEFORE INSERT ON records WHEN NEW.collection = 'activities' AND NEW.doc LIKE '%General work%' BEGIN SELECT RAISE(ABORT, 'stopped by the test'); END`);
  let r = await call(ID.clerk, 'POST', '/setup/rollover', { newYear: N });
  ok(r.status === 500 && /stopped by the test/.test(log()), 'a failure part-way is reported', r.status);
  ok(!rows('goals').some(g => g.year === N) && !rows('activities').some(a => a.year === N) && !rows('years').some(y => y.year === N), '…and leaves nothing of the new year half made');
  db.sql.exec('DROP TRIGGER stopit');
  r = await call(ID.clerk, 'POST', '/setup/rollover', { newYear: N });
  ok(r.status === 200 && r.body.goals === 7 && r.body.activities === 3, 'then it runs: 7 goals, 3 activities', r.body);
  const g = (code, o) => rows('goals').find(x => x.year === N && goal(code)(x, o)) || { kpis: [{}, {}, {}, {}, {}] };
  const prev = (code, o) => (g(code, o).kpis || []).map(k => k.prevActual);
  ok(prev('CLN-01')[0] === 193.3, 'average Sunday attendance is the average of the quarters, as the reports print it, though none was ever stored', prev('CLN-01'));
  ok(prev('CLN-02', 'WF')[0] === 39.5, 'a group’s average is not the four quarters added up (158)', prev('CLN-02', 'WF'));
  ok(prev('CLN-02', 'MF')[0] === 33, 'quarters that were only typed count in the average too', prev('CLN-02', 'MF'));
  ok(prev('CLN-02', 'CLN')[0] === 72.5, 'Church Life and Nurture’s copy: the groups’ averages added together', prev('CLN-02', 'CLN'));
  ok(prev('SO-1.2')[0] === 3, 'Bible studies: the year’s total', prev('SO-1.2'));
  ok(prev('T-HRV-01')[0] === 123456.5, 'the harvest’s amount comes from the recorded harvests, not the typed 5', prev('T-HRV-01'));
  ok(g('T-HRV-01').kpis[0].target === null && g('EDU-01').kpis[0].target === 8, 'a TYRP target is cleared, a local one kept');
  ok(JSON.stringify(prev('EDU-01')) === JSON.stringify([10, 52.5, 20.5, null, 1]), 'typed: counts add up, a % and an average are averaged over the quarters, as the reports print them, blank stays blank; a linked training is counted', prev('EDU-01'));
  const acts = rows('activities').filter(a => a.year === N);
  ok(acts.length === 3 && acts.find(a => a.description === 'Hold classes').goalId === g('EDU-01').id && acts.find(a => a.description === 'Visit members').goalId === g('CLN-02', 'WF').id, 'each activity hangs under the new year’s goal');
  ok(acts.some(a => a.goalId === null) && acts.every(a => a.actualSpend === null), 'a general activity stays general; last year’s spending is not carried');
  ok(rows('fundraising_events').filter(e => e.year === N).length === 1, 'a harvest list already begun for the new year is left alone', rows('fundraising_events').filter(e => e.year === N).map(e => e.name));
  ok(rows('goals').filter(x => x.year === Y).length === 7 && rows('activities').filter(x => x.year === Y).every(a => a.goalId === null || a.goalId <= 7), 'the old year is untouched');
  r = await call(ID.clerk, 'POST', '/setup/rollover', { newYear: N });
  ok(r.status === 400, 'a second run is refused');
  r = await call(ID.edu, 'GET', `/reports/data?year=${N}&quarter=1`);
  const sec = (r.body.goalSections || [])[0];
  ok(sec && sec.code === 'EDU-01' && sec.activities[0].description === 'Hold classes' && sec.activities[0].target === '2' && r.body.generalActivities.length === 1, 'the new year’s quarterly report lists them', r.body.goalSections);
  r = await call(ID.edu, 'GET', `/entry/data?year=${N}&quarter=1`);
  ok(r.body.goals && r.body.goals.length === 1 && r.body.activities.some(a => a.goalId === r.body.goals[0].id), 'and so does Quarterly Entry');
  r = await call(ID.edu, 'GET', `/planning/activities?year=${N}`);
  ok(r.body.length === 2 && r.body.some(a => a.goalId === g('EDU-01').id), 'and the plan');
  const c = db.insert('scratch', { id: undefined, a: 1 });
  ok(c.id === 1 && db.insert('scratch', { id: 7 }).id === 7 && db.insert('scratch', { id: undefined }).id === 8, 'the store ignores an undefined id and keeps a given one');
}

async function phones() {
  head('Who may text and announce');
  const can = async id => { const b = (await call(id, 'GET', '/announcements')).body; return [b.canSend, b.canApprove].join(); };
  const set = (id, body) => call(id, 'PUT', '/auth/me', { ...body, currentPassword: PW });
  ok(await can(ID.wf) === 'false,false', 'a secretary may not');
  let r = await set(ID.wf, { phone: '0244555666' });
  ok(r.status === 409, 'they cannot take the Session Clerk’s number', r.status);
  ok((await set(ID.wf, { phone: '+233 24 455 5666' })).status === 409, '…however it is written');
  ok((await set(ID.wf, { email: 'office.clerk@example.test' })).status === 409, '…nor the Clerk’s listed email');
  ok((await set(ID.wf, { name: 'Clerk Test', phone: '0244555666' })).status === 409 && (await set(ID.wf, { name: 'Clerk Test' })).status === 200
    && (await set(ID.wf, { phone: '0244555666' })).status === 409, '…nor by first calling themselves by the Clerk’s name');
  await set(ID.wf, { name: 'WF Sec' });
  ok(await can(ID.wf) === 'false,false', 'and still may not send');
  r = await call(ID.manager, 'PUT', `/auth/users/${ID.manager}`, { phone: '0244555666' });
  ok([403, 409].includes(r.status), 'nor through the Users page, below the admin tier', r.status);
  r = await call(ID.coordinator, 'POST', '/auth/access-requests', { name: 'Second Self', email: 'second@example.test', phone: '0244555666', assignments: [{ role: 'secretary', entity: { type: 'group', id: 1 } }] });
  ok(r.status === 409, 'nor by asking for another account with it', r.status);
  ok((await set(ID.spouse, { phone: '0240000013' })).status === 409, 'a phone signs in one person only');
  ok((await set(ID.spouse, { phone: '0244111222' })).status === 200, 'nor someone sharing the phone of a listed member without an office');
  ok(await can(ID.asst) === 'true,false', 'the Assistant Clerk, matched by phone alone, may send');
  ok((await set(ID.asst, { phone: '0244 777 888', name: 'Kofi Assistantson' })).status === 200 && await can(ID.asst) === 'true,false', '…and may save My Account with the same number');
  ok((await call(ID.admin, 'PUT', `/auth/users/${ID.asst}`, { phone: '' })).status === 200 && await can(ID.asst) === 'false,false'
    && (await set(ID.asst, { phone: '0244777888' })).status === 200 && await can(ID.asst) === 'true,false', '…and may type their own number in again');
  db.update('users', ID.mf, { phone: '0244777888' });   // as could be done before this version
  ok(await can(ID.mf) === 'false,false', 'where a number already stands on two people’s accounts, neither gets rights from it');
  db.update('users', ID.mf, { phone: '0240000004' });
  db.update('users', ID.clerk2, { phone: '0244777888', disabled: true });
  ok(await can(ID.asst) === 'true,false', 'an account that is switched off does not count');
  db.update('users', ID.clerk2, { phone: '', disabled: false, email: 'office.clerk@example.test' });
  ok(await can(ID.clerk2) === 'true,true', 'a match by email works as before');
}

async function requests() {
  head('Access requests');
  const ask = async (by, body) => (await call(by, 'POST', '/auth/access-requests', body)).body.request.id;
  const A = (role, type, id) => ({ role, entity: { type, id } });
  const add = (target, ...a) => ({ kind: 'add-workspace', targetUserId: target, assignments: a });
  const approve = (by, id, body) => call(by, 'POST', `/auth/access-requests/${id}/approve`, body || {});
  let id = await ask(ID.manager, add(ID.manager, A('clerk', 'committee', 1))), r = await approve(ID.manager, id);
  ok(r.status === 403 && !rows('users').some(u => u.linkedTo === ID.manager), 'nobody approves their own request', r.status);
  id = await ask(ID.coordinator, add(ID.manager, A('secretary', 'committee', 1)));
  ok((await approve(ID.manager, id)).status === 403, '…or one made for them by someone else');
  id = await ask(ID.coordinator, add(ID.plain, A('treasurer', 'group', 1)));
  ok((await approve(ID.manager, id)).status === 403, 'an account manager cannot hand out the Treasurer’s rights this way');
  const cfl = await ask(ID.coordinator, add(ID.plain, A('secretary', 'committee', 3)));
  ok((await approve(ID.manager, cfl)).status === 403 && !rows('users').some(u => u.linkedTo === ID.plain), '…nor counselling, which comes with the committee');
  ok((await approve(ID.clerk, cfl)).status === 200, 'the Session Clerk approves such requests for others as before');
  ok((await approve(ID.clerk, id)).status === 200, '…the Treasurer’s too');
  id = await ask(ID.coordinator, add(ID.edu, A('secretary', 'group', 1)));
  ok((await approve(ID.manager, id)).status === 200, 'an account manager still approves ordinary ones');
  db.update('users', ID.clerk, { permissions: [...user(ID.clerk).permissions, 'users.request'] });
  id = await ask(ID.clerk, { name: 'New Person', email: 'new@example.test', phone: '0240009999', assignments: [A('secretary', 'group', 1)] });
  ok((await approve(ID.clerk, id, { password: PW })).status === 403, 'the Clerk does not approve a request they made');
  ok((await approve(ID.localadmin, id, { password: 'Fresh#Start2026' })).status === 200, 'an administrator does');
}

async function sessions() {
  head('A new password signs out every workspace');
  const inWs = async () => token(ID.ws, user(ID.ws).sessionVersion);
  let other = await inWs();
  ok((await call(other, 'GET', '/auth/me')).status === 200, 'a device is open in the second workspace');
  let r = await call(token(ID.wf, user(ID.wf).sessionVersion), 'POST', '/auth/change-password', { currentPassword: PW, newPassword: PW2 });
  ok(r.status === 200, 'the password is changed');
  ok((await call(other, 'GET', '/auth/me')).status === 401 && (await call(other, 'POST', `/auth/switch/${ID.wf}`)).status === 401, 'that device is signed out and cannot switch back');
  ok((await call(r.cookie, 'POST', `/auth/switch/${ID.ws}`)).status === 200, 'the person who changed it stays in, and can switch');
  other = await inWs(); db.update('users', ID.ws, { passkeys: [{ id: 'k' }] });
  ok((await call(ID.admin, 'POST', `/auth/users/${ID.wf}/reset-password`, { newPassword: 'Another#2028y' })).status === 200, 'an admin resets it');
  ok((await call(other, 'GET', '/auth/me')).status === 401 && !user(ID.ws).passkeys.length, 'signed out again, and the workspace’s passkeys are gone');
  other = await inWs();
  db.update('users', ID.wf, { passwordResetTokenHash: require('crypto').createHash('sha256').update('tok').digest('hex'), passwordResetExpiresAt: new Date(Date.now() + 6e5).toISOString() });
  ok((await call('', 'POST', '/auth/reset-password', { id: ID.wf, token: 'tok', newPassword: 'Thirdone#2029z' })).status === 200 && (await call(other, 'GET', '/auth/me')).status === 401, 'the same with the emailed reset link');
}

async function secrets() {
  head('Backups and deleted records');
  ok((await call(ID.manager, 'GET', '/backups')).status === 403 && (await call(ID.manager, 'POST', '/backups/run')).status === 403
    && (await call(ID.manager, 'GET', '/backups/backup-20260101-000000/download')).status === 403, 'an account manager cannot list, make or download backups');
  ok((await call(ID.admin, 'GET', '/backups')).status === 200 && (await call(ID.localadmin, 'GET', '/backups')).status === 200, 'both kinds of administrator can');
  ok((await call(ID.admin, 'DELETE', '/counselling/cases/1')).status === 200, 'a counselling case is deleted');
  let r = await call(ID.manager, 'GET', '/auth/activity-logs');
  ok(r.status === 200 && /Deleted counselling case/.test(r.text) && !/SECRETNOTE|snapshot/.test(r.text), 'the account manager sees that it happened, not what it held');
  r = await call(ID.localadmin, 'GET', '/auth/activity-logs');
  ok(/SECRETNOTE/.test(r.text), 'an administrator can still read what was deleted');
  ok(rows('activity_logs').some(l => l.snapshot && l.snapshot.notes === 'SECRETNOTE'), 'and it is still kept');
}

async function pages() {
  head('Names inside buttons');
  const { JSDOM } = need('jsdom');
  const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
  const bad = fs.readdirSync(path.join(root, 'public/js')).filter(f => /^(page-|app)/.test(f) && /replace\(\/'\/g/.test(fs.readFileSync(path.join(root, 'public/js', f), 'utf8')));
  ok(!bad.length, 'no page puts a name inside an onclick by patching its quotes', bad);
  ok(/u-name">\$\{esc\(user\.name\)\}/.test(app), 'the person’s own name in the menu is escaped');
  const open = async (file, script, me, api) => {
    const html = fs.readFileSync(path.join(root, 'public', file), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
    const w = new JSDOM(html, { url: 'http://localhost/' + file, runScripts: 'dangerously', pretendToBeVisual: true }).window;
    w.addEventListener('error', e => { e.preventDefault(); w.scriptError = e.message; });
    w.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    w.asked = []; w.confirmDialog = async m => { w.asked.push(m); return false; }; w.promptDialog = async (m, o) => { w.asked.push(o.defaultValue); return null; };
    Object.assign(w, { toast() {}, isElevated: u => u.role === 'admin', hasPermission: () => true, resetMemberPhotoField() {}, showMemberPhotoFor() {}, printMemberCards() {}, getMemberPhoto() {} });
    w.api = async p => { const k = Object.keys(api).find(x => p.startsWith(x)); if (!k) throw new Error('none'); return JSON.parse(JSON.stringify(api[k])); };
    w.requireAuthAndRenderShell = async () => me;
    w.eval(fs.readFileSync(path.join(root, 'public/js', script), 'utf8'));
    await new Promise(r => setTimeout(r, 60));
    return w;
  };
  const press = async (w, sel, text) => { const b = [...w.document.querySelectorAll(sel + ' button')].find(x => x.textContent === text); if (b) b.click(); await new Promise(r => setTimeout(r, 20)); };
  const admin = { id: 1, role: 'admin', permissions: [] };
  const bodies = [{ id: 1, code: 'WF', name: "Women's Fellowship", signatories: {} }], members = rows('members');
  for (const [file, script, k] of [['groups.html', 'page-groups.js', 'groups'], ['committees.html', 'page-committees.js', 'committees']]) {
    const w = await open(file, script, admin, { [`/setup/${k}/archived`]: bodies, [`/setup/${k}`]: bodies, '/setup/roster-requests': [], '/setup/members': members });
    await press(w, '#rows', 'Archive'); await press(w, '#archivedRows', 'Restore');
    ok(w.asked.length === 2 && w.asked.every(m => /Women's Fellowship/.test(m)), `${k}: Archive and Restore ask about “Women's Fellowship”`, w.scriptError || w.asked);
    await w.eval('openRoster(1)');
    const edit = async i => { w.document.querySelectorAll('#rosterRows tr')[i].querySelector('button').click(); return w.document.getElementById('mName').value; };
    ok(await edit(1) === "Aaa D'Almeida", `${k}: Edit opens for D'Almeida`, w.scriptError);
    ok(await edit(0) === members[1].name && w.document.getElementById('mPosition').value === "Mothers' rep" && !w.PWN, `${k}: a name written as code is only a name`);
    w.close();
  }
}

let logText = ''; const log = () => logText;
(async () => {
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: port, NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', d => { logText += d; }); srv.stderr.on('data', d => { logText += d; });
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(base + '/api/version'); break; } catch (e) { await new Promise(r => setTimeout(r, 150)); } }
    for (const part of [rollover, phones, requests, sessions, secrets, pages]) {
      try { await part(); } catch (e) { ok(false, `${part.name}: stopped by ${e.message}`); }
    }
  } finally {
    srv.kill(); try { db.open().connection.close(); } catch (e) {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n${n - fail}/${n} passed`);
  process.exit(fail ? 1 : 0);
})();
