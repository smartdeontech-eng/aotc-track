// The chair changing hands during a meeting (Dec 2026): said where it happened,
// and whoever held the chair at the close signs — unless the Clerk names someone.
process.env.AOTC_DATA_DIR = process.env.HOME + '/sbx-chair';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
const path = require('path'), fs = require('fs'); const root = path.join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth,
  requireAuth: (q, _r, nx) => { q.user = { id: 1, role: 'admin', name: 'Clerk', permissions: [] }; nx(); } } };
fs.rmSync(process.env.AOTC_DATA_DIR, { recursive: true, force: true }); fs.mkdirSync(process.env.AOTC_DATA_DIR, { recursive: true });
const db = require(path.join(root, 'utils/db')); const SM = require(path.join(root, 'utils/sessionMinutes'));
const CC = require(path.join(root, 'utils/chairChanges'));
['users', 'session_members', 'minutes_docs', 'office_terms', 'correspondence'].forEach(c => db.writeAll(c, []));
db.insert('users', { id: 1, name: 'Clerk', role: 'admin', email: 'c@t', permissions: [] });
const base = SM.newMinutesDoc({ date: '2026-12-03' });
base.sections = base.sections.map(s => (s.key === 'main' ? { ...s, children: [{ subject: 'Harvest preparations', body: 'Discussed.' }, { subject: 'Roof repairs', body: 'The contractor reported.' }] } : s));
const doc = db.insert('minutes_docs', base);
const rows = () => SM.renderRows(db.findById('minutes_docs', doc.id), { correspondence: [], members: [] }) || [];
const text = () => JSON.stringify(rows());
const row = (subj) => rows().find(r => r.subject === subj) || {};
const express = require(path.join(root, 'node_modules/express'));
const app = express(); app.use(express.json()); app.use('/api/minutes', require(path.join(root, 'routes/minutes')));
const server = app.listen(0, async () => {
  const put = async (proceedings) => (await fetch(`http://127.0.0.1:${server.address().port}/api/minutes/${doc.id}/proceedings`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ proceedings }) })).status;
  try {
    await put({ constitutedBy: 'Rev Daniel Akyeampong', constitutedAt: '6:40 pm' });
    ok(SM.chairmanOf(db.findById('minutes_docs', doc.id)) === 'Rev Daniel Akyeampong', 'no change: whoever constituted signs');
    await put({ constitutedInAbsence: true });
    ok(text().includes('In the absence of the Chairman, Rev Daniel Akyeampong duly constituted the Session at 6:40 pm'), 'constituted in the Chairman\'s absence');
    ok(await put({ chairChanges: [{ at: 'main', sub: 'Roof repairs', i: 1, to: 'Rev Joseph Richmond Tettey', reason: 'as the Chairman had arrived.' }, { at: 'bogus' }] }) === 200, 'saved');
    const stored = db.findById('minutes_docs', doc.id).proceedings.chairChanges;
    ok(stored.length === 1 && stored[0].reason === 'as the Chairman had arrived', 'only a complete change is kept, tidied');
    ok(row('Roof repairs').body.startsWith('At this point, Rev Daniel Akyeampong handed over the chair to Rev Joseph Richmond Tettey, as the Chairman had arrived.\n\nThe contractor reported.'), 'said at the start of the item it came before');
    ok(!row('Harvest preparations').body.includes('handed'), 'not on the item before');
    const d1 = db.findById('minutes_docs', doc.id);
    ok(SM.chairmanOf(d1, { rows: rows() }) === 'Rev Joseph Richmond Tettey', 'the one in the chair at the close signs');
    // the chair stepped aside for an item and took it back
    await put({ chairChanges: [
      { at: 'main', sub: 'Harvest preparations', i: 0, to: 'Rev Joseph Richmond Tettey', time: '6:55pm' },
      { at: 'main', sub: 'Roof repairs', i: 1, to: 'Rev Daniel Akyeampong', reason: 'as the Chairman had declared an interest in the matter' },
      { at: 'closure', to: 'Rev Joseph Richmond Tettey' }] });
    ok(row('Harvest preparations').body.startsWith('At 6:55 pm, Rev Daniel Akyeampong handed over the chair to Rev Joseph Richmond Tettey.'), 'a time is written in the minutes\' style');
    ok(row('Roof repairs').body.startsWith('At this point, Rev Joseph Richmond Tettey handed the chair back to Rev Daniel Akyeampong, as the Chairman had declared an interest in the matter.'), 'back to someone who held it: "handed the chair back"');
    ok(row('Closure').body.startsWith('At this point, Rev Daniel Akyeampong handed the chair back to Rev Joseph Richmond Tettey.'), 'before a whole section (Closure)');
    ok(SM.chairmanOf(db.findById('minutes_docs', doc.id), { rows: rows() }) === 'Rev Joseph Richmond Tettey', 'signs: the chair at the close');
    await put({ signedAsChair: 'Rev Daniel Akyeampong' });
    ok(SM.chairmanOf(db.findById('minutes_docs', doc.id), { rows: rows() }) === 'Rev Daniel Akyeampong', 'the Clerk can name who signs (an emergency)');
    // an item renamed since: found by position
    const d2 = db.findById('minutes_docs', doc.id);
    db.mutate('minutes_docs', doc.id, cur => ({ ...cur, sections: cur.sections.map(s => (s.key === 'main' ? { ...s, children: s.children.map((c, i) => (i === 1 ? { ...c, subject: 'Church roof' } : c)) } : s)) }));
    ok(row('Church roof').body.startsWith('At this point, Rev Joseph Richmond Tettey handed the chair back'), 'an item renamed since: found by its place');
    // committee minutes use the same helper
    const secs = [{ key: 'opening', enabled: true }, { key: 'constitution', enabled: true }, { key: 'main', enabled: true }, { key: 'closure', enabled: true }];
    const crows = [{ no: '1.0', level: 0, subject: 'Opening', body: 'x' }, { no: '2.0', level: 0, subject: 'Constitution', body: 'y' }, { no: '3.0', level: 0, subject: 'Main Business', body: 'z' }, { no: '3.1', level: 1, subject: 'Budget', body: 'b' }, { no: '4.0', level: 0, subject: 'Closure', body: 'c' }];
    CC.apply(crows, secs, [{ at: 'main', sub: 'Budget', to: 'Mrs Ama Boateng', from: '' }], { constitutedBy: 'Mr Kofi Mensah' });
    ok(crows[3].body.startsWith('At this point, Mr Kofi Mensah handed over the chair to Mrs Ama Boateng.'), 'committee rows: the same sentence');
    ok(CC.chairAtClose({ constitutedBy: 'Mr Kofi Mensah', chairChanges: [{ at: 'main', sub: 'Budget', to: 'Mrs Ama Boateng' }] }, crows, secs) === 'Mrs Ama Boateng', 'committee: chair at the close');
    ok(CC.absencePrefix({ constitutedInAbsence: true }, 'President') === 'In the absence of the President, ', 'a group says President');
  } catch (e) { ok(false, 'threw: ' + e.stack); }
  console.log(`\n${n - fail}/${n} checks — ${fail ? 'FAILURES ABOVE' : 'all green'}`);
  server.close(); process.exit(fail ? 1 : 0);
});
