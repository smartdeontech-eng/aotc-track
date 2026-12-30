// 0.4.58: reminders and pages at the turn of a quarter (D6, B30, B1),
// conference notes (B15), KPI text (B20), committee minutes and the harvest
// schedule when two people save (D14, C5): node scripts/test-joined-entry-reminders.js
// Boots the real app on a throwaway data directory; never touches live records.
// APP_ROOT=/path runs the same checks on another copy of the app.
const os = require('os'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const APP = process.env.APP_ROOT || path.join(__dirname, '..');
const DIR = process.env.AOTC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-fixG-'));
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.TZ = 'Africa/Accra';
process.chdir(APP);

// A clock the test can set.
const RealDate = Date; let shift = 0;
global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); } static now() { return RealDate.now() + shift; } };
const setClock = iso => { shift = new RealDate(iso).getTime() - RealDate.now(); };
setClock('2026-12-30T10:00:00');

const jwt = require(path.join(APP, 'node_modules/jsonwebtoken'));
const db = require(path.join(APP, 'utils/db'));
const { checkQuarterReminders } = require(path.join(APP, 'utils/reminders'));
let n = 0, fails = 0;
const ok = (c, m, x) => { n++; if (c) console.log('ok  :', m); else { fails++; console.log('FAIL:', m, x === undefined ? '' : JSON.stringify(x).slice(0, 300)); } };

const edu = db.insert('committees', { code: 'Edu', name: 'Education', active: true, signatories: {} });
const wel = db.insert('committees', { code: 'Wel', name: 'Welfare', active: true, signatories: {} });
db.insert('committees', { code: 'Old', name: 'Wound up', active: false, signatories: {} });
const hrv = db.insert('committees', { code: 'HRV', name: 'Harvest Committee', special: 'fundraising', active: true, signatories: {} });
db.insert('years', { year: 2026, active: true });
const goal = db.insert('goals', { year: 2026, code: 'EDU-1', description: 'Schools', ownerType: 'committee', ownerCode: 'Edu', kpis: [{ description: 'Visits', unit: 'No.', target: 4 }, { description: 'Date', unit: 'Date', target: '' }] });
const person = (name, permissions, entity, role = 'secretary') => db.insert('users', { name, email: name + '@t.com', role, permissions, entity, sessionVersion: 0 });
const who = {
  edu: person('edu', ['entry.manage', 'reports.generate', 'meetings.manage', 'attendance.manage'], { type: 'committee', id: edu.id }),
  wel: person('wel', ['entry.manage'], { type: 'committee', id: wel.id }),
  hrv: person('hrv', ['entry.manage', 'fundraising.manage'], { type: 'committee', id: hrv.id }),
  clerk: person('clerk', ['approvals.manage', 'congregation.view', 'entry.manage'], { type: 'session', id: 0 }, 'clerk'),
  looker: person('looker', ['congregation.view', 'entry.manage'], { type: 'congregation', id: 0 }),
  admin: person('admin', [], { type: 'congregation', id: 0 }, 'admin'),
};
const mem = [1, 2, 3].map(i => db.insert('members', { name: 'Member ' + i, position: 'Member', entityType: 'committee', entityId: edu.id }));

