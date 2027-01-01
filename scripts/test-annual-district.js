// The annual report handed in with the fourth quarter's, and the District report
// made out of what the committees and groups wrote (0.5.4). Real routes, invented
// data, in a folder of its own. The District workbook is filled and read back.
const path = require('path'), fs = require('fs'), os = require('os');
const root = path.join(__dirname, '..');
if (require.main === module) process.env.AOTC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-annual-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
const ExcelJS = require('exceljs');
const db = require('../utils/db');
const auth = require('../middleware/auth');
const P = auth.ROLE_DEFAULT_PERMISSIONS;
const text = c => { const v = c.value; return v && typeof v === 'object' && !(v instanceof Date) ? String(v.result ?? (v.richText ? v.richText.map(x => x.text).join('') : v.text) ?? '') : String(v ?? ''); };

const COMMITTEES = [['ME', 'Mission and Evangelism'], ['AHRM', 'Administration and Human Resource Management'], ['PDBP', 'Physical Development, Building and Property'], ['ESR', 'Ecumenical and Social Relations'],
  ['DSS', 'Development and Social Services'], ['Wel', 'Welfare'], ['Fin', 'Finance'], ['Edu', 'Education'], ['Sch', 'Schools'], ['CLN', 'Church Life and Nurture'], ['CFL', 'Christian Family Life']];
const GROUPS = [['YPG', "Young People's Guild", 'generational'], ['YAF', "Young Adults' Fellowship", 'generational'], ['WF', "Women's Fellowship", 'generational'], ['MF', "Men's Fellowship", 'generational'], ['SB', 'Singing Band', 'intergenerational'], ['CC', 'Church Choir', 'intergenerational']];

