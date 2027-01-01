// Junior Youth is a fellowship: its Average Attendance (CLN-02) comes from the
// Junior Youth part of the Sunday attendance, in Quarterly Entry, the quarterly
// report and the annual report (0.5.6). Invented data, in a folder of its own.
const path = require('path'), fs = require('fs'), os = require('os');
process.env.AOTC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-jy-'));
process.env.JWT_SECRET = 'x'.repeat(48);
const db = require('../utils/db');
let n = 0, fail = 0;
const ok = (c, m, x) => { n++; if (!c) fail++; console.log(`${c ? '  PASS' : '  FAIL'} ${m}${c ? '' : ' ' + JSON.stringify(x)}`); };

const Y = 2026;
db.writeAll('years', [{ id: 1, year: Y, active: true }]);
db.writeAll('committees', [{ id: 1, code: 'CLN', name: 'Church Life and Nurture', active: true, signatories: {} }]);
db.writeAll('groups', [[1, 'CS', "Children's Service"], [2, 'JY', 'Junior Youth Fellowship'], [3, 'YPG', "Young People's Guild"], [4, 'WF', "Women's Fellowship"]]
  .map(([id, code, name]) => ({ id, code, name, type: 'generational', active: true, signatories: {} })));
const P = require('../middleware/auth').ROLE_DEFAULT_PERMISSIONS;
db.writeAll('users', [{ id: 1, name: 'Admin', role: 'admin', permissions: [], entity: null, email: 'a@t.test' },
  { id: 2, name: 'JY Secretary', role: 'secretary', permissions: P.secretary, entity: { type: 'group', id: 2 }, email: 'j@t.test' },
  { id: 3, name: 'YPG Secretary', role: 'secretary', permissions: P.secretary, entity: { type: 'group', id: 3 }, email: 'y@t.test' }]);
const kpis = t => [{ description: 'Average Attendance', unit: 'No.', target: t, prevActual: null }, { description: 'Year on Year Growth Rate', unit: '%', target: null, prevActual: null }];
const goal = (id, code, ownerType, ownerCode, t) => ({ id, year: Y, code, ownerType, ownerCode, description: 'Increased attendance', source: 'tyrp', kpis: kpis(t) });
db.writeAll('goals', [goal(1, 'CLN-01', 'committee', 'CLN', 500), goal(2, 'CLN-02', 'committee', 'CLN', 100), goal(3, 'CLN-02', 'group', 'JY', 30), goal(4, 'CLN-02', 'group', 'YPG', 40), goal(5, 'CLN-02', 'group', 'WF', 60)]);
let id = 0;
const svc = (date, quarter, m, f, online, service = 'joint') => ({ id: ++id, date, service, year: Y, quarter, counts: { cs: { male: 1, female: 1, online: 0, teachersMale: 0, teachersFemale: 0 }, jy: { male: m, female: f, online, leadersMale: 9, leadersFemale: 9 }, adult: { male: 100, female: 100, online: 0 } } });
db.writeAll('special_days', [{ id: 1, name: 'Christmas Day', date: '2026-12-25', yearly: true, inAverage: false }]);
db.writeAll('service_attendance', [
  svc('2026-07-05', 3, 10, 8, 0), svc('2026-07-12', 3, 11, 10, 1),                     // 18, 22: average 20
  svc('2026-10-04', 4, 10, 10, 0, 'first'), svc('2026-10-04', 4, 5, 5, 0, 'second'),   // one Sunday: 30
  svc('2026-10-11', 4, 0, 0, 0),                                                       // not entered
  svc('2026-12-25', 4, 90, 90, 0),                                                     // Christmas Day: not in averages
  svc('2026-11-01', 4, 12, 12, 0)]);                                                   // 24: average 27
db.writeAll('group_attendance', [[2, 300], [3, 30], [4, 50]].map(([entityId, m], i) => ({ id: i + 1, entityType: 'group', entityId, date: '2026-10-08', year: Y, quarter: 4, membersMale: m, membersFemale: 0 })));
db.writeAll('kpi_entries', [{ id: 1, year: Y, quarter: 2, goalId: 3, values: [17, null] }, { id: 2, year: Y, quarter: 3, goalId: 3, values: [0, null] }]);
['activities', 'activity_updates', 'narratives', 'members', 'meetings', 'submissions', 'conference_notes', 'conference_submissions', 'migrations', 'notifications', 'elections'].forEach(c => db.writeAll(c, []));
db.insert('submissions', { year: Y, quarter: 3, entityType: 'group', entityId: 2, status: 'submitted', submittedAt: '2026-10-02T09:00:00Z' });

