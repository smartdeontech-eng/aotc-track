// The church registers and the Session Clerk's annual report (0.5.8).
//   node scripts/test-clerk-report.js
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-clerk-'));
process.env.AOTC_DATA_DIR = DIR; process.env.JWT_SECRET = 'x'.repeat(48); process.env.NODE_ENV = 'test';
const db = require('../utils/db');
let good = 0, bad = 0;
const ok = (what, fn) => { try { fn(); good++; } catch (e) { bad++; console.log(`  FAIL ${what}\n       ${e.message.split('\n').slice(0, 4).join(' ')}`); } };
const same = (what, a, b) => ok(what, () => assert.deepStrictEqual(a, b));
(async () => {
  await require('./test-annual-district').seed();
  const express = require('express'), jwt = require('jsonwebtoken'), app = express();
  app.use(express.json({ limit: '1mb' })); app.use(require('cookie-parser')());
  app.use('/api/registers', require('../routes/registers')); app.use('/api/clerk-report', require('../routes/clerkReport')); app.use('/api/reports', require('../routes/reports')); app.use('/api/home', require('../routes/home'));
  const srv = http.createServer(app).listen(0); await new Promise(r => srv.on('listening', r));
  const call = async (who, method, url, body) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/api${url}`, { method, headers: { 'Content-Type': 'application/json', Cookie: `token=${jwt.sign({ id: who, sv: 0 }, process.env.JWT_SECRET)}` }, body: body ? JSON.stringify(body) : undefined });
    const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf); } catch (e) { /* a file */ }
    return { s: r.status, d: json, buf };
  };
  const CLERK = 3, SEC = 4, VIEWER = 9, get = async () => (await call(CLERK, 'GET', '/clerk-report?year=2026')).d, part = (d, k) => d.parts.find(p => p.key === k);
  const put = (body, who = CLERK) => call(who, 'PUT', '/clerk-report', { year: 2026, ...body });

  // ---- registers ----
  const add = (b, who = CLERK) => call(who, 'POST', '/registers', b);
  same('a secretary may not read the registers', (await call(SEC, 'GET', '/registers?year=2026')).s, 403);
  same('a secretary may not add', (await add({ kind: 'baptism', date: '2026-04-05', name: 'A' }, SEC)).s, 403);
  same('a viewer may not add', (await add({ kind: 'baptism', date: '2026-04-05', name: 'A' }, VIEWER)).s, 403);
  same('several at once', (await add({ kind: 'baptism', date: '2026-04-05', by: 'Rev. T', people: [{ name: 'Ama One', sex: 'female' }, { name: 'Kofi Two', sex: 'male' }, { name: 'Esi Three', sex: 'female' }] })).d.added, 3);
  const twice = await add({ kind: 'baptism', date: '2026-04-05', name: 'ama  one' });
  same('the same name is asked about', [twice.s, twice.d.twice], [409, true]);
  same('a date that is no day is refused', (await add({ kind: 'baptism', date: '2026-02-30', name: 'B' })).s, 400);
  same('no name is refused, and none of the batch is kept', (await add({ kind: 'baptism', date: '2026-04-05', people: [{ name: 'New One' }, { sex: 'male' }] })).s, 400);
  same('numbers only', (await add({ kind: 'confirmation', year: 2026, countOnly: true, male: 5, female: 7 })).s, 200);
  same('an unknown register is refused', (await add({ kind: 'constructor', date: '2026-04-05', name: 'B' })).s, 400);
  same('a death late in the year can go in the next report', (await add({ kind: 'departed', date: '2025-12-29', year: 2026, name: 'Old Friend', presbyter: true, buriedAt: 'Osu', buriedOn: '2026-01-30' })).s, 200);
  db.insert('marriage_cases', { stage: 'married', solemnised: { date: '2026-08-01', officiant: 'Rev. T', venue: 'Chapel' }, form: { b: { husband: { name: 'K Abc' }, wife: { name: 'A Xyz' } } } });
  const reg = (await call(CLERK, 'GET', '/registers?year=2026')).d;
  same('counts', ['baptism', 'confirmation', 'departed', 'marriage'].map(k => reg.counts[k].total), [3, 12, 1, 1]);
  const esi = reg.entries.find(r => r.name === 'Esi Three');
  same('an entry is changed', (await call(CLERK, 'PUT', `/registers/${esi.id}`, { ...esi, name: 'Esi Mensah' })).d.name, 'Esi Mensah');
  same('a marriage from Intended Marriages is not removed here', (await call(CLERK, 'DELETE', `/registers/${reg.entries.find(r => r.fromCase).id}`)).s, 404);

  // ---- the report ----
  for (const u of [SEC, VIEWER]) same(`user ${u} may not open the report`, [(await call(u, 'GET', '/clerk-report?year=2026')).s, (await call(u, 'GET', '/clerk-report/pdf?year=2026')).s, (await put({}, u)).s], [403, 403, 403]);
  let d = await get();
  same('baptisms', part(d, 'baptism').text, 'Three (3) persons (1 male and 2 females) were baptized during the year under review.');
  same('confirmations', part(d, 'confirmation').text, 'Twelve (12) persons (5 males and 7 females) were confirmed during the year under review.');
  same('marriages', part(d, 'marriages').text, 'One (1) marriage was registered in the Congregation.');
  ok('the Presbyter who died', () => assert(/Old Friend \| 29 December 2025 \| Osu \| 30 January 2026/.test(part(d, 'departedPresbyters').text)));
  same('nothing entered is not claimed as none', [part(d, 'births').text, part(d, 'births').empty], ['', true]);
  ok('who has not sent a report is named', () => assert(/had not been received/.test(part(d, 'notReceived').text)));
  same('2025 is the Clerk’s own figure', [d.stats[2025].members, d.stats[2025].attendance], [1627, 470]);
  // typed words are kept, newer figures are pointed out
  const said = part(d, 'baptism').text;
  d = (await put({ text: { baptism: 'Mine.', theme: 'A theme' }, was: { baptism: null, theme: null }, basis: { baptism: said } })).d;
  same('typed', [part(d, 'baptism').text, part(d, 'baptism').own, part(d, 'baptism').moved], ['Mine.', true, false]);
  await add({ kind: 'baptism', date: '2026-12-20', name: 'Yaw Four', sex: 'male' });
  d = await get();
  same('typed words stay, and the newer figures are shown', [part(d, 'baptism').text, part(d, 'baptism').moved, /^Four/.test(part(d, 'baptism').app)], ['Mine.', true, true]);
  same('a second person’s save is not written over', await (async () => { const r = (await put({ text: { baptism: 'Other.', friday: 'We met.' }, was: { baptism: null, friday: null } })).d; return [r.clash, part(r, 'baptism').text, part(r, 'friday').text]; })(), [['baptism'], 'Mine.', 'We met.']);
  d = (await put({ text: { baptism: null }, was: { baptism: 'Mine.' } })).d;
  ok('back to the app’s words', () => assert(/^Four/.test(part(d, 'baptism').text) && !part(d, 'baptism').own));
  same('an unknown part is ignored', (await put({ text: { nonsense: 'x', __proto__: 'x' }, was: {} })).s, 200);
  same('a bad figure is refused', (await put({ stats: { 2026: { childrenM: 'ten' } } })).s, 400);
  d = (await put({ stats: { 2026: { childrenM: '210', childrenF: '1,220' } } })).d;
  same('a typed figure', d.stats[2026].cats.children, 1430);
  same('nor over a figure', await (async () => { const r = (await put({ stats: { 2026: { childrenM: 9 } }, statsWas: { 2026: { childrenM: null } } })).d; return [r.clash, r.stats[2026].mine.childrenM]; })(), [['stats'], 210]);
  d = (await put({ stats: { 2026: { childrenM: null, childrenF: null } } })).d;
  same('cleared goes back to the app', d.stats[2026].mine, {});
  d = (await put({ out: { pledges: true } })).d;
  same('left out', part(d, 'pledges').leftOut, true);
  same('a due date that is no day', (await put({ due: '2027-02-31' })).s, 400);

  // ---- what the agents found ----
  const YM = require('../utils/clerkReport');
  const mq = (quarter, cats) => db.insert('membership_quarterly', { year: 2024 + 4, quarter, categories: cats });
  mq(3, { children: 300, juniorYouth: 100, youth: 100, youngAdults: 100, adults: 500 }); mq(4, { children: 310 });
  let y = (await YM.draft(2028)).stats[2028];
  same('a half-filled quarter does not hide a full one', [y.members, y.by], [1100, 3]);
  YM.save(2028, { stats: { 2028: { childrenM: 140 } } });
  y = (await YM.draft(2028)).stats[2028];
  same('males alone do not become the total', [y.cats.children, y.values.childrenF], [300, 160]);
  const g = db.insert('goals', { year: 2028, ownerCode: 'ME', ownerType: 'committee', code: 'X-1', description: 'Souls are won', kpis: [{ description: 'Average Attendance', unit: 'No.', target: 600 }] });
  const a1 = db.insert('activities', { year: 2028, entityType: 'committee', entityId: 1, goalId: g.id, description: 'Rally.' }), a2 = db.insert('activities', { year: 2028, entityType: 'committee', entityId: 1, goalId: null, description: 'Street evangelism' });
  [[a1, 1, 'Two rallies | Osu and Labone.'], [a1, 2, 'Not done yet'], [a1, 3, 'Two rallies | Osu and Labone.'], [a2, 2, 'Held in\nJune']].forEach(([a, quarter, actual]) => db.insert('activity_updates', { year: 2028, quarter, activityId: a.id, actual }));
  const me = part(await YM.draft(2028), 'committee:1').text;
  ok('what was done is written once, without a bar, and a plan under no goal is there', () => assert(me.includes('Activity: Two rallies, Osu and Labone\n') && !/Not done/.test(me) && me.includes('Subject: Street evangelism\nActivity: Held in June'), me));
  await add({ kind: 'marriage', date: '2026-08-01', name: 'A. Xyz', spouse: 'K Abc' });
  same('a marriage under Intended Marriages is not counted twice', (await call(CLERK, 'GET', '/registers?year=2026')).d.counts.marriage.total, 1);
  const ama = (await call(CLERK, 'GET', '/registers?year=2026')).d.entries.find(r => r.name === 'Ama One');
  same('an entry somebody else has changed', [(await call(CLERK, 'PUT', `/registers/${ama.id}`, { ...ama, notes: 'x', seen: '' })).s, (await call(CLERK, 'PUT', `/registers/${ama.id}`, { ...ama, notes: 'y', seen: '' })).s], [200, 409]);
  d = (await put({ due: '' })).d; same('the due date can be cleared', d.due, '');

  // ---- documents ----
  const C = require('../utils/clerkReport');
  same('one line with a bar is a sentence', C.blocks('Time: 6pm | Chapel\n- a | b\nActivity: x | y').map(b => b.t), ['p', 'item', 'label']);
  same('a table whose first heading is empty', C.blocks(' | 2025 | 2026\nHarvest | 1 | 2')[0].rows, [['', '2025', '2026'], ['Harvest', '1', '2']]);
  const t = C.blocks('* Head\na | b\n1 | 2\n\nSubject: X\nActivities:\n- one');
  same('the shape of a text', t.map(b => b.t), ['head', 'table', 'gap', 'label', 'label', 'item']);
  same('name and position', C.person('Mr. A, B, Driver'), { name: 'Mr. A, B', position: 'Driver' });
  const JSZip = require(require.resolve('jszip', { paths: [require.resolve('docx')] }));
  await put({ text: { events: 'Ɛdwuma & <b>ɔdɔ</b> \u0001 $& ok' }, was: { events: null } });
  for (const edition of ['district', 'conference']) {
    const pdf = await call(CLERK, 'GET', `/clerk-report/pdf?year=2026&edition=${edition}`), word = await call(CLERK, 'GET', `/clerk-report/docx?year=2026&edition=${edition}`);
    same(`${edition} PDF`, pdf.buf.slice(0, 5).toString(), '%PDF-');
    const zip = await JSZip.loadAsync(word.buf), xml = await zip.file('word/document.xml').async('string');
    ok(`${edition} Word: three charts, no mark left, text escaped`, () => { assert(!xml.includes('@@CHART')); assert.strictEqual((xml.match(/rIdChart/g) || []).length, 3); assert(xml.includes('Ɛdwuma &amp; &lt;b&gt;ɔdɔ&lt;/b&gt;')); assert(zip.file('word/embeddings/chart3.xlsx')); });
    ok(`${edition} Word: what is missing says so`, () => assert(xml.includes('[To be written: Conclusion]')));
  }
  same('a part left out is not in the brochure', C.forDocument(await C.draft(2026), 'conference').parts.some(p => p.key === 'pledges'), false);
  same('not finished: nothing for the conference pack', await C.conferencePdf(2026), null);
  const files = db.findAll('generated_reports', r => r.entityType === 'clerk');
  same('others do not see the draft among generated reports', [(await call(VIEWER, 'GET', '/reports/history')).d.some(r => r.entityType === 'clerk'), (await call(VIEWER, 'GET', `/reports/download/${files[0].id}`)).s, (await call(CLERK, 'GET', `/reports/download/${files[0].id}`)).s], [false, 404, 200]);
  files.forEach(f => fs.rmSync(path.join(__dirname, '..', 'generated', f.filename), { force: true }));

  // ---- sent ----
  await put({ due: require('../utils/dates').toDayKey(new Date(Date.now() + 5 * 86400000)) });
  const home = async who => (await call(who, 'GET', '/home')).d.needs.some(n => /clerk-report/.test(n.href));
  same('on the Clerk’s Home, nobody else’s', [await home(CLERK), await home(SEC), await home(VIEWER)], [true, false, false]);
  await call(CLERK, 'POST', '/clerk-report/sent', { year: 2026, sent: true });
  same('gone once it is sent', await home(CLERK), false);
  srv.close(); fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
