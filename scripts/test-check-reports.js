// Committees & groups, goals, plan, quarterly entry, reports, District Excel and
// the year rollover (Dec 2026 check of the whole app): one check at least for
// each fault that was found. Real routes, real pages in jsdom, throwaway data.
const path = require('path'), fs = require('fs'), os = require('os');
const root = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-check-reports-'));
process.env.AOTC_DATA_DIR = DIR; process.env.JWT_SECRET = 'x'.repeat(48);
const lib = m => require(path.join(root, m));
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);

const authPath = require.resolve(path.join(root, 'middleware/auth')); const auth = require(authPath);
let CURRENT = null;
require.cache[authPath].exports = { ...auth, requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); } };
const db = lib('utils/db'), express = lib('node_modules/express'), { JSDOM } = lib('node_modules/jsdom'), ExcelJS = lib('node_modules/exceljs');
lib('utils/push').sendPushToUsers = async () => ({ sent: 0 });
lib('utils/sms').sendSms = async () => ({ ok: true }); lib('utils/mailer').sendMail = async () => ({});
const RF = lib('public/js/report-figures');
const { assemble } = lib('utils/reportData'), { assembleConference } = lib('utils/conferenceData'), { assembleCongregation } = lib('utils/congregationData');
const { fillDistrictExcel, parseDay } = lib('utils/districtExcel');
const P = auth.ROLE_DEFAULT_PERMISSIONS;