async function main() {
  const avg = d => d.kpiTable.find(r => r.code === 'CLN-02').quarters;
  const { assemble } = require('../utils/reportData');
  const { assembleConference } = require('../utils/conferenceData');
  const q4 = avg(assemble({ year: Y, quarter: 4, entityType: 'group', entityId: 2 }));
  ok(JSON.stringify(q4) === '[null,17,20,27]', 'quarterly report: Q3 20 and Q4 27 from the Sundays (Q3 submitted with 0 typed), Q2 as typed', q4);
  const yr = avg(assembleConference({ year: Y, entityType: 'group', entityId: 2 }));
  ok(JSON.stringify(yr) === '[null,17,20,27]', 'annual report: the same figures', yr);
  const cln = assemble({ year: Y, quarter: 4, entityType: 'committee', entityId: 1 });
  ok(avg(cln)[3] === 80, "Church Life's total is the groups' 30 + 50, without Junior Youth", avg(cln));
  ok(avg(assemble({ year: Y, quarter: 4, entityType: 'group', entityId: 3 }))[3] === 30, "YPG still comes from its own meetings");
  const { statsFor } = require('../utils/derivedKpi');
  const c = statsFor('committee', 1, Y, 4).groupAttendance;
  ok(c.combined.quarter.average === 80 && !c.perGroup.some(g => g.code === 'JY'), 'and Quarterly Entry shows Church Life the same 80', c);

  const M = require('../utils/migrations/juniorYouthFellowship2027');
  ok(M.run() === 1 && db.findById('groups', 2).type === 'fellowship' && db.findById('groups', 3).type === 'generational', 'Junior Youth becomes a fellowship, the others stay');
  db.update('groups', 2, { type: 'generational' });
  ok(M.run() === null && db.findById('groups', 2).type === 'generational', 'and that runs once only');
  db.update('groups', 2, { type: 'fellowship' });

  // The real routes.
  const auth = require('../middleware/auth');
  let uid = 2;
  const express = require('express'), app = express();
  app.use(express.json());
  const jwt = require('jsonwebtoken');
  app.use(require('cookie-parser')());
  app.use('/api/entry', require('../routes/entry')); app.use('/api/auth', require('../routes/auth'));
  app.use('/api/analytics', require('../routes/analytics')); app.use('/api/setup', require('../routes/setup'));
  const srv = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const call = async (method, url, body) => {
    const u = db.findById('users', uid);
    const token = auth.issueToken ? auth.issueToken(u) : jwt.sign({ id: u.id, role: u.role, name: u.name }, process.env.JWT_SECRET);
    const r = await fetch(`http://127.0.0.1:${srv.address().port}${url}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, Cookie: `${auth.COOKIE_NAME || 'token'}=${token}` }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  let r = await call('GET', `/api/entry/data?year=${Y}&quarter=4`);
  const g = r.body && r.body.stats && r.body.stats.groupAttendance;
  ok(r.status === 200 && g.source === 'sunday' && g.quarter.average === 27 && g.quarter.count === 2, 'Quarterly Entry: 2 Sundays, average 27', r);
  r = await call('PUT', '/api/entry/kpi', { year: Y, quarter: 4, goalId: 3, values: [999, null] });
  ok(r.status === 200 && r.body.values[0] === 27, 'a typed figure cannot replace it: 27 is stored', r);
  r = await call('GET', '/api/auth/me');
  ok(r.status === 200 && r.body.entity.fellowship === true, 'its own menu says fellowship', r);
  r = await call('GET', '/api/analytics/dashboard');
  ok(r.status === 200 && r.body.onSundays === true && r.body.attendanceTrend.map(x => x.total).join() === '18,22,30,24', 'Home shows its Sundays', r);
  uid = 3; r = await call('GET', '/api/auth/me');
  ok(r.status === 200 && !r.body.entity.fellowship, 'YPG is still a group', r);
  uid = 1; r = await call('GET', `/api/setup/goals/2/rollup?year=${Y}&quarter=4`);
  const jy = r.body && r.body.participants && r.body.participants.find(p => p.ownerCode === 'JY');
  ok(r.status === 200 && r.body.kpis[0].total === 80 && jy.values[0] === 27 && jy.apart[0] === true, 'Shared work shows Junior Youth 27, marked as not in the 80', r);
  srv.close();
  console.log(`\n${n - fail} of ${n} passed`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