async function seed() {
  const u = (id, name, role, permissions, entity) => ({ id, name, role, permissions, entity: entity || null, email: `u${id}@t.test`, phone: '' });
  db.writeAll('users', [u(1, 'Admin', 'admin', [], { type: 'congregation', id: 0 }), u(3, 'Session Clerk', 'clerk', P.clerk), u(4, 'AHRM Secretary', 'secretary', P.secretary, { type: 'committee', id: 2 }),
    u(5, 'WF Secretary', 'secretary', P.secretary, { type: 'group', id: 3 }), u(6, 'ME Secretary', 'secretary', P.secretary, { type: 'committee', id: 1 }), u(9, 'Viewer', 'viewer', ['congregation.view'])]);
  db.writeAll('years', [{ id: 1, year: 2026, active: true }]);
  db.writeAll('committees', COMMITTEES.map(([code, name], i) => ({ id: i + 1, code, name, type: 'standard', signatories: {}, active: true })));
  db.writeAll('groups', GROUPS.map(([code, name, type], i) => ({ id: i + 1, code, name, type, signatories: {}, active: true })));
  // The goals as the District lists them.
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(path.join(root, 'templates', 'tyrp-template.xlsx'));
  const plan = wb.getWorksheet('2026 Annual Plan'), goals = [];
  for (let r = 15; r <= 106; r++) {
    const [code, goal, k, unit] = [1, 2, 3, 4].map(c => text(plan.getRow(r).getCell(c)).trim());
    if (!/^[A-Za-z]+\s*-\s*\d+/.test(code) || !unit) continue;
    const owner = code.replace(/\s/g, '').split('-')[0], own = COMMITTEES.find(([c]) => c.toLowerCase() === owner.toLowerCase());
    let g = goals.find(x => x.code === code.replace(/\s/g, ''));
    if (!g) goals.push(g = { id: goals.length + 1, year: 2026, code: code.replace(/\s/g, ''), description: goal, ownerType: own ? 'committee' : 'congregation', ownerCode: own ? own[0] : 'OG', source: 'tyrp', kpis: [] });
    g.kpis.push({ description: k, unit, target: Number(text(plan.getRow(r).getCell(6))) || null, prevActual: null });
  }
  db.writeAll('goals', goals);
  let id = 0; const kpis = [];
  goals.forEach(g => [1, 2, 3, 4].forEach(q => kpis.push({ id: ++id, year: 2026, quarter: q, goalId: g.id, values: g.kpis.map(k => (k.unit === 'Date' ? null : k.unit === '%' ? 50 : q)) })));
  db.writeAll('kpi_entries', kpis);
  const words = (i, entityType, entityId, a, c, r) => ({ id: i, year: 2026, quarter: 4, entityType, entityId, achievements: a, challenges: c, recommendations: r });
  db.writeAll('narratives', [words(1, 'committee', 1, 'Two outreach programmes were held.\nForty visitors were followed up.', 'None', 'Train more counsellors.'), words(2, 'group', 3, 'The fellowship visited the sick every month.', 'Few members came to the midweek meeting.', '')]);
  const act = (i, goalId, ownerCode, description, targets, annualCost) => ({ id: i, year: 2026, goalId, entityType: 'committee', entityId: 10, ownerCode, description, targets, annualCost });
  const cln = text(wb.getWorksheet('AQT-CLN').getRow(26).getCell(2));
  db.writeAll('activities', [act(1, 1, 'CLN', cln, { q1: 'x' }, ''), act(2, 1, 'CLN', 'Quiz for the Bible clubs', { q3: 'One quiz', q4: 'One quiz' }, 1500)]);
  db.writeAll('activity_updates', [{ id: 1, year: 2026, quarter: 4, activityId: 1, actual: 'Done in October', remarks: 'All groups' }, { id: 2, year: 2026, quarter: 4, activityId: 2, actual: 'Held on 14 November', remarks: '' }]);
  const cats = n => ({ children: n, juniorYouth: n, youth: n, youngAdults: n, adults: n });
  db.writeAll('membership_quarterly', [{ id: 1, year: 2026, quarter: 3, categories: cats(100) }]);
  const day = (i, date, quarter) => ({ id: i, date, service: 'joint', year: 2026, quarter, counts: { cs: { male: 10, female: 10, online: 0 }, jy: { male: 5, female: 5, online: 0 }, adult: { male: 100, female: 200, online: 7 } } });
  db.writeAll('service_attendance', [day(1, '2026-08-02', 3), day(2, '2026-11-01', 4), day(3, '2026-11-08', 4)]);
  db.writeAll('group_attendance', [['2026-11-03', 40], ['2026-11-05', 50]].map(([date, n], i) => ({ id: i + 1, entityType: 'group', entityId: 3, date, year: 2026, quarter: 4, membersMale: 0, membersFemale: n, onlineFemale: 4 })));
  db.writeAll('finance_quarterly', []); db.writeAll('pdbp_quarterly', []);
  ['submissions', 'conference_submissions', 'conference_notes', 'change_requests', 'goal_requests', 'members', 'meetings', 'fundraising_events', 'fundraising_meta', 'special_days', 'service_days'].forEach(c => db.writeAll(c, []));
}
module.exports = { seed };

