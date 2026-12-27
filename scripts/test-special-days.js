// Special service days (Dec 2026): Christmas Day and the like — created, set
// up, chased, named and kept out of the Sunday average. Throwaway data in $HOME/sbx.
process.env.AOTC_DATA_DIR = process.env.HOME + '/sbx';
const path = require('path'); const fs = require('fs'); const root = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth,
  requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); }, requirePermission: () => (q, _r, nx) => { q.user = CURRENT; nx(); } } };
const db = require(path.join(root, 'utils/db'));
const sent = [];
const push = require(path.join(root, 'utils/push'));
push.sendPushToUsers = async (ids, payload) => { if (ids.length) sent.push({ ids: ids.map(Number), payload }); return { sent: ids.length }; };
require(path.join(root, 'utils/sms')).sendSms = async () => ({ ok: true });
require(path.join(root, 'utils/mailer')).sendMail = async () => ({});
const R = require(path.join(root, 'utils/reminders'));
const S = require(path.join(root, 'utils/serviceDays'));
const M = require(path.join(root, 'utils/migrations/christmasDay2026'));
const D = require(path.join(root, 'utils/derivedKpi'));
const mk = (id, name, role, permissions = []) => ({ id, name, email: `u${id}@t.test`, phone: `02400000${id}`, role, permissions });
const at = (d, h) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, h, 30); };
const XMAS = '2026-12-25', SUN = '2026-12-27';
const pad = v => String(v).padStart(2, '0'); const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