const kpi = (description, unit, target, extra) => ({ description, unit, target, prevActual: null, ...extra });
function seed() {
  const u = (id, name, role, permissions, entity) => ({ id, name, role, permissions, entity: entity || null, email: `u${id}@t.test`, phone: '' });
  db.writeAll('users', [u(1, 'Admin', 'admin', []), u(3, 'Clerk', 'clerk', P.clerk), u(5, 'WF Sec', 'secretary', P.secretary, { type: 'group', id: 2 }),
    u(6, 'ME Sec', 'secretary', P.secretary, { type: 'committee', id: 1 }), u(7, 'CLN Sec', 'secretary', P.secretary, { type: 'committee', id: 2 }),
    u(8, 'Fin Sec', 'secretary', [...P.secretary, 'finance.quarterly'], { type: 'committee', id: 3 }), u(9, 'Viewer', 'viewer', ['congregation.view']),
    u(10, 'ME Sec who sees all', 'secretary', [...P.secretary, 'congregation.view'], { type: 'committee', id: 1 })]);
  db.writeAll('years', [{ id: 1, year: 2025, active: false }, { id: 2, year: 2026, active: true }]);
  db.writeAll('committees', [['ME', 'Mission and Evangelism'], ['CLN', 'Church Life and Nurture'], ['Fin', 'Finance'], ['Edu', 'Education'], ['OGX', "Men's Desk"]].map(([code, name], i) => ({ id: i + 1, code, name, type: 'standard', signatories: {}, active: true })));
  db.writeAll('groups', [['MF', "Men's Fellowship"], ['WF', "Women's Fellowship"]].map(([code, name], i) => ({ id: i + 1, code, name, type: 'generational', signatories: {}, active: true })));
  const g = (id, code, ownerType, ownerCode, kpis, source = 'tyrp', year = 2026) => ({ id, year, code, description: `Goal ${code}`, ownerType, ownerCode, source, kpis });
  db.writeAll('goals', [
    g(1, 'ME-02', 'committee', 'ME', [kpi('Programmes', 'No.', 4), kpi('People reached', 'No.', 100)]), g(2, 'ME-02', 'group', 'WF', [kpi('Programmes', 'No.', 2), kpi('People reached', 'No.', 50)]),
    g(3, 'CLN-01', 'committee', 'CLN', [kpi('Average Attendance', 'No.', 500)]), g(4, 'CLN-02', 'committee', 'CLN', [kpi('Average Attendance', 'No.', 100), kpi('Leaders trained', 'No.', 10)]),
    g(5, 'CLN-02', 'group', 'WF', [kpi('Average Attendance', 'No.', 30)]),
    g(6, 'T-ME-01', 'committee', 'ME', [kpi('Average class size', 'No.', 20), kpi('Plan completed', '%', 80), kpi('Report sent', 'Date', null), kpi('Local extra', 'No.', 3, { origin: 'so' })], 'committee_tor'),
    g(7, 'Edu-03', 'committee', 'Edu', [kpi('Enrolled', 'No.', 5), kpi('Completed', 'No.', 5)]),
    g(8, 'OG-02', 'congregation', 'OG', [kpi('Appraisal done', 'Date', null)]), g(9, 'OG-01', 'congregation', 'OG', [kpi('Members', 'No.', 900), kpi('Growth', '%', 0.1)]),
    g(10, 'ME-09', 'committee', 'ME', [kpi('Old', 'No.', 1)], 'committee_tor', 2025)]);
  const e = (goalId, quarter, values) => ({ year: 2026, quarter, goalId, values });
  db.writeAll('kpi_entries', [e(1, 1, [1, 10]), e(2, 1, [2, 20]), e(6, 1, [10, 60, null, null]), e(6, 2, [30, 80, '05/03/2026', null]), e(7, 1, [7, 3]), e(8, 1, ['05/03/2026']), e(9, 1, [880, 5])].map((x, i) => ({ id: i + 1, ...x })));
  db.writeAll('activities', [{ id: 1, year: 2026, goalId: 1, entityType: 'committee', entityId: 1, ownerCode: 'ME', description: 'Outreach', targets: {}, annualCost: 5 }]);
  const row = (date, quarter, x) => ({ date, service: 'joint', year: 2026, quarter, bibleStudy: true, counts: { cs: { male: 0, female: 0, online: 0 }, jy: { male: 0, female: 0, online: 0 }, adult: { male: x, female: 0, online: 7 } } });
  db.writeAll('service_attendance', [row('2026-01-04', 1, 93), row('2026-01-11', 1, 193)].map((x, i) => ({ id: i + 1, ...x })));
  db.writeAll('group_attendance', [{ id: 1, entityType: 'group', entityId: 2, date: '2026-01-06', year: 2026, quarter: 1, membersMale: 0, membersFemale: 40 }]);
  db.writeAll('members', [
    { id: 1, entityType: 'group', entityId: 2, name: "x');window.HACKED=1;('", sex: 'female', phone: '0244000001', email: 'a@b.c', position: 'Member' },
    { id: 2, entityType: 'committee', entityId: 1, name: 'Kofi', sex: 'male', phone: '0244000002', email: 'k@b.c', position: 'Member' },
    { id: 3, entityType: 'group', entityId: 2, name: 'Ama', sex: 'female', phone: '', email: '', position: 'President' }]);
  const m = id => ({ id, entityType: 'group', entityId: 2, kind: 'executive', date: `2026-01-0${id + 4}`, time: '10:00', year: 2026, quarter: 1, status: 'held', attendance: { locked: true, presentMemberIds: [3], apologyMemberIds: [], absentMemberIds: [] } });
  db.writeAll('meetings', [m(1), m(2)]);
  ['submissions', 'change_requests', 'goal_requests', 'narratives', 'finance_quarterly', 'conference_notes', 'fundraising_events', 'fundraising_meta', 'activity_updates', 'special_days', 'service_days'].forEach(c => db.writeAll(c, []));
}

