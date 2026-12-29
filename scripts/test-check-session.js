// The Session's records (Dec 2026 whole-app check): nobody's typing is lost or
// wiped, adopted minutes stay as signed, and what the Session said stays with
// those who may read it. Throwaway data in a folder of its own.
const os = require('os'), path = require('path'), fs = require('fs'), root = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-session-'));
process.env.AOTC_DATA_DIR = TMP;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth,
  requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); }, requirePermission: () => (q, _r, nx) => { q.user = CURRENT; nx(); } } };
const db = require(path.join(root, 'utils/db'));
const told = [];
require(path.join(root, 'utils/sms')).sendSms = async (...a) => { told.push(a); return { ok: true }; };
require(path.join(root, 'utils/mailer')).sendMail = async (...a) => { told.push(a); return {}; };
const SM = require(path.join(root, 'utils/sessionMinutes'));
const OT = require(path.join(root, 'utils/officeTerms'));
const routes = require(path.join(root, 'routes/minutes'));
const mk = (id, name, role, permissions = []) => ({ id, name, email: `u${id}@t.test`, phone: `02400000${id}`, role, permissions });
const CLERK = 3, ADMIN = 1, OFFICE = 5;

(async () => {
  ['minutes_docs', 'meetings', 'correspondence', 'activity_log', 'office_terms', 'session_matters'].forEach(c => db.writeAll(c, []));
  db.writeAll('users', [mk(ADMIN, 'Ama Admin', 'admin'), mk(CLERK, 'Esi Clerk', 'clerk', ['approvals.manage', 'correspondence.intake']), mk(OFFICE, 'Church Office', 'staff', ['correspondence.intake'])]);
  db.writeAll('session_members', ['Kofi One', 'Abena Two', 'Yaw Three'].map((name, i) => ({ id: i + 1, name, position: i ? 'Member' : 'Session Clerk', office: i ? '' : 'session_clerk', active: true, rank: i + 1 })));
  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json({ limit: '1mb' })); app.use('/api/minutes', routes);
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}/api/minutes`;
  const call = async (who, method, url, body, agent) => {
    CURRENT = db.findById('users', who);
    const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', 'user-agent': agent || 'laptop' }, body: body && JSON.stringify(body) });
    const t = await r.text(); let b = t; try { b = JSON.parse(t); } catch (e) {} return { s: r.status, b };
  };
  const make = async (date, extra) => { const r = await call(CLERK, 'POST', '', { date, ...(extra || {}) }); return r.b.id; };
  const get = async (id, who = CLERK) => (await call(who, 'GET', '/' + id)).b;
  const stored = id => db.findById('minutes_docs', id);
  const sec = (id, k = 'main') => stored(id).sections.find(x => x.key === k);
  const main = (children, more) => ({ key: 'main', children, ...(more || {}) });

  head('1. Two people in the same section');
  const a = await make('2026-03-05');
  const p1 = await get(a), p2 = await get(a, ADMIN);
  let r = await call(CLERK, 'PUT', `/${a}/section`, main([{ subject: 'Roof', body: 'Clerk text' }], { revs: p1.revs && { 'sec:main': p1.revs['sec:main'] }, page: 'A' }));
  const rev1 = r.b.rev;
  ok(r.s === 200 && rev1, 'the first save goes in and gives the next revision');
  r = await call(ADMIN, 'PUT', `/${a}/section`, main([{ subject: 'Gate', body: 'Admin text' }], { revs: { 'sec:main': (p2.revs || {})['sec:main'] }, page: 'B' }));
  ok(r.s === 409 && /Changed by Esi Clerk/.test(r.b.error) && r.b.current.children[0].body === 'Clerk text', 'the second is refused, says who, and gives the current text');
  ok(sec(a).children[0].subject === 'Roof', 'nothing of the first is wiped');
  r = await call(CLERK, 'PUT', `/${a}/section`, main([{ subject: 'Roof', body: 'Clerk text, more' }], { revs: { 'sec:main': rev1 }, page: 'A' }));
  ok(r.s === 200, 'the first page goes on saving');
  r = await call(CLERK, 'PUT', `/${a}/section`, main([{ subject: 'Roof', body: 'Clerk text, more still' }], { revs: { 'sec:main': rev1 }, page: 'A' }));
  ok(r.s === 200, 'a page whose last answer was lost is not refused as somebody else');
  r = await call(ADMIN, 'PUT', `/${a}/section`, main([{ subject: 'Old', body: 'old tab' }]));
  ok(r.s === 409 && sec(a).children[0].subject === 'Roof', 'a tab from before this, sending no revision, cannot overwrite either');
  for (const [part, url, one, two] of [
    ['agenda', `/${a}`, { agenda: [{ item: 'Devotion' }] }, { agenda: [{ item: 'Closing' }] }],
    ['roll', `/${a}/roll`, { roll: { presentIds: [1, 2] } }, { roll: { presentIds: [3] } }],
    ['reviews', `/${a}/reviews`, { reviews: [{ date: '1st February 2026', movedBy: 'X' }] }, { reviews: [{ date: '2nd February 2026' }] }],
    ['visitors', `/${a}/proceedings`, { proceedings: { visitors: [{ purpose: 'presentation', people: [{ name: 'A' }] }] } }, { proceedings: { visitors: [{ purpose: 'presentation', people: [{ name: 'B' }] }] } }],
  ]) {
    const was = ((await get(a)).revs || {})[part];
    const x = await call(CLERK, 'PUT', url, { ...one, revs: { [part]: was }, page: 'A' }), y = await call(ADMIN, 'PUT', url, { ...two, revs: { [part]: was }, page: 'B' });
    ok(x.s === 200 && y.s === 409, `the ${part} the same`);
  }

  head('2. Typing is not lost on leaving');
  const js = f => fs.readFileSync(path.join(root, 'public/js', f), 'utf8');
  const pm = js('page-minutes.js');
  ok(/oninput="childType\([^"]*'body'/.test(pm) && /oninput="secType\([^"]*'body'/.test(pm), 'the minutes save while being typed, not only when the box is left');
  ok(/async function backToList\(\) \{\s*if \(doc\) \{\s*if \(!await SessionSave\.safeToLeave/.test(pm) && fs.existsSync(path.join(root, 'public/js/session-save.js')), 'going back to the list waits for what is typed');
  const typed = (pm.match(/function (secType|childType|corrType|queuePrayers|motionSet)\([^\n]*/g) || []).join('\n');
  ok(typed.split('\n').length === 5 && !/renderSections/.test(typed) && /sectionsRendering/.test(pm), 'typing never redraws the box being typed in');

  head('5. Recording an adoption');
  const b = await make('2026-03-12'), c = await make('2026-03-19');
  await call(CLERK, 'PUT', `/${a}/section`, main([{ subject: 'Roof', body: 'Kofi Mensa to see to it' }, { subject: 'Drains', action: 'Clerk to call the plumber' }], { revs: (await get(a)).revs, page: 'A' }));
  await call(CLERK, 'PUT', `/${c}/reviews`, { reviews: [
    { date: '5th March 2026', iso: '2026-03-05', movedBy: 'Kofi One', secondedBy: 'Abena Two', corrections: [{ was: 'Kofi Mensa', now: 'Kofi Mensa Bonsu' }] },
    { date: '12th March 2026', iso: '2026-03-12' }], revs: (await get(c)).revs });

  head('9. A correction is made once');
  r = await call(CLERK, 'POST', `/${c}/corrections/0/0/apply`);
  ok(r.s === 200 && sec(a).children[0].body === 'Kofi Mensa Bonsu to see to it', 'made in the earlier minutes');
  await call(CLERK, 'POST', `/${c}/corrections/0/0/apply`);
  ok(sec(a).children[0].body === 'Kofi Mensa Bonsu to see to it', 'pressed again: not “Bonsu Bonsu”');
  ok(!!((stored(c).reviews[0].corrections[0] || {}).applied), 'marked as made');

  const plan = await call(CLERK, 'GET', `/${c}/adoption`);
  ok(plan.s === 200 && (plan.b.adopt || []).map(x => x.date).join() === '2026-03-05' && plan.b.missing.length === 1, 'the page can name the date before it asks, and what is missing');
  r = await call(CLERK, 'POST', `/${c}/adopt-previous`, {});
  ok(r.s === 200 && stored(a).locked === true && stored(a).adopted.movedBy === 'Kofi One', 'the set with a mover and a seconder is adopted, from the Review blocks');
  ok(!stored(b).locked, 'the other is not');

  head('3. Adopted minutes stay as signed');
  const L = db.insert('correspondence', { minutesId: a, heading: 'Letter', summary: 's', deliberation: 'said', action: 'Noted', fromInbox: true, status: 'tabled', files: [{ filename: 'none.pdf' }] });
  const frozen = JSON.stringify([stored(a), L]);
  const tries = [['DELETE', `/${a}`], ['PUT', `/${a}`, { title: 'x' }], ['PUT', `/${a}/section`, main([])], ['PUT', `/${a}/roll`, { roll: {} }], ['PUT', `/${a}/reviews`, { reviews: [] }],
    ['PUT', `/${a}/proceedings`, { proceedings: { hymn: 'x' } }], ['PUT', `/${a}/finance`, { values: {} }], ['POST', `/${a}/correspondence`, { heading: 'x' }], ['POST', `/${a}/pull-attendance`, { meetingId: 1 }],
    ['POST', `/${a}/agenda-sync`, {}], ['POST', `/${a}/carry-forward`, { items: [{ subject: 'x' }] }], ['POST', `/${a}/to-matters`, { key: 'main', ci: 0, on: true }],
    ['PUT', `/correspondence/${L.id}`, { deliberation: 'changed' }], ['DELETE', `/correspondence/${L.id}`], ['DELETE', `/correspondence/${L.id}/pages/0`]];
  const got = []; for (const [m, u, x] of tries) got.push((await call(ADMIN, m, u, x)).s);
  ok(got.every(x => x === 423), 'every way of changing them is refused (423): ' + got.join(' '));
  ok(JSON.stringify([stored(a), db.findById('correspondence', L.id)]) === frozen, 'and nothing in them moved');

  head('4. The church office sees letters, not what was said');
  const see = async who => (await call(who, 'GET', '/correspondence/inbox')).b.letters.find(x => x.id === L.id);
  let o = await see(OFFICE), k = await see(CLERK);
  ok(o && o.deliberation === undefined && !o.action && o.summary === 's', 'the office does not get what the Session said, nor the Action');
  ok(k.deliberation === 'said' && k.action === 'Noted', 'the Clerk does');
  ok(routes.canView && routes.canView({ user: db.findById('users', OFFICE) }) === false && routes.canView({ user: db.findById('users', CLERK) }) === true, 'the same rule is there for the Meetings page to use');

  head('6. Who held the office, and from when');
  await call(CLERK, 'PUT', '/roster/1', { office: 'session_clerk', officeFrom: '2024-01-07' });
  await call(CLERK, 'PUT', '/roster/1', { office: 'session_clerk', officeFrom: '', phone: '0244000111' });
  ok(OT.nameOn('session_clerk', '2025-06-01') && OT.currentHolder('session_clerk').from === '2024-01-07', 'editing a phone number leaves the start date alone');
  await call(CLERK, 'PUT', '/roster/1', { office: 'session_clerk', officeFrom: '2024-02-04' });
  ok(OT.currentHolder('session_clerk').from === '2024-02-04', 'a date given by hand corrects it');
  await call(CLERK, 'PUT', '/roster/2', { office: 'session_clerk', officeFrom: '2026-01-04' });
  ok(OT.currentHolder('session_clerk').memberId === 2 && OT.nameOn('session_clerk', '2025-12-31') !== OT.nameOn('session_clerk', '2026-01-05'), 'a real change of hands is recorded');

  head('7. The Meetings page follows');
  const d = await make('2027-04-08', { startTime: '18:30' });
  await call(CLERK, 'POST', `/${d}/schedule`, { notify: false });
  const entry = () => db.findAll('meetings').find(m => Number(m.sessionMinutesId) === Number(d));
  told.length = 0;
  await call(CLERK, 'PUT', `/${d}`, { date: '2027-04-15', startTime: '19:00', venue: 'Chapel' });
  ok(entry().date === '2027-04-15' && entry().time === '19:00' && entry().venueName === 'Chapel', 'a new date, time and place reach it');
  const letter = db.insert('correspondence', { minutesId: d, heading: 'Scanned', fromInbox: true, status: 'tabled', files: [] });
  ok((await call(CLERK, 'DELETE', `/${d}`)).s === 200 && entry().status === 'cancelled', 'deleting the meeting cancels it there');
  ok(told.length === 0, 'both quietly: nobody is written to');
  const back = db.findById('correspondence', letter.id);
  ok(back && back.minutesId === null && back.status === 'session', 'a letter from the inbox goes back to the inbox');

  head('8. An item with only an Action');
  const h = await make('2026-05-07');
  await call(CLERK, 'PUT', `/${h}/section`, main([{ subject: '', body: '', action: 'Clerk to call the plumber' }, { subject: 'Roof', body: 'It leaks.', action: 'Get a price' }]));
  const JSZip = require(path.join(root, 'node_modules/jszip'));
  const word = async () => {
    CURRENT = db.findById('users', CLERK);
    const z = await JSZip.loadAsync(Buffer.from(await (await fetch(`${base}/${h}/minutes.docx`)).arrayBuffer()));
    return (await z.file('word/document.xml').async('string')).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ');
  };
  let t = await word();
  ok(/call the plumber/i.test(t), 'it prints');
  const open = SM.openItemsOf(stored(h));
  const printed = s => ((t.match(new RegExp(`(\\d+\\.\\d+)\\s+${s}`, 'i')) || [])[1]);
  ok(open.length === 2 && open.every(x => printed(x.subject) === x.no), 'carried under the number it prints with: ' + open.map(x => `${x.no}/${printed(x.subject)}`));
  db.update('minutes_docs', h, { locked: true, status: 'final', adopted: { movedBy: 'x', secondedBy: 'y' } });
  t = await word();
  ok(!/call the plumber/i.test(t) && printed('Roof') === open[0].no && SM.openItemsOf(stored(h)).some(x => x.subject === 'Roof' && x.no === open[0].no), 'minutes adopted before this print as they were signed, numbers and all');

  head('10. A carried item not reached stays open');
  const e = await make('2026-06-04'), f = await make('2026-06-11'), g = await make('2026-06-18');
  await call(CLERK, 'PUT', `/${e}/section`, main([{ subject: 'Borehole', body: 'Discussed.', action: 'Get three prices', actionResponsible: 'Yaw Three' }]));
  await call(CLERK, 'POST', `/${f}/carry-forward`, { items: (await get(f)).carryForward });
  const next = (await get(g)).carryForward;
  ok(next.some(x => /Borehole/.test(x.subject) && /three prices/.test(x.action) && x.responsible === 'Yaw Three'), 'still offered to the meeting after');
  const ms = sec(f, 'matters');
  await call(CLERK, 'PUT', `/${f}/section`, { key: 'matters', children: ms.children.map(x => ({ ...x, body: 'It was done.' })), revs: (await get(f)).revs });
  ok(!(await get(g)).carryForward.some(x => /Borehole/.test(x.subject)), 'once dealt with, it is not');

  head('11. Nothing cut short, final means final, dates are real');
  const long = 'word '.repeat(2400).trim();
  r = await call(CLERK, 'PUT', `/${g}/section`, main([{ subject: 'Long', body: long }]));
  ok(r.s === 200 && sec(g).children[0].body === long, `${long.length} characters are all kept`);
  r = await call(CLERK, 'PUT', `/${g}/section`, main([{ subject: 'Long', body: 'x'.repeat(20001) }], { revs: (await get(g)).revs }));
  ok(r.s === 400 && /too long/.test(r.b.error) && sec(g).children[0].body === long, 'more than fits is refused with a reason, not cut');
  for (const [bad, why] of [['', 'a blank'], ['2026-02-31', 'an impossible'], ['2026-06-11', 'another sitting’s']]) {
    r = await call(CLERK, 'PUT', `/${g}`, { date: bad });
    ok(r.s >= 400 && stored(g).date === '2026-06-18', `refused: ${why} date`);
  }
  await call(CLERK, 'POST', `/${g}/finalise`);
  const fin = await get(g);
  r = await call(CLERK, 'PUT', `/${g}/proceedings`, { proceedings: { hymn: 'PH 1' } });
  ok(r.s === 423 && fin.canEdit === false && fin.canReopen === true, 'final minutes are read-only on the page and refused on the server');
  await call(CLERK, 'PUT', `/${g}`, { reopen: true });
  ok((await call(CLERK, 'PUT', `/${g}/proceedings`, { proceedings: { hymn: 'PH 1' } })).s === 200, 'reopened, they can be changed');

  head('Who may read the Session (29 Dec 2026)');
  {
    const cv = ['congregation.view'];
    const people = [
      ['Coordinator', { ...mk(40, 'Coord', 'coordinator', [...cv, 'congregation.manage']) }, false],
      ['Treasurer', { ...mk(41, 'Treas', 'treasurer', cv) }, false],
      ['Accounts', { ...mk(42, 'Acc', 'accounts', cv) }, false],
      ['Viewer outside the Session', { ...mk(43, 'View', 'viewer', cv) }, false],
      ['Presbyter attached to The Session', { ...mk(44, 'Presb', 'viewer', cv), entity: { type: 'session', id: 0 } }, true],
      ['Treasurer who sits on the Session, from their own workspace', mk(45, 'TS', 'treasurer', cv), true],
      ['Minister', mk(47, 'Rev', 'minister', cv), true],
      ['Person whose Session workspace is switched off', mk(48, 'Off', 'viewer', cv), false],
    ];
    people.forEach(([, u]) => db.insert('users', u));
    db.insert('users', { ...mk(46, 'TS', 'viewer', cv), linkedTo: 45, entity: { type: 'session', id: 0 } });
    db.insert('users', { ...mk(49, 'Off', 'viewer', cv), linkedTo: 48, disabled: true, entity: { type: 'session', id: 0 } });
    const doc = db.findAll('minutes_docs')[0];
    for (const [who, u, may] of people) {
      const got = [];
      for (const url of ['', `/${doc.id}`, '/matters', '/composition', '/search?q=roof', '/decisions', '/correspondence/register', '/pod']) got.push((await call(u.id, 'GET', url)).s);
      ok(got.every(x => (may ? x !== 403 : x === 403)), `${who}: ${may ? 'reads' : 'is refused'} (${got.join(' ')})`);
    }
  }

  head('12. Nothing typed becomes part of a button');
  ok(!/onclick="[^"]*'\$\{esc\(at\.key\)/.test(pm) && !/onchange="finSet\([^"]*'\$\{a\.key\}'/.test(pm), 'stored words are not pasted into the page’s own code');

  server.close();
  console.log(`\n${n - fail}/${n} passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
