// 0.4.58, Session side: marriage papers, the Session roll, sections, letters
// and rosters. Starts the real server on its own temporary records.
// APP_ROOT=/path/to/another/copy runs the same checks against that copy.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = process.env.APP_ROOT || path.join(__dirname, '..');
process.env.JWT_SECRET = 'e'.repeat(48);
const jwt = require(path.join(APP, 'node_modules/jsonwebtoken'));
const PORT = Number(process.env.TEST_PORT) || 4655;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-fixE-'));
const at = '2026-01-05T09:00:00.000Z';
const W = (n, a) => fs.writeFileSync(path.join(DIR, n + '.json'), JSON.stringify(a.map((r, i) => ({ id: i + 1, createdAt: at, ...r }))));
const R = n => { try { return JSON.parse(fs.readFileSync(path.join(DIR, n + '.json'), 'utf8')); } catch (e) { return []; } };

const cg = { type: 'congregation', id: 0 };
const U = ['admin', 'localadmin', 'clerk', 'cfl', 'viewer', 'churchadmin'];
const user = (name, role, permissions, entity = cg) => ({ name, email: `${name}@example.test`, role, permissions, entity, passwordHash: 'x', sessionVersion: 0 });
W('committees', [{ code: 'CFL', name: 'Christian Family Life', type: 'standard', special: 'counselling', active: true }]);
W('groups', []); W('members', []);
W('years', [{ year: 2026, active: true, quarters: { 1: 'open', 2: 'open', 3: 'open', 4: 'open' } }]);
W('users', [
  user('admin', 'admin', []), user('localadmin', 'localadmin', []),
  user('clerk', 'clerk', ['approvals.manage', 'session.manage', 'congregation.view', 'correspondence.intake'], { type: 'session', id: 0 }),
  user('cfl', 'secretary', ['counselling.manage'], { type: 'committee', id: 1 }),
  user('viewer', 'viewer', ['congregation.view']), user('churchadmin', 'viewer', ['congregation.view', 'correspondence.intake']),
]);
W('counsellors', [{ name: 'Counsellor One', active: true }]);
W('session_members', ['Alex Testman', 'Betty Sampleson', 'Kofi Exampleh', 'Esi Demoku', 'Yaw Mockwa', 'Ama Triala']
  .map((name, i) => ({ name, rank: (i + 1) * 10, position: 'Member', active: true })));
// An old record as earlier versions left it: no new fields, and a plain letter.
const secs = () => [{ key: 'main', subject: 'Main Business', enabled: true, body: '', action: '', children: [] },
  { key: 'other', subject: 'Other Matters', enabled: true, body: '', action: '', children: [{ subject: 'Old item', body: 'As it was.', action: '' }] }];
W('minutes_docs', ['2026-10-08', '2026-10-22', '2026-11-05'].map(date => ({ kind: 'session', title: 'Session Meeting', date, startTime: '18:30', venue: 'Hall', status: 'draft', agenda: [], sections: secs(), proceedings: {}, appendices: [],
  roll: { presentIds: [], apologyIds: [], absentIds: [], onlineIds: [], guests: [] } })));

let pass = 0, total = 0;
const ok = (cond, name, extra) => { total += 1; if (cond) pass += 1; else console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 300)); };
const token = n => jwt.sign({ id: U.indexOf(n) + 1, sv: 0, purpose: 'session' }, process.env.JWT_SECRET, { expiresIn: '1d' });
async function call(who, m, u, b) {
  const form = b instanceof FormData;
  const h = { cookie: 'token=' + token(who) };
  if (b !== undefined && !form) h['content-type'] = 'application/json';
  const r = await fetch(`http://127.0.0.1:${PORT}/api${u}`, { method: m, headers: h, body: b === undefined ? undefined : form ? b : JSON.stringify(b) });
  const t = await r.text(); let body = t; try { body = JSON.parse(t); } catch (e) {}
  return { status: r.status, body };
}
// Records as the server holds them now (a database file, or plain JSON).
const rows = n => {
  const f = fs.readdirSync(DIR).find(x => /\.(db|sqlite3?)$/.test(x));
  if (!f) return R(n);
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(path.join(DIR, f), { readOnly: true });
  try { return d.prepare('SELECT * FROM records WHERE collection = ?').all(n).map(x => JSON.parse(x.doc || x.data || x.json || x.body)); } finally { d.close(); }
};
const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const pdf = field => { const f = new FormData(); f.append(field, new Blob([pdfBytes], { type: 'application/pdf' }), 'a.pdf'); return f; };
const made = [];   // files the app writes beside its code, removed at the end