(async () => {
  seed();
  const app = express(); app.use(express.json());
  ['setup', 'planning', 'entry', 'reports', 'analytics'].forEach(r => app.use('/api/' + r, lib('routes/' + r)));
  app.use('/api/meetings', lib('routes/meetings'));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}/api`;
  const raw = async (who, method, url, body) => { CURRENT = db.findById('users', who); return fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); };
  const call = async (...a) => { const r = await raw(...a); return { s: r.status, b: await r.json().catch(() => null) }; };
  const tick = (ms = 60) => new Promise(r => setTimeout(r, ms));
  async function page(file, who) {
    const html = fs.readFileSync(path.join(root, 'public', file + '.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
    const w = new JSDOM(html, { url: `http://localhost/${file}.html`, runScripts: 'dangerously', pretendToBeVisual: true }).window;
    const me = { ...db.findById('users', who) };
    w.api = async (p, o = {}) => { const r = await call(who, o.method || 'GET', p, o.body && JSON.parse(JSON.stringify(o.body))); if (r.s >= 400) throw Object.assign(new Error((r.b && r.b.error) || 'x'), { status: r.s }); return r.b; };
    w.esc = v => (v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
    w.bodyKind = g => (g && g.type === 'fellowship' ? 'Fellowship' : 'Group');
    w.toasts = []; w.toast = (m, bad) => w.toasts.push((bad ? '!' : '') + m); w.asked = []; w.confirmDialog = async m => { w.asked.push(m); return true; };
    w.isElevated = u => ['admin', 'localadmin'].includes(u.role); w.hasPermission = (u, p) => w.isElevated(u) || (u.permissions || []).includes(p);
    w.numVal = v => { const c = String(v || '').replace(/,/g, '').trim(); return c === '' ? null : Number(c); };
    w.fmtDate = d => String(d); w.resetMemberPhotoField = w.showMemberPhotoFor = () => {}; w.getMemberPhoto = () => undefined;
    if (me.entity) { const r = db.findById(me.entity.type === 'group' ? 'groups' : 'committees', me.entity.id); w.myEntity = { ...me.entity, code: r.code, name: r.name }; }
    w.requireAuthAndRenderShell = async () => me;
    // One script, as an element, so its `let`s are shared with onclick code.
    const s = w.document.createElement('script');
    s.textContent = ['report-figures.js', `page-${file === 'index' ? 'dashboard' : file}.js`].map(f => fs.readFileSync(path.join(root, 'public/js', f), 'utf8')).join('\n;\n');
    w.document.body.appendChild(s); await tick(250);
    w.$ = id => w.document.getElementById(id);
    return w;
  }
  const type = (w, el, v) => { el.value = v; ['input', 'change'].forEach(t => el.dispatchEvent(new w.Event(t, { bubbles: true }))); };
  const submit = (w, id) => w.$(id).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));

  head('1, 3 · rosters: editing keeps phone and email; names cannot run as script');
  let w = await page('groups', 1);
  await w.openRoster(2);
  let btn = [...w.document.querySelectorAll('#rosterRows button')].find(b => /directContact\(1/.test(b.getAttribute('onclick')) && b.textContent === 'Edit');
  btn.click();
  ok(!w.HACKED && w.$('mName').value.startsWith("x')"), 'a name written as script is only a name');
  ok(w.$('mPhone').value === '0244000001' && w.$('mEmail').value === 'a@b.c', 'the form starts with the phone and email on record');
  w.$('mName').value = 'Esi'; submit(w, 'memberForm'); await tick();
  let m = db.findById('members', 1); ok(m.name === 'Esi' && m.phone === '0244000001' && m.email === 'a@b.c', 'correcting a name keeps them (group)');
  [...w.document.querySelectorAll('#rows button')].find(b => b.textContent === 'Archive').click(); await tick();
  ok(/Men's Fellowship/.test(w.asked[0]) && db.findById('groups', 1).active === false, "Archive works for Men's Fellowship");
  [...w.document.querySelectorAll('#archivedRows button')][0].click(); await tick();
  ok(db.findById('groups', 1).active === true, '…and Restore');
  w = await page('committees', 1); await w.openRoster(1);
  [...w.document.querySelectorAll('#rosterRows button')].find(b => b.textContent === 'Edit').click(); submit(w, 'memberForm'); await tick();
  m = db.findById('members', 2); ok(m.phone === '0244000002' && m.email === 'k@b.c', 'saving a committee member unchanged keeps both');
  const bad = ['entry', 'goals', 'planning', 'reports', 'committees', 'groups', 'dashboard'].filter(f => /replace\(\/'\/g|JSON\.stringify\([^)]*name/.test(fs.readFileSync(path.join(root, `public/js/page-${f}.js`), 'utf8')));
  ok(!bad.length, 'no page writes a name into onclick ' + bad);

  head('2 · Quarterly Entry: what was saved, and what is still being typed, stays');
  w = await page('entry', 6); await w.load(2026, 2);
  type(w, w.$('nAchievements'), 'Two crusades'); await w.saveNarrative();
  type(w, w.$('nChallenges'), 'Typing this…');
  type(w, w.document.querySelector('[data-kpi="1:0"]'), '5'); await tick();
  ok(w.$('nAchievements').value === 'Two crusades' && w.$('nChallenges').value === 'Typing this…', 'saving a KPI leaves the narrative as it is on screen');
  ok(w.document.querySelector('[data-ytd="1:0"]').textContent === '6', 'and the year to date moves');
  w.render();
  ok(w.$('nAchievements').value === 'Two crusades' && w.$('nChallenges').value === 'Typing this…', 'even when the page is drawn again');
  await w.saveNarrative();
  ok(db.findOne('narratives', x => x.quarter === 2).achievements === 'Two crusades', 'the next save does not write a blank');
  w = await page('entry', 8); await w.load(2026, 1);
  type(w, w.document.querySelector('[data-fin="tithes"]'), '1,200'); await w.saveFinance(); w.render(); await w.saveFinance();
  ok(db.findOne('finance_quarterly', x => x.quarter === 1).earmarked.tithes === 1200, 'Finance figures survive a redraw and a second save');

  head('8 · CLN-02: the combined figure is shown, never stored or counted twice');
  w = await page('entry', 7); await w.load(2026, 1);
  ok(w.document.querySelector('[data-kpi="4:0"]').value === '40', 'the page shows the groups together (40)');
  type(w, w.document.querySelector('[data-kpi="4:1"]'), '3'); await tick();
  const cln = () => db.findOne('kpi_entries', x => x.goalId === 4 && x.quarter === 1);
  ok(cln().values[0] === null && cln().values[1] === 3, 'saving the KPI beside it stores only that one');
  await call(7, 'PUT', '/entry/kpi', { year: 2026, quarter: 1, goalId: 4, values: [40, 3] });
  ok(cln().values[0] === null, 'an old page that still sends it is ignored');
  db.update('kpi_entries', cln().id, { values: [40, 3] });
  ok(assemble({ year: 2026, quarter: 1, entityType: 'committee', entityId: 2 }).kpiTable.find(r => r.code === 'CLN-02').quarters[0] === 40, 'one stored before now is not added on top (40, not 80)');

  head('7 · the annual and congregational reports print what the quarterly prints');
  const pick = (t, code) => t.find(r => r.code === code);
  const conf = assembleConference({ year: 2026, entityType: 'committee', entityId: 2 });
  ok(pick(conf.kpiTable, 'CLN-01').quarters[0] === 150 && pick(conf.kpiTable, 'CLN-02').quarters[0] === 40, 'annual: attendance averages are there');
  ok(pick(assembleConference({ year: 2026, entityType: 'committee', entityId: 1 }).kpiTable, 'ME-02').quarters[0] === 3, 'annual: a shared goal includes the groups');
  const cong = assembleCongregation({ year: 2026, quarter: 1 }).sections.flatMap(s => s.rows);
  ok(pick(cong, 'CLN-01').value === 150 && pick(cong, 'ME-02').value === 3, 'congregational: both');

  head('5 · District Excel');
  const book = new ExcelJS.Workbook(); await book.xlsx.load(Buffer.from(await fillDistrictExcel({ year: 2026, quarter: 1 })));
  const ws = book.getWorksheet('2026 Quarterly Data Input'), at = (r, c) => ws.getRow(r).getCell(c).value;
  ok(at(26, 4) === 3 && at(27, 4) === 30, 'ME-02: both KPIs, with the groups');
  ok(at(81, 4) === 7 && at(82, 4) === 3, 'Edu-03: each figure on its own row');
  ok(at(15, 4) === 880 && at(16, 4) === 0.05, 'OG-01: the count, and 5% as Excel keeps it');
  ok(at(93, 4) === 150 && at(95, 4) === 40, 'CLN-01 and CLN-02 as worked out');
  ok(at(17, 4) instanceof Date && at(17, 4).toISOString().slice(0, 10) === '2026-03-05', '05/03/2026 is 5 March');
  ok(at(122, 8) === 7 && at(122, 5) === 93, 'adult online attendance is in column H');
  ok(at(58, 4) === 0 && at(64, 4) === 21 && at(26, 5) === 0, 'figures already in the template are left alone');
  ok(['5 March 2026', '5th March', '2026-03-05', '5.3.26', 'March 5, 2026'].every(s => +parseDay(s, 2026) === Date.UTC(2026, 2, 5)) && parseDay('31/02/2026') === null && parseDay('not yet') === null, 'dates as people type them');

  head('6 · unlock, then submit again: one row, read as submitted');
  const sub = { year: 2026, quarter: 1, entityType: 'committee', entityId: 1 };
  await call(6, 'POST', '/entry/submit', sub); await call(1, 'POST', '/entry/unlock', sub);
  const an = async () => (await call(1, 'GET', '/entry/submission-board?year=2026&quarter=1')).b.rows.find(r => r.code === 'ME').status;
  ok(await an() === 'reopened', 'unlocked reads as reopened');
  await call(6, 'POST', '/entry/submit', sub);
  const rows = db.findAll('submissions'); ok(rows.length === 1 && rows[0].status === 'submitted' && !rows[0].unlockedBy, 'the same row is submitted again');
  ok(await an() === 'submitted', 'and reads as submitted');
  db.writeAll('submissions', [{ id: 1, ...sub, status: 'unlocked' }, { id: 2, ...sub, status: 'submitted', submittedBy: 'X' }]);
  ok(await an() === 'submitted' && (await call(6, 'GET', '/entry/data?year=2026&quarter=1')).b.submission.id === 2 && assemble(sub).submission.id === 2, 'quarters that already have two rows read right');
  db.writeAll('submissions', []);

  head('10 · KPIs: figures stay with their own KPI');
  let r = await call(1, 'PUT', '/setup/goals/6', { kpis: [kpi('Plan completed', '%', 80), kpi('Report sent', 'Date', null), kpi('Local extra', 'No.', 3)] });
  ok(r.s === 409 && /Average class size.*Q1 2026, Q2 2026/.test(r.b.error), 'a KPI with figures cannot be removed: ' + r.b.error);
  db.insert('goals', { year: 2026, code: 'T-ME-02', description: 'x', ownerType: 'committee', ownerCode: 'ME', source: 'committee_tor', kpis: [kpi('Empty', 'No.', 1), kpi('Full', 'No.', 2, { origin: 'so' })] });
  const g2 = db.findOne('goals', g => g.code === 'T-ME-02');
  db.insert('kpi_entries', { year: 2026, quarter: 1, goalId: g2.id, values: [null, 9] });
  w = await page('goals', 1); w.openKpis(g2.id);
  w.document.querySelector('#kpiRows button').click(); w.$('kpiSaveBtn').click(); await tick();
  const after = db.findById('goals', g2.id);
  ok(after.kpis.length === 1 && after.kpis[0].description === 'Full' && db.findOne('kpi_entries', e => e.goalId === g2.id).values[0] === 9, 'removing an empty KPI carries the others’ figures along');
  ok(after.kpis[0].origin === 'so' && !('from' in after.kpis[0]), 'a field the form does not show (origin) is kept');
  r = await call(6, 'PUT', '/setup/goals/6', { kpis: [{ ...kpi('Average class size', 'No.', 25), from: 0 }, { ...kpi('Plan completed', '%', 80), from: 1 }, { ...kpi('Report sent', 'Date', null), from: 2 }] });
  await call(3, 'POST', `/setup/goal-requests/${r.b.request.id}/approve`);
  ok(db.findById('goals', 6).kpis.length === 3 && db.findById('goals', 6).kpis[0].target === 25, 'a proposed change still goes live when approved');

  head('9 · one year at a time');
  w = await page('goals', 1);
  ok(!/ME-09/.test(w.$('rows').textContent) && /2026/.test(w.document.querySelector('h1').textContent), 'Goals: the active year, named in the heading');
  type(w, w.$('yearFilter'), '2025'); await tick(); ok(/ME-09/.test(w.$('rows').textContent) && !/ME-02/.test(w.$('rows').textContent), 'and another on choice');
  w = await page('planning', 6);
  ok(!/ME-09/.test(w.$('planBody').textContent) && /2026 plan/.test(w.$('countLabel').textContent), 'Annual Plan too');
  ok((await call(6, 'POST', '/planning/activities', { description: 'x', goalId: 10 })).s === 400, 'an activity cannot go under another year’s goal');
  ok((await call(6, 'PUT', '/planning/activities/1', { goalId: 10 })).s === 400 && (await call(6, 'PUT', '/planning/activities/1', { goalId: 1, description: 'Outreach!' })).s === 200, 'nor be moved there; editing works');

  head('11 · the year is chosen, and right in January');
  const on = (d, y, a) => { const p = RF.reportPeriod(new Date(d), y || [2026, 2027], a || 2027); return `Q${p.quarter} ${p.year}`; };
  ok(on('2027-01-05T12:00') === 'Q4 2026' && on('2027-01-06T12:00') === 'Q1 2027', 'Q4 until its deadline, then Q1');
  ok(on('2027-01-20T12:00', [2026], 2026) === 'Q4 2026' && on('2026-12-29T12:00', [2026, 2027], 2026) === 'Q4 2026', 'never a year nobody has opened');
  ok((await call(6, 'GET', '/entry/data?year=2026&quarter=5')).s === 400 && (await call(6, 'PUT', '/entry/narrative', { year: 2031, quarter: 1, preamble: 'x' })).s === 400 && (await call(6, 'POST', '/entry/submit', { year: 2026, quarter: 0 })).s === 400, 'no quarter 5, no year off the record');
  ok((await call(6, 'PUT', '/entry/kpi', { year: 2025, quarter: 1, goalId: 1, values: [1, 1] })).s === 400, 'no figures for a goal in another year');
  w = await page('entry', 6); type(w, w.$('yearFilter'), '2025'); await tick();
  ok(/Q\d 2025/.test(w.$('entryBody').textContent) && !/2026/.test(w.$('entryBody').textContent), 'Entry opens another year and says which');

  head('12 · conference notes go to the committee chosen');
  const note = (who, id, t) => call(who, 'PUT', '/reports/conference-notes', { year: 2026, entityType: 'committee', entityId: id, achievements: t });
  const notes = id => (db.findOne('conference_notes', x => x.entityId === id) || {}).achievements;
  ok((await note(3, 4, 'by the Clerk')).s === 200 && notes(4) === 'by the Clerk', 'the Clerk can save for any');
  await note(10, 1, 'mine');
  ok((await note(10, 4, 'theirs')).s === 403 && notes(1) === 'mine' && notes(4) === 'by the Clerk', 'someone who only sees others cannot, and keeps their own');

  head('13 · percentages');
  const pct = (v, t) => RF.valueText(v, '%', t);
  ok(pct(1, 80) === '1' && pct(1, 1) === '100' && pct(0.8, 80) === '80' && pct(80, 80) === '80' && pct(12.5) === '12.5' && pct(0) === '0', '0.8 and 80 are 80%; 1 is 1% unless the target is a fraction');
  w = await page('goals', 9); w.openKpis(6);
  ok(/80%/.test(w.$('kpiRows').textContent) && !/8000/.test(w.$('kpiRows').textContent), 'a target typed 80 shows as 80%');

  head('14 · Home and Meetings Held');
  const home = (await call(6, 'GET', '/analytics/dashboard')).b;
  const thisYear = new Date().getFullYear() === 2026;
  if (thisYear) ok(home.kpiProgress.find(k => k.kpi === 'Average class size').ytd === 20, 'an average is averaged (20), not added up (40)');
  else ok(RF.yearFigure(kpi('Average class size', 'No.', 20), [10, 30]) === 20, 'an average is averaged (20), not added up (40)');
  const nowQ = { ...RF.reportPeriod(new Date(), [2025, 2026], 2026), // Home stays on a quarter until its deadline
    entityType: 'committee', entityId: 1, status: 'submitted' };
  const homeBoard = async extra => { db.writeAll('submissions', [{ id: 1, ...nowQ, ...extra }]); const b = (await call(1, 'GET', '/analytics/dashboard')).b.board.find(x => x.code === 'ME').submitted; db.writeAll('submissions', []); return b; };
  ok(await homeBoard({}) === true && await homeBoard({ reopenedUntil: new Date(Date.now() + 1e6).toISOString() }) === false, 'a reopened quarter is not counted as in');
  const pm = assemble({ year: 2026, quarter: 1, entityType: 'group', entityId: 2 }).meetingSummary.perMember;
  ok(pm.find(x => x.name === 'Ama').total === 2 && pm.find(x => x.name === 'Esi').total === 0, 'a member not called to executive meetings is not "0 of 2"');

  head('15 · report buttons only for those the server allows');
  const shown = (p, id) => p.$(id).style.display !== 'none';
  w = await page('reports', 9); ok(!['pdfBtn', 'wordBtn'].some(id => shown(w, id)), 'a viewer sees none');
  w = await page('reports', 6); ok(['pdfBtn', 'wordBtn'].every(id => shown(w, id)), 'a secretary sees them');
  w = await page('annual-reports', 9); ok(!['confPdfBtn', 'confSaveBtn', 'confSubmitBtn'].some(id => shown(w, id)), 'nor on Annual Reports');
  w = await page('annual-reports', 6); ok(['confPdfBtn', 'confSaveBtn', 'confSubmitBtn'].every(id => shown(w, id)), 'where the secretary has them');
  type(w, w.$('yearFilter'), '2025'); await tick(); w.$('cfAchievements').value = 'Year 2025'; w.$('confSaveBtn').click(); await tick();
  ok(db.findOne('conference_notes', x => x.entityId === 1 && x.year === 2025).achievements === 'Year 2025' && notes(1) === 'mine', 'notes are saved to the year chosen');

  head('16 · codes; a refused page says so');
  ok((await call(1, 'POST', '/setup/groups', { code: 'cln', name: 'New' })).s === 409 && (await call(1, 'POST', '/setup/committees', { code: 'W F', name: 'New' })).s === 409 && (await call(1, 'POST', '/setup/groups', { code: 'OG', name: 'New' })).s === 409, 'a group cannot take a committee’s code, nor the other way');
  w = await page('entry', 9); ok(/not attached/.test(w.$('entryBody').textContent), 'Entry');
  w = await page('groups', 6); ok(/No groups to show/.test(w.$('rows').textContent), 'Groups');

  head('4 · year rollover');
  db.update('goals', 1, { updatedAt: '2026-02-02' });
  const tx = db.sql.run; let left = 4; db.sql.run = (...a) => { if (--left < 0) throw new Error('disk full'); return tx(...a); };
  console.error = (e => () => {})(console.error);
  r = await raw(1, 'POST', '/setup/rollover', { newYear: 2027 }); db.sql.run = tx;
  ok(r.status === 500 && !db.findAll('goals', g => g.year === 2027).length, 'a failure half way leaves nothing behind');
  r = await call(1, 'POST', '/setup/rollover', { newYear: 2027 });
  const now = db.findAll('goals', g => g.year === 2027), of = (c, t = 'committee') => now.find(g => g.code === c && g.ownerType === t);
  ok(r.s === 200 && r.b.goals === db.findAll('goals', g => g.year === 2026).length, `it works: ${r.b.goals} goals`);
  ok(new Set(db.findAll('goals').map(g => g.id)).size === db.findAll('goals').length && !of('ME-02').updatedAt, 'each with an id of its own');
  const act = db.findOne('activities', a => a.year === 2027); ok(act.goalId === of('ME-02').id && act.goalId !== 1, 'activities are under the NEW year’s goal');
  const prev = of('T-ME-01').kpis.map(k => k.prevActual);
  ok(prev[0] === 20 && prev[1] === 70 && prev[2] === '05/03/2026', `averages and percentages averaged, the last date: ${prev}`);
  ok(of('CLN-01').kpis[0].prevActual === 150 && of('CLN-02', 'group').kpis[0].prevActual === 40 && of('ME-02').kpis[0].prevActual === 8, 'attendance as worked out; counts added up, the groups included');
  ok(db.findOne('years', y => y.year === 2027).active === false && db.findAll('fundraising_events', e => e.year === 2027).length === 4, 'the year and its fundraising events are there');
  r = await call(1, 'POST', '/setup/rollover', { newYear: 2027 });
  ok(r.s === 400 && db.findAll('goals', g => g.year === 2027).length === now.length, 'a second time is refused and adds nothing');

  server.close();
  console.log(`\n${n - fail}/${n} passed`);
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + (e.stack || e)); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(1); });