(async () => {
  ['special_days', 'service_days', 'service_attendance', 'migrations', 'reminder_log', 'activity_log'].forEach(c => db.writeAll(c, []));
  db.writeAll('users', [mk(1, 'Admin', 'admin'), mk(8, 'Clerk', 'clerk', ['approvals.manage']), mk(20, 'CS', 'secretary', ['attendance.cs']), mk(21, 'JY', 'secretary', ['attendance.jy']), mk(22, 'Main', 'staff', ['attendance.main']), mk(30, 'Viewer', 'viewer')]);

  head('Christmas Day is there from the start');
  ok(M.run() && S.specialOn(XMAS).name === 'Christmas Day', 'added once');
  ok(M.run() === null && db.findAll('special_days').length === 1, 'never twice');
  ok(S.specialOn('2027-12-25') && S.specialOn('2030-12-25') && !S.specialOn('2025-12-25'), 'every year from 2026, not before');
  ok(S.specialOn('2033-12-25').inAverage === true, 'Christmas on a Sunday (2033) counts as the Sunday it is');
  ok(S.specialsBetween('2026-01-01', '2028-12-31').map(s => s.date).join() === '2026-12-25,2027-12-25,2028-12-25', 'listed each year');

  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json()); app.use('/api/attendance', require(path.join(root, 'routes/attendance'))); app.use('/api/analytics', require(path.join(root, 'routes/analytics')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (who, method, url, body) => { CURRENT = db.findById('users', who); const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { s: r.status, b: await r.json() }; };
  const A = '/attendance/special-days';

  head('Creating a day');
  ok((await call(20, 'POST', A, { name: 'X', date: '2026-04-03' })).s === 403, 'a recorder cannot');
  ok((await call(30, 'GET', A)).s === 403, 'an account with no attendance access does not see them');
  ok((await call(8, 'POST', A, { name: ' ', date: '2026-04-03' })).s === 400, 'needs a name');
  ok((await call(8, 'POST', A, { name: 'X', date: '2026-02-31' })).s === 400, 'needs a real date');
  ok((await call(8, 'POST', A, { name: 'Again', date: '2027-12-25' })).s === 400, 'not twice on one date');
  const gf = await call(8, 'POST', A, { name: 'Good  Friday', date: '2027-03-26' });
  ok(gf.s === 200 && gf.b.name === 'Good Friday', 'the Clerk can');
  const seen = await call(20, 'GET', A);
  ok(seen.b.days.some(d => d.date === '2027-03-26') && seen.b.list.length === 0, 'recorders see the day, not the list to edit');

  head('Reminders');
  const run = async (d, h) => { sent.length = 0; await R.checkServiceAttendanceReminders(at(d, h)); return sent.map(s => s.payload.title); };
  ok(!(await run('2026-12-24', 13)).some(t => /Christmas/.test(t)), 'nothing about Christmas the day before');
  const c = await run(XMAS, 13);
  ok(c.some(t => /^Christmas Day attendance outstanding — Friday,? 25 December/.test(t)) && c.some(t => /^Sunday attendance outstanding — Sunday,? 20 December/.test(t)), 'on the day: Christmas Day, and the Sunday still owed: ' + c);
  ok((await run(XMAS, 13)).length === 0, 'the same slot is not sent twice');
  ok((await run('2026-12-31', 13)).some(t => /Christmas/.test(t)) && !(await run('2027-01-01', 13)).some(t => /Christmas/.test(t)), 'chased for a week, then stops');

  head('Set up, fill in, confirm — as a Sunday');
  sent.length = 0;
  let r = await call(8, 'POST', '/attendance/days', { date: XMAS, shape: 'joint' });
  ok(r.b.name === 'Christmas Day' && r.b.inAverage === false && sent[0].payload.title === 'Christmas Day attendance open', 'set up under its name, recorders told so');
  const fill = async (date, x) => { for (const [who, sec] of [[20, 'cs'], [21, 'jy'], [22, 'adult']]) { await call(who, 'PUT', '/attendance/sections', { date, section: sec, entries: { joint: { male: x, female: 0, online: 0 } } }); await call(who, 'POST', '/attendance/sections/submit', { date, section: sec }); } };
  await fill(XMAS, 300);
  sent.length = 0; r = await call(8, 'POST', '/attendance/days/confirm', { date: XMAS });
  ok(r.b.status === 'confirmed' && sent[0].payload.title === 'Christmas Day attendance confirmed', 'confirmed and locked');
  ok(!(await run('2026-12-26', 9)).some(t => /Christmas/.test(t)), 'confirmed → no more reminders');
  await call(8, 'POST', '/attendance/days', { date: '2026-12-20', shape: 'joint' }); await fill('2026-12-20', 100);
  await call(8, 'POST', '/attendance/days', { date: SUN, shape: 'joint' }); await fill(SUN, 200);

  head('Figures');
  r = (await call(8, 'GET', '/attendance/overview?year=2026&quarter=4')).b.sunday;
  ok(r.quarterSundays === 2 && r.quarterAvg === 450, `average is of the two Sundays: ${r.quarterAvg} over ${r.quarterSundays}`);
  ok(r.weeks.length === 3 && r.weeks[1].name === 'Christmas Day' && r.weeks[1].total === 900, 'Christmas Day still shown, by name');
  ok(D.statsFor('congregation', 0, 2026, 4).serviceAttendance.quarter.average === 450, 'CLN-01 leaves it out too');
  const an = (await call(1, 'GET', '/analytics/dashboard')).b;
  ok(an.attendanceTrend.length === 2 && an.attendanceRecent.length === 3 && an.attendanceRecent[1].name === 'Christmas Day', 'Home: not on the Sunday chart, named in the table');
  ok((await call(20, 'GET', '/attendance/days?date=' + SUN)).b.prev.date === '2026-12-20', 'a Sunday is compared with the Sunday before, not Christmas');

  head('Changing and removing');
  const xid = db.findOne('special_days', d => d.name === 'Christmas Day').id;
  await call(1, 'POST', '/attendance/days/unlock', { date: XMAS });
  await call(8, 'PUT', `${A}/${xid}`, { name: 'Christmas Day', yearly: true, inAverage: true });
  ok((await call(8, 'GET', '/attendance/overview?year=2026&quarter=4')).b.sunday.quarterAvg === 600, 'ticked to count → it counts');
  await call(8, 'PUT', `${A}/${xid}`, { name: 'Christmas Day', yearly: true, inAverage: false });
  await call(8, 'DELETE', `${A}/${xid}`);
  ok(!S.specialOn('2027-12-25') && S.specialOn(XMAS).name === 'Christmas Day' && S.specialOn(XMAS).inAverage === false, 'removed: gone from next year, the day already held keeps its name');
  ok(db.findAll('service_attendance', s => s.date === XMAS).length === 1, 'and its figures');
  ok(M.run() === null, 'a restart does not bring it back');
  await call(8, 'POST', '/attendance/days', { date: '2027-03-26', shape: 'dual' });
  await call(8, 'DELETE', `${A}/${gf.b.id}`);
  ok(!db.findOne('service_days', d => d.date === '2027-03-26'), 'a day set up but empty goes with it');
  await call(8, 'POST', '/attendance/days', { date: '2026-12-31', shape: 'joint' });
  await call(8, 'POST', A, { name: 'Watch Night', date: '2026-12-31', yearly: true });
  ok(db.findOne('service_days', d => d.date === '2026-12-31').name === 'Watch Night', 'a day set up through the calendar takes the name it is given');
  await call(8, 'POST', '/attendance/days/confirm', { date: '2026-12-20', force: true });
  ok((await call(8, 'POST', A, { name: 'Late', date: '2026-12-20' })).s === 400, 'a confirmed day is not renamed');

  head('The page (jsdom)');
  const { JSDOM } = require(path.join(root, 'node_modules/jsdom'));
  const today = new Date(); const back = k => { const d = new Date(today); d.setDate(d.getDate() - k); return key(d); };
  const lastSun = back(today.getDay());
  const spec = back(today.getDay() + 2); // the Friday before the last Sunday
  ['special_days', 'service_days', 'service_attendance'].forEach(x => db.writeAll(x, []));
  db.insert('special_days', { name: 'Test <Day>', date: spec, yearly: false, inAverage: false });
  const boot = async (who, query = '') => {
    const html = fs.readFileSync(path.join(root, 'public/attendance.html'), 'utf8').replace(/<script src[^>]*><\/script>/g, '');
    const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/attendance.html' + query }); const w = dom.window;
    w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
    w.__me = { ...db.findById('users', who), entity: null };
    w.__api = async (url, o = {}) => { if (url.startsWith('/setup')) return []; const x = await call(who, o.method || 'GET', url, o.body); if (x.s >= 400) { const e = new Error(x.b.error); e.data = x.b; throw e; } return x.b; };
    w.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '' });
    w.eval(fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8') + '\n;requireAuthAndRenderShell = async () => window.__me; api = window.__api; toast = m => { window.__toast = m; }; window.pageScrollTop = () => {};\n' + fs.readFileSync(path.join(root, 'public/js/page-attendance.js'), 'utf8'));
    await new Promise(z => setTimeout(z, 400)); return w;
  };
  const w = await boot(8); const $ = id => w.document.getElementById(id); const settle = () => new Promise(z => setTimeout(z, 250));
  const dlg = () => w.document.querySelector('.app-dialog');
  const btn = (el, t) => [...el.querySelectorAll('button')].find(b => b.textContent.includes(t));
  ok(!dlg(), 'nothing is asked while the Overview is open');
  w.eval("showTab('sunday')");
  ok(dlg() && /Which day are you entering/.test(dlg().textContent) && [...dlg().querySelectorAll('.sv-num')].map(x => x.textContent).join() === '1,2', 'two days open → asked which, numbered 1 and 2');
  ok(dlg().querySelector('[data-day]').dataset.day === spec, 'the earlier day is 1');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
  ok(!dlg() && !w.document.querySelector('.sv-sec') && $('shapeField').style.display === 'none' && /Choose the day first/.test($('daySetupHint').textContent), 'closed without choosing → nothing can be set up or typed');
  w.document.querySelector(`#daysWaiting [data-day="${spec}"]`).click(); await settle();
  ok($('sDate').value === spec && /Test <Day>/.test($('sDateLabel').textContent) && w.document.querySelector('.sv-day.on').dataset.day === spec, 'choosing the special day opens it, marked as the one you are on');
  $('sPrev').click(); await settle();
  ok(new Date(`${$('sDate').value}T12:00`).getDay() === 0, 'back again → a Sunday, not a week before the special day');
  $('sNext').click(); await settle(); ok($('sDate').value === spec, 'forward → the special day');
  w.document.querySelector('#shapeField [data-shape="joint"]').click(); await settle();
  ok((db.findOne('service_days', d => d.date === spec) || {}).name === 'Test <Day>' && w.document.querySelectorAll('.sv-sec').length === 3, 'Joint service sets it up, the three sections open');
  ok(btn($('sectionsWrap'), 'Save for Test <Day>') && w.document.querySelector('.sv-fortag').textContent === 'Test <Day>', 'every section and Save button names the day');
  const box = f => w.document.querySelector(`[data-c="${f}"]`);
  const type = (f, v) => { box(f).value = v; box(f).dispatchEvent(new w.Event('input', { bubbles: true })); };
  const figures = d => (db.findOne('service_attendance', x => x.date === d) || { counts: { cs: {} } }).counts.cs.male;
  type('cs.joint.male', '12'); w.eval("saveSection('cs')"); await settle();
  ok(dlg() && /Test <Day>/.test(dlg().textContent) && /12 in total/.test(dlg().textContent) && figures(spec) === undefined, 'the first save asks, naming the day and the figure: ' + dlg().querySelector('p').textContent.replace(/\n+/g, ' / '));
  btn(dlg(), 'No, go back').click(); await settle();
  ok(figures(spec) === undefined && box('cs.joint.male').value === '12', 'No → not saved, the figure still in its box');
  w.eval("saveSection('cs')"); await settle(); btn(dlg(), 'Yes').click(); await settle();
  ok(figures(spec) === 12 && figures(lastSun) === undefined, 'Yes → saved to that day only');
  type('cs.joint.male', '13'); w.eval("saveSection('cs')"); await settle();
  ok(!dlg() && figures(spec) === 13, 'saving again on the same day does not ask again');
  // The date moves on while the old day's boxes are still on screen.
  $('sDate').value = lastSun; w.eval("saveSection('cs')"); await settle();
  ok(figures(lastSun) === undefined, 'a save goes to the day on screen, not to a date just picked');
  $('sDate').value = spec;
  $('addDayBtn').click();
  $('sdName').value = 'Harvest eve'; $('sdDate').value = back(today.getDay() + 1);
  w.document.querySelector('.modal-overlay form').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true })); await settle();
  ok($('sDate').value === back(today.getDay() + 1) && !w.document.querySelector('.app-dialog') && /Harvest eve/.test($('sDateLabel').textContent), 'a day added from the page opens at once');
  const w2 = await boot(20);
  ok(w2.document.getElementById('addDayBtn').style.display === 'none' && w2.document.querySelectorAll('.app-dialog [data-day]').length === 3, 'a recorder has no Add button, and is asked which of the three open days');
  await call(8, 'DELETE', `${A}/${db.findOne('special_days', d => d.name === 'Harvest eve').id}`);
  const all = { cs: { status: 'submitted' }, jy: { status: 'pending' }, adult: { status: 'pending' } };
  db.findAll('service_days').forEach(d => db.update('service_days', d.id, { sections: all }));
  const open = (await call(20, 'GET', A)).b.open.map(d => d.date);
  ok(open.join() === lastSun, 'a day whose section is in is no longer open for its recorder: ' + open);
  db.findAll('service_days').forEach(d => db.update('service_days', d.id, { status: 'confirmed' }));
  const w3 = await boot(8); w3.eval("showTab('sunday')");
  ok(!w3.document.querySelector('.app-dialog') && w3.document.getElementById('daysWaiting').hidden && w3.document.getElementById('shapeField').style.display === '', 'one day open → no question, no numbers');
  const w4 = await boot(8, '?date=' + spec);
  ok(w4.document.getElementById('sDate').value === spec && w4.document.getElementById('sundayPane').style.display === '', 'a notification about a day opens that day');
  server.close();
  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