async function main() {
  let n = 0, fail = 0; const ok = (c, m, x) => { n++; if (!c) fail++; console.log(`${c ? '  PASS' : '  FAIL'} ${m}${c || x === undefined ? '' : ` ${JSON.stringify(x)}`}`); };
  const head = t => console.log('\n── ' + t);
  await seed();
  let CURRENT = null;
  require.cache[require.resolve('../middleware/auth')].exports = { ...auth, requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); } };
  require('../utils/push').sendPushToUsers = async () => ({ sent: 0 }); require('../utils/sms').sendSms = async () => ({ ok: true }); require('../utils/mailer').sendMail = async () => ({});
  // 30 December 2026, whatever day this is run.
  const RealDate = Date, shift = new RealDate(2026, 11, 30, 10).getTime() - RealDate.now();
  global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); } static now() { return RealDate.now() + shift; } };
  const app = require('express')(); app.use(require('express').json());
  ['setup', 'planning', 'entry', 'reports', 'analytics'].forEach(r => app.use('/api/' + r, require('../routes/' + r)));
  const server = app.listen(0), base = `http://127.0.0.1:${server.address().port}/api`;
  const raw = (who, method, url, body) => { CURRENT = db.findById('users', who); return fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); };
  const call = async (...a) => { const r = await raw(...a); return { s: r.status, b: await r.json().catch(() => null) }; };

  head('Handing in the annual report');
  ok((await call(6, 'POST', '/reports/conference/submit', { year: 2026 })).s === 400, 'not while nothing is written');
  ok((await call(6, 'PUT', '/reports/conference-notes', { year: 2026, achievements: 'A good year.' })).s === 200 && (await call(6, 'POST', '/reports/conference/submit', { year: 2026 })).s === 200, 'written, then submitted');
  let r = await call(6, 'PUT', '/reports/conference-notes', { year: 2026, achievements: 'Changed' });
  ok(r.s === 423 && db.findOne('conference_notes', x => x.entityId === 1).achievements === 'A good year.', 'then it is locked', r);
  ok((await call(6, 'POST', '/reports/conference/submit', { year: 2026 })).s === 400, 'and cannot go in twice');
  ok((await call(9, 'POST', '/reports/conference/submit', { year: 2026, entityType: 'committee', entityId: 1 })).s === 403, 'a viewer cannot submit');
  ok((await call(5, 'POST', '/reports/conference/submit', { year: 2026, entityType: 'committee', entityId: 2 })).s === 403, 'nor a secretary for somebody else');

  head('Both reports together');
  db.insert('submissions', { year: 2026, quarter: 4, entityType: 'committee', entityId: 2, ownerCode: 'AHRM', status: 'submitted', submittedBy: 'x', submittedAt: new Date().toISOString() });
  let b = (await call(3, 'GET', '/entry/submission-board?year=2026&quarter=4')).b;
  ok(b.submitted === 1 && b.annualSubmitted === 1 && b.bothSubmitted === 0, 'the board counts each', { s: b.submitted, a: b.annualSubmitted, t: b.bothSubmitted });
  let h = (await call(3, 'GET', '/analytics/dashboard')).b;
  const me = h.board.find(x => x.code === 'ME'), ah = h.board.find(x => x.code === 'AHRM');
  ok(me.annual === true && !me.submitted && ah.submitted && ah.annual === false, 'Home shows who has sent which', [me, ah]);
  ok((await raw(3, 'GET', '/entry/submission-board/poster.svg?year=2026&quarter=4')).status === 200, 'the picture for WhatsApp is drawn');
  b = (await call(3, 'GET', '/entry/submission-board?year=2026&quarter=3')).b;
  ok(b.annualSubmitted === undefined || b.annualSubmitted === null, 'no annual report in the third quarter', b.annualSubmitted);

  head('Meeting reporting deadlines in the Conference report');
  const line = (id, year = 2026) => require('../utils/conferenceData').assembleConference({ year, entityType: 'committee', entityId: id }).deadlineText;
  const keptSubs = db.findAll('submissions'), keptKpis = db.findAll('kpi_entries');
  const sent = (q, at, more) => ({ year: 2026, quarter: q, entityType: 'committee', entityId: 1, status: 'submitted', submittedAt: at, ...more });
  db.writeAll('kpi_entries', []);
  db.writeAll('submissions', [sent(1, '2026-09-20T10:00:00Z'), sent(2, '2026-09-20T10:00:00Z', { status: 'reopened' }), sent(3, '2026-10-20T10:00:00Z')].map((x, i) => ({ id: i + 1, ...x })));
  ok(line(1) === 'Q1: submitted; Q2: submitted; Q3: submitted late; Q4: not submitted.', 'Q1 and Q2 2026 sent in months later are simply submitted; Q3 is still late', line(1));
  db.writeAll('submissions', [{ id: 1, ...sent(3, '2026-10-04T10:00:00Z') }]);
  ok(line(1) === 'Q1: not submitted; Q2: not submitted; Q3: submitted on time; Q4: not submitted.', 'one that is not in the app is not submitted', line(1));
  const mineGoal = db.findOne('goals', g => g.ownerCode === 'ME').id;
  db.writeAll('kpi_entries', [{ id: 1, year: 2026, quarter: 1, goalId: mineGoal, values: [0] }, { id: 2, year: 2026, quarter: 2, goalId: mineGoal, values: [null, ''] }, { id: 3, year: 2026, quarter: 4, goalId: mineGoal, values: [3] }]);
  ok(/Q1: submitted; Q2: not submitted;.*Q4: not submitted/.test(line(1)), 'figures entered count for Q1 and Q2 only, empty boxes do not', line(1));
  db.writeAll('submissions', [{ id: 1, ...sent(1, '2027-09-20T10:00:00Z', { year: 2027 }) }]);
  ok(line(1, 2027).startsWith('Q1: submitted late'), 'later years keep the deadline', line(1, 2027));
  db.writeAll('submissions', keptSubs); db.writeAll('kpi_entries', keptKpis);

  head('Reopening it');
  ok((await call(6, 'POST', '/reports/conference/reopen', { year: 2026, entityType: 'committee', entityId: 1, reason: 'x' })).s === 403, 'not by the committee itself');
  ok((await call(3, 'POST', '/reports/conference/reopen', { year: 2026, entityType: 'committee', entityId: 1 })).s === 400, 'a reason is asked for');
  ok((await call(3, 'POST', '/reports/conference/reopen', { year: 2026, entityType: 'committee', entityId: 1, reason: 'Wrong total' })).s === 200 && (await call(6, 'PUT', '/reports/conference-notes', { year: 2026, achievements: 'Corrected.' })).s === 200, 'then it can be corrected');
  ok((await call(6, 'POST', '/reports/conference/submit', { year: 2026 })).s === 200 && db.findAll('conference_submissions').length === 1, 'and sent in again');

  head('The words of the District report');
  ok((await call(6, 'GET', '/reports/congregation/words?year=2026&quarter=4')).s === 403, 'only for the Clerk and administrators');
  const w = (await call(3, 'GET', '/reports/congregation/words?year=2026&quarter=4')).b;
  ok(w.gathered.achievements.length === 2 && w.gathered.challenges.length === 1 && w.gathered.challenges[0].name === "Women's Fellowship", 'what each wrote is gathered; "None" is left out', w.gathered);
  ok(w.words.achievements === '', 'nothing goes into the report by itself');
  ok((await call(3, 'PUT', '/reports/congregation/words', { year: 2026, quarter: 4, words: { achievements: 'Ours' }, was: w.words })).s === 200, 'the Clerk saves');
  r = await call(1, 'PUT', '/reports/congregation/words', { year: 2026, quarter: 4, words: { achievements: 'Another' }, was: w.words });
  ok(r.s === 409 && db.findOne('narratives', x => x.entityType === 'congregation').achievements === 'Ours', 'somebody with an older page does not write over it', r);
  ok(w.feeds.every(f => f.label && f.detail && f.state), 'and it says what is in and what is not');
  for (const u of ['/reports/congregation/pdf', '/reports/congregation/docx']) { const x = await raw(3, 'GET', `${u}?year=2026&quarter=4`); ok(x.status === 200, `${u} is made`, x.status); }

  head('The District workbook, fourth quarter');
  const m = { male: 40, female: 60 }, split = { children: m, juniorYouth: m, youth: m, youngAdults: m, adults: m };
  r = await call(4, 'PUT', '/entry/membership', { year: 2026, quarter: 4, categories: { children: 100, juniorYouth: 100, youth: 100, youngAdults: 100, adults: 100 }, split });
  ok(r.s === 423, 'men and women cannot be entered after the quarter is in', r.s);
  db.writeAll('submissions', []);
  r = await call(4, 'PUT', '/entry/membership', { year: 2026, quarter: 4, categories: { children: 100, juniorYouth: 100, youth: 100, youngAdults: 100, adults: 100 }, split });
  ok(r.s === 200, 'entered', r);
  db.insert('pdbp_quarterly', { year: 2026, quarter: 4, lands: [{ status: 'Site plan', litigation: 'Yes' }], properties: [{ insured: 'Yes', tib: 'No' }] });
  const file = await require('../utils/districtExcel').fillDistrictExcel({ year: 2026, quarter: 4 });
  if (process.env.KEEP_XLSX) fs.writeFileSync(process.env.KEEP_XLSX, file);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(file);
  const old = new ExcelJS.Workbook(); await old.xlsx.readFile(path.join(root, 'templates', 'tyrp-template.xlsx'));
  const ws = wb.getWorksheet('2026 Quarterly Data Input'), os_ = old.getWorksheet('2026 Quarterly Data Input');
  const v = (row, c) => ws.getRow(row).getCell(c).value;
  let kept = true; for (let q = 14; q <= 106; q++) [4, 5].forEach(c => { const t = text(os_.getRow(q).getCell(c)); if (t && !os_.getRow(q).getCell(c).formula && text(ws.getRow(q).getCell(c)) !== t) kept = false; });
  ok(kept, 'what the District typed for the first two quarters stays');
  ok(v(24, 6) === 3 && v(24, 7) === 4, 'the third quarter is there as well as the fourth', [v(24, 6), v(24, 7)]);
  ok(v(111, 15) === 40 && v(111, 16) === 60 && v(111, 6) === 100, 'members: men and women in their own columns; a single number where that is all there is', [v(111, 15), v(111, 16), v(111, 6)]);
  let nov = 0; for (let q = 121; q <= 178; q++) { const d = v(q, 2); const k = d && new RealDate(d.result || d); if (k && !isNaN(k) && k.toISOString().startsWith('2026-11-01')) nov = q; }
  ok(nov && v(nov, 5) === 300 && v(nov, 11) === 45 && v(nov, 15) === 4, 'a Sunday, and the average of two midweek meetings in its week', nov && [v(nov, 5), v(nov, 11), v(nov, 15)]);
  ok(v(187, 7) === 'Site plan' && v(187, 11) === 'Yes' && v(221, 11) === 'No', 'lands in court, and cover through TIB', [v(187, 7), v(187, 11), v(221, 11)]);
  ok(v(37, 24) === 3 && v(37, 29) === 4 && v(101, 21) === 4 && v(182, 17) === 3, 'days of training and the Bible clubs go where the workbook reads them', [v(37, 24), v(37, 29), v(101, 21), v(182, 17)]);
  let ext = 0; wb.worksheets.forEach(s => s.eachRow(row => row.eachCell(c => { if (/\[\d+\]/.test(c.formula || '')) ext++; })));
  ok(!ext, 'nothing in it points at another workbook', ext);
  const aqt = wb.getWorksheet('AQT-CLN'), qar = wb.getWorksheet('QAR-CLN');
  const at = Array.from({ length: 20 }, (_, i) => i).find(i => text(aqt.getRow(26 + i).getCell(2)) === 'Quiz for the Bible clubs');
  ok(at > 0 && aqt.getRow(26 + at).getCell(7).value === 1500 && qar.getRow(15 + at).getCell(22).value === 'Held on 14 November', 'a new activity takes a free row, with what was done', at);
  ok(qar.getRow(15).getCell(22).value === 'Done in October' && qar.getRow(15).getCell(4).value === 'Nil', 'one already listed keeps its row');

  console.log(`\n${n - fail}/${n} passed`); server.close(); process.exit(fail ? 1 : 0);
}
if (require.main === module) main().catch(e => { console.error('  FAIL', e); process.exit(1); });