async function marriage() {
  let r = await call('cfl', 'POST', '/marriage/cases', { husbandName: 'Kofi Testman', wifeName: 'Esi Sampleson' });
  const id = r.body.id, c = '/marriage/cases/' + id;
  const form = n => ({ b: { husband: { name: n }, wife: { name: 'Esi Sampleson' } }, f: 'Remarks', g: { recommendation: 'clear' } });
  const note = x => { [x.signedScan, ...Object.values(x.consents || {})].forEach(f => f && made.push(path.join(APP, 'marriage-files', f.filename))); return x; };

  r = await call('cfl', 'POST', c + '/consent/husband', pdf('pages')); note(r.body);
  for (const who of ['viewer', 'churchadmin', 'clerk']) ok((await call(who, 'GET', c + '/consent/husband.pdf')).status === 403, `E1 ${who} cannot open a consent form`);
  for (const who of ['cfl', 'admin', 'localadmin']) ok((await call(who, 'GET', c + '/consent/husband.pdf')).status === 200, `E1 ${who} can open a consent form`);

  ok((await call('cfl', 'PUT', c + '/form', { form: form('Kofi Testman') })).status === 200, 'E2 the form saves while a draft');
  r = await call('cfl', 'PUT', c + '/form', {});
  ok(r.status === 400 && (await call('cfl', 'GET', c)).body.form.f === 'Remarks', 'E2 a save without a form is refused and blanks nothing', r);
  ok((await call('cfl', 'POST', c + '/send-to-session')).status === 200, 'E3 a draft goes to Session');
  ok((await call('cfl', 'PUT', c + '/form', { form: form('Kofi Testman') })).status === 200, 'E2 the form still saves while with Session');
  note((await call('cfl', 'POST', c + '/signed', pdf('pages'))).body);
  r = await call('cfl', 'POST', c + '/signed', pdf('pages')); note(r.body);
  ok(r.status === 200 && r.body.stage === 'signed', 'E3 a clearer scan can replace the signed copy');
  await call('cfl', 'POST', c + '/session-approval', { date: '2026-03-01', minuteRef: 'SM/1', counsellorId: 1 });
  await call('cfl', 'POST', c + '/meetings', { date: '2026-03-05', note: 'First' });
  await call('cfl', 'PUT', c + '/dates', { marriageDate: '2026-06-06', customaryDate: '2026-06-05' });

  const locked = async stage => {
    const p = await call('cfl', 'PUT', c + '/form', { form: form('Changed After Signing') });
    ok(p.status === 423, `E2 the form is locked at ${stage}`, p.status);
    const s = await call('cfl', 'POST', c + '/send-to-session');
    ok(s.status === 400, `E3 cannot be sent to Session again at ${stage}`, s.status);
    const g = await call('cfl', 'POST', c + '/signed', pdf('pages')); if (g.status === 200) note(g.body);
    ok(g.status === 400, `E3 a signed copy cannot take it back at ${stage}`, g.status);
    const now = (await call('cfl', 'GET', c)).body;
    ok(now.stage === stage && now.form.b.husband.name === 'Kofi Testman', `E2/E3 the case is unchanged at ${stage}`, now.stage);
  };
  await locked('counselling');
  await call('cfl', 'POST', c + '/clear', {});
  await locked('cleared');
  await call('cfl', 'POST', c + '/final-approval', { date: '2026-05-01', minuteRef: 'SM/2' });
  await locked('approved');
  await call('admin', 'POST', c + '/solemnised', { date: '2026-06-06', officiant: 'Rev X' });
  await locked('married');
  for (const who of ['admin', 'localadmin']) ok((await call(who, 'PUT', c + '/form', { form: form('Kofi Testman') })).status === 200, `E2 ${who} may still correct the form`);
  ok(((await call('cfl', 'GET', c)).body.counselling.meetings || []).length === 1, 'E3 the counselling log is kept');
}