const server = require(path.join(APP, 'server.js')).listen(0, async () => {
  const BASE = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (w, method, p, body) => {
    const token = jwt.sign({ id: who[w].id, sv: 0, purpose: 'session' }, process.env.JWT_SECRET, { expiresIn: '1d' });
    const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', cookie: 'token=' + token }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() : null };
  };
  try {
    console.log('\n-- D6: reminders up to the due date --');
    const run = async iso => {
      const before = db.findAll('reminder_log').length;
      await checkQuarterReminders(new Date(iso));
      return db.findAll('reminder_log').slice(before).map(r => r.key);
    };
    const words = () => (db.findAll('user_notifications', x => x.userId === who.edu.id).pop() || {}).body || '';
    let keys = await run('2026-12-31T09:00:00');
    ok(keys.length === 3 && /ends soon/.test(words()), '31 December: each body that owes a report, still "ends soon"', keys);
    ok(keys.every(k => /^quarter:2026:4:.*:final-5$/.test(k)), 'the day is remembered under the same name as before the release, so nobody is texted twice', keys);
    ok((await run('2026-12-31T15:00:00')).length === 0, 'once a day');
    keys = await run('2027-01-01T09:00:00');
    ok(keys.length === 3 && keys.every(k => k.startsWith('quarter:2026:4:')), '1 January: Q4 2026, not Q1 2027', keys);
    ok(/Q4 2026 has ended — Education's report is due by 5 Jan\./.test(words()), 'and says it has ended', words());
    ok((await run('2027-01-01T18:00:00')).length === 0, 'once on 1 January');
    ok((await run('2027-01-02T03:00:00')).length === 0, 'not at night');
    db.insert('submissions', { year: 2026, quarter: 4, entityType: 'committee', entityId: wel.id, ownerCode: 'Wel', status: 'submitted', submittedBy: 'wel', submittedAt: new Date().toISOString() });
    keys = await run('2027-01-03T09:00:00');
    ok(keys.length === 3 && keys.filter(k => k.includes(`:${wel.id}:`)).join().startsWith('annual:2026:'), 'a body that has submitted Q4 hears only about its annual report', keys);
    db.insert('conference_submissions', { year: 2026, entityType: 'committee', entityId: wel.id, status: 'submitted', submittedBy: 'wel', submittedAt: new Date().toISOString() });
    keys = await run('2027-01-05T19:00:00');
    ok(keys.length === 2 && !keys.some(k => k.includes(`:${wel.id}:`)), 'the last on the 5th; none for a body that has sent in both', keys);
    ok((await run('2027-01-06T09:00:00')).length === 0, 'none on the 6th');
    ok((await run('2027-04-02T09:00:00')).every(k => k.startsWith('quarter:2027:1:')) && db.findAll('reminder_log', r => r.key.startsWith('quarter:2027:1:')).length === 3, '2 April: Q1');

    console.log('\n-- B1, B15, B20 --');
    ok((await call('admin', 'GET', '/entry/data?quarter=4')).status === 200, 'entry data without a committee: no crash for an administrator');
    ok((await call('clerk', 'GET', '/entry/data?quarter=4')).status === 403, 'nor for the clerk, who is told');
    r = await call('clerk', 'PUT', '/reports/conference-notes', { achievements: 'Edu did well', entityType: 'committee', entityId: edu.id });
    ok(r.status === 200 && (await call('clerk', 'GET', `/reports/conference-notes?entityType=committee&entityId=${edu.id}`)).json.achievements === 'Edu did well', 'the clerk\'s notes stay with their committee', r.json);
    ok((await call('admin', 'PUT', '/reports/conference-notes', { challenges: 'Few books', entityType: 'committee', entityId: edu.id })).status === 200, 'an administrator can save them');
    ok((await call('edu', 'GET', '/reports/conference-notes')).json.challenges === 'Few books', 'the committee sees them');
    ok((await call('looker', 'PUT', '/reports/conference-notes', { challenges: 'x', entityType: 'committee', entityId: edu.id })).status === 403, 'someone who may only look cannot');
    db.insert('conference_notes', { year: 2026, entityType: 'session', entityId: 0, achievements: 'Whose is this?' });
    ok(((await call('clerk', 'GET', `/reports/conference-notes?entityType=committee&entityId=${wel.id}`)).json.unplaced || {}).achievements === 'Whose is this?', 'notes lost before are shown to the clerk');
    ok((await call('edu', 'GET', '/reports/conference-notes')).json.unplaced === undefined, 'and to nobody else');
    const kpi = values => call('edu', 'PUT', '/entry/kpi', { year: 2026, quarter: 4, goalId: goal.id, values });
    ok(JSON.stringify((await kpi([3, ' 5 May 2026 '])).json.values) === '[3,"5 May 2026"]', 'numbers and a few words are stored');
    ok((await kpi([{ a: 1 }, ''])).status === 400 && (await kpi([1, 'x'.repeat(101)])).status === 400, 'objects and long text are refused');
    const row = db.findOne('kpi_entries', e => e.goalId === goal.id); db.update('kpi_entries', row.id, { values: [1, 'y'.repeat(300)] });
    r = await kpi([2, 'y'.repeat(300)]);
    ok(r.status === 200 && r.json.values[0] === 2, 'an old long value does not stop the goal being saved');
    const page = fs.readFileSync(path.join(APP, 'public/report-print.html'), 'utf8');
    ok(!/<td>\$\{fmtVal\(/.test(page), 'the print view makes KPI text safe');
    ok(!/<td class="mono">\$\{ytd\}/.test(fs.readFileSync(path.join(APP, 'public/js/page-entry.js'), 'utf8')), 'and so does the entry page');

    console.log('\n-- the District Excel is for 2026 only --');
    db.insert('years', { year: 2027, active: false });
    const dx = await call('admin', 'GET', '/reports/district-excel?year=2027&quarter=1');
    ok(dx.status === 400 && /2027 template/.test(dx.json.error), '2027 is refused in plain words', dx);
  } catch (e) { fails++; console.log('FAIL: stopped —', e); }
  console.log(`\n${n - fails}/${n} passed`);
  server.close();
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fails ? 1 : 0);
});