async function adopted() {
  const png = () => { const f = new FormData(); f.append('heading', 'Letter one'); f.append('letter', new Blob([pdfBytes], { type: 'application/pdf' }), 'a.pdf'); return f; };
  const keep = x => { (x.files || []).forEach(f => made.push(path.join(APP, 'minutes', 'correspondence', f.filename))); return x; };
  const own = keep((await call('clerk', 'POST', '/minutes/1/correspondence', png())).body);
  await call('clerk', 'PUT', '/minutes/1/corrections', { corrections: [] });
  ok((await call('clerk', 'PUT', '/minutes/correspondence/' + own.id, { summary: 'Before adoption' })).status === 200, 'E11 letters save before adoption');
  await call('clerk', 'PUT', '/minutes/1/roll', { roll: { presentIds: [1, 2, 3], apologyIds: [4], guests: [] } });
  await call('clerk', 'PUT', '/minutes/2/proceedings', { proceedings: { minutesMovedBy: 'Alex Testman', minutesSecondedBy: 'Betty Sampleson' } });
  await call('clerk', 'PUT', '/minutes/2/reviews', { reviews: [{ date: '8 October 2026', iso: '2026-10-08', movedBy: 'Alex Testman', secondedBy: 'Betty Sampleson' }] });
  ok((await call('clerk', 'POST', '/minutes/2/adopt-previous')).status === 200, 'minutes adopted');
  const before = JSON.stringify([(await call('clerk', 'GET', '/minutes/1')).body.doc, (await call('clerk', 'GET', '/minutes/1')).body.correspondence]);
  for (const [name, m, u, b] of [
    ['edit a letter', 'PUT', '/minutes/correspondence/' + own.id, { summary: 'ALTERED' }],
    ['add a letter', 'POST', '/minutes/1/correspondence', png()],
    ['add pages', 'POST', `/minutes/correspondence/${own.id}/pages`, png()],
    ['remove a page', 'DELETE', `/minutes/correspondence/${own.id}/pages/0`],
    ['delete a letter', 'DELETE', '/minutes/correspondence/' + own.id],
    ['change the finance', 'PUT', '/minutes/1/finance', { values: {}, note: 'ALTERED' }],
    ['change the corrections', 'PUT', '/minutes/1/corrections', { corrections: [{ was: 'a', now: 'b' }] }],
    ['delete the minutes', 'DELETE', '/minutes/1'],
  ]) for (const who of ['clerk', 'admin']) {
    const r = await call(who, m, u, b);
    if (r.status < 300 && r.body.files) keep(r.body);
    ok(r.status === 423, `E11/E12 ${who} cannot ${name} once adopted`, r.status);
  }
  ok(JSON.stringify([(await call('clerk', 'GET', '/minutes/1')).body.doc, (await call('clerk', 'GET', '/minutes/1')).body.correspondence]) === before, 'E11 the adopted record is unchanged');

  // E12 deleting draft minutes
  const scan = keep((await call('churchadmin', 'POST', '/minutes/correspondence/inbox', png())).body);
  await call('clerk', 'POST', '/minutes/3/correspondence/bring', { ids: [scan.id] });
  const typed = keep((await call('clerk', 'POST', '/minutes/3/correspondence', png())).body);
  ok((await call('clerk', 'DELETE', '/minutes/3')).status === 200, 'E12 draft minutes can be deleted');
  const inbox = (await call('churchadmin', 'GET', '/minutes/correspondence/inbox')).body.letters;
  const back = inbox.find(c => c.id === scan.id);
  ok(back && back.status === 'session' && back.pages === 1 && !inbox.some(c => c.id === typed.id), 'E12 the scanned letter is back in the inbox', back);
  ok((await call('churchadmin', 'GET', `/minutes/correspondence/${scan.id}/file`)).status === 200, 'E12 its pages still open');

  const snap = rows('activity_logs').find(l => l.action === 'Deleted Session minutes');
  ok(snap && snap.snapshot && snap.snapshot.date === '2026-11-05' && snap.snapshot.correspondence.length === 2, 'E12 the log keeps a copy');

  // E13 leaving the roster
  const names = async n => ((await call('clerk', 'GET', '/minutes/' + n)).body.roster || []).map(m => m.name);
  let r = await call('clerk', 'DELETE', '/minutes/roster/3');
  ok(r.status === 409, 'E13 someone on a roll is not deleted', r.body);
  ok((await names(1)).includes('Kofi Exampleh'), 'E13 earlier minutes keep the name');
  const fresh = (await call('clerk', 'POST', '/minutes/roster', { name: 'Typed Wrongly' })).body;
  r = await call('clerk', 'DELETE', '/minutes/roster/' + fresh.id);
  ok(r.status === 200 && !r.body.left && !(await call('clerk', 'GET', '/minutes/roster')).body.some(m => m.id === fresh.id), 'E13 a name on nothing is simply removed');
  ok(rows('activity_logs').some(l => l.action === 'Removed from the Session roster' && l.snapshot && l.snapshot.name === 'Typed Wrongly'), 'E13 the log keeps a copy');
}

(async () => {
  const srv = spawn('node', ['server.js'], { cwd: APP, env: { ...process.env, AOTC_DATA_DIR: DIR, PORT, TZ: 'Africa/Accra' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  try {
    for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${PORT}/api/version`); break; } catch (e) { await new Promise(r => setTimeout(r, 200)); } }
    await marriage();
    await adopted();
  } catch (e) { ok(false, 'the run stopped: ' + e.stack); console.log(log.slice(-1500)); }
  srv.kill();
  made.forEach(f => { try { fs.unlinkSync(f); } catch (e) {} });
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`${pass}/${total} passed`);
  process.exit(pass === total ? 0 : 1);
})();
