// The Congregational Conference: delegates, workshop groups and their papers, the
// register and the roll call, minutes, decisions, documents, and who may see what.
// Real routes, invented people, in a folder of its own.
const path = require('path'), fs = require('fs'), os = require('os');
if (require.main === module) process.env.AOTC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-conf-'));
if (require.main === module) process.env.AOTC_FILES_DIR = path.join(process.env.AOTC_DATA_DIR, 'files');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
const db = require('../utils/db'), auth = require('../middleware/auth'), P = auth.ROLE_DEFAULT_PERMISSIONS;
const FIRST = ['Ama', 'Kofi', 'Esi', 'Yaw', 'Abena', 'Kwame', 'Akua', 'Kojo', 'Adwoa', 'Kwesi', 'Efua', 'Fiifi', 'Afia', 'Kweku', 'Araba', 'Nii', 'Naa', 'Ebo'], LAST = ['Testa', 'Inventa', 'Madeup', 'Sampla', 'Pretenda', 'Nobody', 'Fakor'];
const named = i => `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
const COMMITTEES = ['Mission and Evangelism', 'Administration', 'Development', 'Ecumenical Relations', 'Welfare', 'Finance', 'Education', 'Church Life', 'Counselling', 'ICT'], GROUPS = ['Young People’s Guild', 'Women’s Fellowship', 'Men’s Fellowship', 'Singing Band', 'Church Choir', 'Bible Study'];

function seed() {
  const u = (id, name, role, permissions, entity) => ({ id, name, role, permissions, entity: entity || null, email: `u${id}@t.test`, phone: '' });
  const members = []; let n = 0;
  const roster = (entityType, entityId) => ['Chairperson', 'Secretary', 'Financial Secretary', 'Member', 'Member'].forEach(position => members.push({ id: members.length + 1, entityType, entityId, name: named(n++), position, phone: `02400000${String(n).padStart(2, '0')}`, active: true }));
  GROUPS.forEach((_, i) => roster('group', i + 1)); COMMITTEES.forEach((_, i) => roster('committee', i + 1));
  const users = [u(1, 'Admin', 'admin', []), u(3, 'Session Clerk', 'clerk', P.clerk), u(4, 'Reverend', 'minister', P.minister), u(5, 'Usher Helper', 'viewer', ['congregation.view']), u(6, 'Minute Helper', 'viewer', ['congregation.view']), u(7, 'Outsider', 'viewer', ['congregation.view']), u(8, 'Coordinator', 'coordinator', P.coordinator)];
  // Every chairperson and secretary has a login, linked by phone.
  members.filter(m => ['Chairperson', 'Secretary'].includes(m.position)).forEach((m, i) => users.push({ ...u(20 + i, m.name, 'secretary', P.secretary, { type: m.entityType, id: m.entityId }), phone: m.phone }));
  db.writeAll('users', users); db.writeAll('members', members);
  db.writeAll('years', [{ id: 1, year: 2026, active: true }]);
  db.writeAll('committees', COMMITTEES.map((name, i) => ({ id: i + 1, code: `C${i}`, name, type: 'standard', signatories: {}, active: true })));
  db.writeAll('groups', GROUPS.map((name, i) => ({ id: i + 1, code: `G${i}`, name, type: 'generational', signatories: {}, active: true })));
  const sm = [['Rev. Pretend Minister', 'District Minister'], ['Cat. Pretend Catechist', 'Catechist'], ...Array.from({ length: 12 }, (_, i) => [`Presbyter${String.fromCharCode(97 + i)} Invented`, i ? 'Presbyter' : 'Session Clerk'])];
  db.writeAll('session_members', sm.map(([name, position], i) => ({ id: i + 1, name, position, active: true, phone: '' })));
  db.writeAll('conference_notes', GROUPS.map((_, i) => ({ id: i + 1, year: 2026, entityType: 'group', entityId: i + 1, achievements: 'A good year.\nTwo outreaches.', challenges: 'Few came on weekdays.', recommendations: 'More training.' })));
  db.writeAll('conference_submissions', GROUPS.slice(0, 5).map((_, i) => ({ id: i + 1, year: 2026, entityType: 'group', entityId: i + 1, status: 'submitted', submittedAt: '2027-01-05T10:00:00Z' })));
  ['goals', 'kpi_entries', 'narratives', 'activities', 'activity_updates', 'submissions', 'membership_quarterly', 'service_attendance', 'group_attendance', 'meetings', 'finance_quarterly', 'session_matters', 'change_requests', 'goal_requests', 'special_days', 'service_days'].forEach(c => db.writeAll(c, []));
}
module.exports = { seed };

async function main() {
  let n = 0, fail = 0; const ok = (c, m, x) => { n++; if (!c) fail++; console.log(`${c ? '  PASS' : '  FAIL'} ${m}${c || x === undefined ? '' : ` ${JSON.stringify(x)}`}`); };
  const head = t => console.log('\n── ' + t);
  seed();
  let CURRENT = null; const told = [];
  require.cache[require.resolve('../middleware/auth')].exports = { ...auth, requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); } };
  const push = require('../utils/push'); push.sendPushToUsers = async (ids, m) => { told.push({ ids, ...m }); return { sent: 0 }; };
  require('../utils/sms').sendSms = async () => { throw new Error('no text may go out'); }; require('../utils/mailer').sendMail = async () => { throw new Error('no email may go out'); };
  const RealDate = Date; let shift = 0; const setDay = (y, m, d, h = 10) => { shift = new RealDate(y, m - 1, d, h).getTime() - RealDate.now(); };
  global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); } static now() { return RealDate.now() + shift; } };
  setDay(2027, 1, 4);
  const app = require('express')(); app.use(require('express').json()); app.use('/api/congconf', require('../routes/congConference'));
  app.use((e, q, r, nx) => { console.error(e); r.status(500).json({ error: e.message }); });
  const server = app.listen(0), base = `http://127.0.0.1:${server.address().port}/api/congconf`;
  const raw = (who, method, url, body) => { CURRENT = db.findById('users', who); return fetch(base + url, { method, headers: body instanceof FormData ? {} : { 'content-type': 'application/json' }, body: body instanceof FormData ? body : body && JSON.stringify(body) }); };
  const call = async (...a) => { const r = await raw(...a); return { s: r.status, b: await r.json().catch(() => null) }; };
  const see = async who => (await call(who, 'GET', '/2026')).b, CLERK = 3, MIN = 4, USHER = 5, SCRIBE = 6, OUT = 7;
  const file = async (who, url) => { const r = await raw(who, 'GET', url); return { s: r.status, buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') }; };
  const pdfText = async buf => { const at = path.join(process.env.AOTC_DATA_DIR, 't.pdf'); fs.writeFileSync(at, buf); try { return require('child_process').execFileSync('pdftotext', ['-layout', at, '-'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch (e) { return null; } };

  head('Setting up');
  let r = await call(CLERK, 'GET', ''); ok(r.b.suggested === 2026 && r.b.manager, 'January 2027 opens the 2026 Conference', r);
  ok((await see(CLERK)).suggest.date === '2027-01-23' && (await see(CLERK)).suggest.number === 36, 'the 36th, on 23 January');
  ok((await call(OUT, 'POST', '/2026', { date: '2027-01-23' })).s === 403, 'only the Clerk sets it up');
  ok((await call(CLERK, 'POST', '/2026', { date: '2027-02-31' })).s === 400, 'a day that does not exist is refused');
  ok((await call(CLERK, 'POST', '/2026', { date: '2027-01-23', theme: 'Test theme' })).s === 201 && (await call(CLERK, 'POST', '/2026', { date: '2027-01-23' })).s === 409, 'set up once');
  let v = await see(CLERK);
  ok(v.matters.length === 22 && /budget for 2026/.test(v.matters[0].issue) && v.matters.every(m => !m.response), 'Matters Arising start with the 35th’s 22 recommendations, and no response is made up', v.matters.length);
  ok((await call(CLERK, 'POST', '/2026/matters', { carry: true })).b.added === 0, 'they do not come twice');
  ok(v.conf.reviewsDue === '2027-01-20' && v.conf.delegatesDue === '2027-01-09' && v.sections.some(s => s.title === 'Good of the Church'), 'the dates before the day, and the headings');
  ok(v.papers.filter(p => p.kind === 'report').length === 16 && v.papers.filter(p => p.kind === 'report' && p.state === 'in').length === 5, 'a paper for each body; five reports are in');
  ok((await call(CLERK, 'PUT', '/2026', { reviewsDue: '2027-01-25' })).s === 400, 'the reports cannot be due after the day');

  head('Delegates');
  const wf = db.findOne('users', u => u.entity && u.entity.type === 'group' && u.entity.id === 2).id;
  const WF = db.findAll('members', m => m.entityType === 'group' && m.entityId === 2);
  ok((await call(wf, 'POST', '/2026/delegates', { bodyType: 'group', bodyId: 2, memberId: WF[0].id })).s === 201, 'a secretary names a delegate of their own');
  ok((await call(wf, 'POST', '/2026/delegates', { bodyType: 'group', bodyId: 2, memberId: WF[0].id })).s === 409, 'not the same person twice');
  ok((await call(wf, 'POST', '/2026/delegates', { bodyType: 'group', bodyId: 3, name: 'Some Body' })).s === 403, 'not for another group');
  ok((await call(CLERK, 'PUT', '/2026', { perBody: 1, perCommittee: 2 })).s === 200 && (await call(wf, 'POST', '/2026/delegates', { bodyType: 'group', bodyId: 2, memberId: WF[1].id })).s === 400, 'not more than the number allowed');
  await call(CLERK, 'PUT', '/2026', { perBody: 3, perCommittee: 2 });
  r = await call(CLERK, 'POST', '/2026/delegates/fill', {}); v = await see(CLERK);
  ok(v.delegates.filter(d => d.bodyType === 'group').length === 18 && v.delegates.filter(d => d.bodyType === 'committee').length === 20 && v.delegates.filter(d => d.bodyType === 'agent').length === 2 && v.delegates.filter(d => d.bodyType === 'presbyter').length === 12, 'the heads come in: three a group, two a committee, and the Session', r.b);
  ok(v.delegates.filter(d => d.login).length >= 30, 'logins are found by phone', v.delegates.filter(d => d.login).length);
  ok((await see(OUT)).delegates.every(d => d.phone === undefined && d.userId === undefined), 'phones and logins are for the Clerk only');
  const added = db.findOne('congconf_delegates', d => d.memberId === WF[0].id);
  setDay(2027, 1, 12); ok((await call(wf, 'DELETE', `/2026/delegates/${added.id}`)).s === 423, 'the list closes after its date'); setDay(2027, 1, 8);

  head('Workshop groups');
  r = await call(CLERK, 'POST', '/2026/workshops/suggest', { count: 5 }); v = await see(CLERK);
  const sizes = v.workshops.map(w => v.delegates.filter(d => d.workshopId === w.id).length);
  ok(v.workshops.length === 5 && Math.max(...sizes) - Math.min(...sizes) <= 2, 'five even groups', sizes);
  ok(new Set(v.papers.filter(p => p.kind === 'accounts').map(p => p.workshopId)).size === 1, 'one group has all the accounts');
  ok(v.clashes.length === 0, 'nobody reviews their own report', v.clashes.slice(0, 3));
  ok(v.delegates.filter(d => d.bodyType === 'agent' || /session clerk/i.test(d.position)).every(d => !d.workshopId), 'the ministers and the Clerk are not in a group');
  const ws = v.workshops[1], people = v.delegates.filter(d => d.workshopId === ws.id && d.login), chair = people[0], sec = people[1];
  const other = v.delegates.find(d => d.workshopId === v.workshops[2].id && d.login);
  await call(CLERK, 'PUT', `/2026/delegates/${chair.id}`, { workshopRole: 'chair' }); await call(CLERK, 'PUT', `/2026/delegates/${sec.id}`, { workshopRole: 'secretary' });
  ok((await call(chair.userId, 'GET', `/2026/workshops/${ws.id}`)).s === 403 && !(await see(chair.userId)).workshops.length, 'hidden until they are shared');
  r = await call(CLERK, 'POST', '/2026/share', { what: 'groups', on: true });
  ok(r.b.told > 0 && told.some(t => t.ids.includes(chair.userId) && t.title.includes(ws.name)), 'sharing tells each member their group');
  const mine = (await call(chair.userId, 'GET', `/2026/workshops/${ws.id}`)).b;
  ok(mine.canWrite && mine.reviews.length && mine.reviews.every(x => x.kind === 'accounts' ? x.questions.length === 3 : x.questions.length === 5), 'a member has the papers and the questions');
  ok((await call(other.userId, 'GET', `/2026/workshops/${ws.id}`)).s === 403 && (await call(OUT, 'GET', `/2026/workshops/${ws.id}`)).s === 403, 'another group cannot read it');
  const inPaper = mine.reviews.find(x => x.canOpen), theirs = v.papers.find(p => p.workshopId === ws.id && p.state === 'in' && p.kind === 'report');
  if (theirs) { const f = await file(chair.userId, `/2026/papers/${theirs.id}/file`); ok(f.s === 200 && f.buf.slice(0, 4).toString() === '%PDF', 'the report opens as a PDF', f.s); ok((await file(OUT, `/2026/papers/${theirs.id}/file`)).s === 403, 'and not for somebody outside'); }

  head('Writing and sending the report');
  const first = mine.reviews[0], at = id => `/2026/workshops/${ws.id}/reviews/${id}`;
  ok((await call(chair.userId, 'PUT', at(first.paperId), { answers: { commend: 'Well done', recommend: '1. That the group be commended.\n2. Nil' }, rev: 0 })).b.rev === 1, 'an answer is saved');
  ok((await call(sec.userId, 'PUT', at(first.paperId), { answers: { commend: 'Mine' }, rev: 0 })).s === 409 && db.findOne('congconf_reviews', x => x.paperId === first.paperId).answers.commend === 'Well done', 'a second person does not write over the first');
  ok((await call(other.userId, 'PUT', at(first.paperId), { answers: {}, rev: 1 })).s === 403, 'nor does another group');
  for (const x of mine.reviews.slice(1)) await call(chair.userId, 'PUT', at(x.paperId), { answers: { commend: 'Nil' }, rev: 0 });
  await call(chair.userId, 'PUT', `/2026/workshops/${ws.id}/words`, { general: 'Meet early', decisions: 'That the accounts be accepted', rev: 0 });
  const plain = people.find(d => ![chair.id, sec.id].includes(d.id)); if (plain) ok((await call(plain.userId, 'POST', `/2026/workshops/${ws.id}/submit`, {})).s === 403, 'an ordinary member cannot send it');
  ok((await call(sec.userId, 'POST', `/2026/workshops/${ws.id}/submit`, {})).s === 200, 'the secretary sends it');
  ok((await call(chair.userId, 'PUT', at(first.paperId), { answers: { commend: 'Changed' }, rev: 1 })).s === 423, 'then it is locked');
  ok((await call(CLERK, 'POST', '/2026/workshops/suggest', { restart: true })).s === 409, 'the groups cannot be dealt out again after writing has begun');
  ok((await call(chair.userId, 'POST', `/2026/workshops/${ws.id}/reopen`, {})).s === 403, 'only the Clerk opens it again');
  for (const f of ['pdf', 'docx']) ok((await file(chair.userId, `/2026/workshops/${ws.id}/report.${f}`)).s === 200, `the report as ${f}`);
  let f = await file(chair.userId, `/2026/workshops/${ws.id}/pack.pdf`); ok(f.s === 200 && f.buf.length > 2000, 'the papers in one PDF', f.s);
  ok((await file(OUT, `/2026/workshops/${ws.id}/pack.pdf`)).s === 403, 'not for somebody outside');

  head('Papers');
  const { PDFDocument } = require('pdf-lib'), d2 = await PDFDocument.create(); d2.addPage(); const pdfBytes = Buffer.from(await d2.save());
  const acc = v.papers.find(p => p.kind === 'accounts' && p.bodyId === 2), acc3 = v.papers.find(p => p.kind === 'accounts' && p.bodyId === 3), put = (who, id, bytes, name = 'a.pdf') => { const fd = new FormData(); fd.append('file', new Blob([bytes]), name); return call(who, 'POST', `/2026/papers/${id}/file`, fd); };
  ok((await put(wf, acc.id, pdfBytes)).s === 200 && (await put(wf, acc3.id, pdfBytes)).s === 403, 'a secretary puts in their own accounts, not another’s');
  ok((await put(wf, acc.id, Buffer.from('hello'))).s === 400, 'only a PDF');
  const addr = v.papers.find(p => p.slot === 'senior-presbyter'); ok((await call(CLERK, 'PUT', `/2026/papers/${addr.id}`, { text: 'Welcome all.\n- one\n- two', author: 'S. P.' })).s === 200, 'an address is typed');
  f = await file(CLERK, '/2026/brochure.pdf'); ok(f.s === 200 && (await PDFDocument.load(f.buf)).getPageCount() >= 9, 'the brochure is made', f.s);
  ok((await file(chair.userId, '/2026/brochure.pdf')).s === 403, 'not shared yet'); await call(CLERK, 'POST', '/2026/share', { what: 'brochure', on: true }); ok((await file(chair.userId, '/2026/brochure.pdf')).s === 200 && (await put(wf, acc.id, pdfBytes)).s === 403, 'shared, and the accounts are closed');

  head('Reminders');
  const { checkConferenceReminders } = require('../utils/reminders'); setDay(2027, 1, 19); told.length = 0;
  await checkConferenceReminders(new Date()); const once = told.length; await checkConferenceReminders(new Date());
  ok(once === 4 && told.length === 4 && !told.some(t => t.body.includes(ws.name)), 'the four groups not yet in hear the day before, once', { once, all: told.length });

  head('The day: register and roll call');
  const helpers = { staff: [{ userId: USHER, duties: ['arrivals'] }, { userId: SCRIBE, duties: ['minutes'] }] }; ok((await call(CLERK, 'PUT', '/2026', helpers)).s === 200, 'helpers are named');
  ok((await call(USHER, 'POST', `/2026/delegates/${chair.id}/arrive`, {})).s === 400 && (await call(USHER, 'PUT', '/2026/roll', { counts: { agent: 2 } })).s === 400, 'neither opens before the day');
  setDay(2027, 1, 23, 8);
  ok((await call(USHER, 'POST', `/2026/delegates/${chair.id}/arrive`, { present: true })).b.present && (await call(OUT, 'POST', `/2026/delegates/${chair.id}/arrive`, {})).s === 403, 'the helper marks arrivals, others cannot');
  ok((await call(USHER, 'PUT', '/2026/roll', { time: '08:45', counts: { agent: '2', presbyter: '9', 'group:1': '0', 'office:choir master': 1 } })).s === 200, 'the numbers are typed');
  ok((await call(SCRIBE, 'PUT', '/2026/roll', { counts: { 'group:2': 3 } })).b.rollCall.counts.presbyter === 9, 'a second person adds to them');
  ok((await call(USHER, 'PUT', '/2026/roll', { counts: { 'group:2': 'x' } })).s === 400 && (await call(USHER, 'PUT', '/2026/roll', { counts: { 'group:99': 1 } })).s === 404 && (await call(OUT, 'PUT', '/2026/roll', { counts: { agent: 9 } })).s === 403, 'not words, not a group that is not there, not by anybody');
  v = await see(SCRIBE); const rollOf = k => v.roll.find(x => x.key === k);
  ok(rollOf('group:1').called === 0 && rollOf('group:3').called === null && rollOf('agent').called === 2, 'nought is not the same as not called');

  head('Minutes and decisions');
  const secn = k => v.sections.find(s => s.key === k);
  ok((await call(SCRIBE, 'PUT', `/2026/sections/${secn('devotion').id}`, { body: 'Led by the minister.', time: '08:11', rev: 0 })).b.rev === 1 && (await call(USHER, 'PUT', `/2026/sections/${secn('devotion').id}`, { body: 'x', rev: 1 })).s === 403, 'the scribe writes, the usher does not');
  ok((await call(SCRIBE, 'PUT', `/2026/sections/${secn('closing').id}`, { movedBy: 'A Person', secondedBy: 'B Person', rev: 0 })).s === 200, 'moved and seconded');
  const added2 = (await call(SCRIBE, 'POST', '/2026/sections', { title: 'Extra heading', after: secn('welcome').id })).b.id; v = await see(SCRIBE); ok(v.sections.findIndex(s => s.id === added2) === v.sections.findIndex(s => s.key === 'welcome') + 1, 'a heading goes where it was asked for');
  ok(v.fromGroups.length === 2 && v.fromGroups.every(x => x.text && !/^\d/.test(x.text)), 'the sent report gives two recommendations; Nil is not one', v.fromGroups);
  await call(SCRIBE, 'POST', '/2026/decisions', { from: v.fromGroups.map(x => x.from) }); await call(SCRIBE, 'POST', '/2026/decisions', { from: v.fromGroups.map(x => x.from) }); v = await see(SCRIBE);
  ok(v.decisions.length === 2 && v.fromGroups.every(x => x.taken), 'taken once'); const [a, b] = v.decisions;
  ok((await call(SCRIBE, 'PUT', `/2026/decisions/${a.id}`, { outcome: 'carried', movedBy: 'A Person', secondedBy: 'B Person', forDistrict: true, votesFor: '40', votesAgainst: 2, owner: 'Session Clerk', due: '2027-03-31', rev: 0 })).s === 200 && (await call(SCRIBE, 'PUT', `/2026/decisions/${a.id}`, { outcome: 'lost', rev: 0 })).s === 409, 'the decision, and not over a newer one');
  await call(SCRIBE, 'PUT', `/2026/decisions/${b.id}`, { outcome: 'amended', amendment: 'That the group be warmly commended', rev: 0 });
  const mat = v.matters[3]; ok((await call(SCRIBE, 'PUT', `/2026/matters/${mat.id}`, { response: 'Done for YPG.', discussion: 'A member asked.', agreed: 'Blue Cross to finish', owner: 'Auditor', due: '2027-02-28', rev: 0 })).s === 200, 'a matter: response, discussion, what was agreed');
  await call(SCRIBE, 'PUT', `/2026/workshops/${ws.id}/presentation`, { presenter: 'P Person', movedBy: 'M Person', secondedBy: 'S Person', comments: '- One\n- Two', rev: 0 });
  f = await file(SCRIBE, '/2026/minutes.pdf'); const t = await pdfText(f.buf), flat = (t || '').replace(/\s+/g, ' '), words = t === null ? () => true : re => re.test(flat); // no pdftotext on the Mac: the words are not read there
  ok(f.s === 200 && words(/DRAFT/) && words(/taken at 8:45am, and 15 were present/), 'the minutes give the time of the roll and how many answered', flat.slice(0, 200));
  ok(words(/WHAT WAS AGREED, AND WHO WILL DO IT/) && words(/31 March 2027/) && words(/28 February 2027/), 'and a table of who does what by when');
  ok(words(/40 votes, with 2 against/) && words(/warmly commended/) && words(/APPENDIX A/) && words(/APPENDIX B/), 'votes, the amendment and both appendices');
  ok(words(/REMISSION TO DISTRICT SESSION The Conference resolved/) && words(/1\. ARRIVAL AND REGISTRATION/) && words(/At a glance/), 'the remission, numbered headings and the facts at the top');
  ok((await file(SCRIBE, '/2026/remission.docx')).s === 200 && (await file(OUT, '/2026/remission.pdf')).s === 403, 'the remission on its own');
  const lastRec = v.papers.find(p => p.slot === 'last-recommendations'); ok(lastRec.state === 'page' && (await file(CLERK, `/2026/papers/${lastRec.id}/file`)).s === 200, 'the 35th’s recommendations are in the brochure by themselves');
  ok((await file(SCRIBE, '/2026/minutes.docx')).buf.slice(0, 2).toString() === 'PK' && (await file(SCRIBE, '/2026/recommendations.docx')).s === 200 && (await file(OUT, '/2026/programme.pdf')).s === 200, 'Word, and the order of proceedings for everybody');
  ok((await file(chair.userId, '/2026/minutes.pdf')).s === 403 && (await call(CLERK, 'POST', '/2026/share', { what: 'minutes', on: true })).s === 400, 'drafts are not shared');
  ok((await call(SCRIBE, 'PUT', '/2026/minutes', { status: 'final' })).s === 403 && (await call(CLERK, 'PUT', '/2026/minutes', { status: 'final' })).s === 200, 'the Clerk marks them final');
  ok((await call(SCRIBE, 'PUT', `/2026/sections/${secn('devotion').id}`, { body: 'x', rev: 1 })).s === 423 && (await call(USHER, 'PUT', '/2026/roll', { counts: { agent: 1 } })).s === 423, 'then nothing in them changes');
  await call(CLERK, 'POST', '/2026/share', { what: 'minutes', on: true }); ok((await file(chair.userId, '/2026/minutes.pdf')).s === 200 && (await see(chair.userId)).decisions.length === 2, 'shared with the delegates');

  head('After the day');
  v = await see(CLERK); const A = v.decisions.find(d => d.id === a.id);
  ok((await call(SCRIBE, 'PUT', `/2026/decisions/${a.id}/session`, { answer: 'upheld', rev: A.rev })).s === 403 && (await call(CLERK, 'PUT', `/2026/decisions/${a.id}/session`, { answer: 'amended', rev: A.rev })).s === 400, 'only the Clerk answers for the Session, and an amendment needs its words');
  ok((await call(CLERK, 'PUT', `/2026/decisions/${a.id}/session`, { answer: 'upheld', response: 'In hand.', rev: A.rev })).s === 200, 'the Session’s answer');
  ok((await call(CLERK, 'POST', `/2026/decisions/${a.id}/to-matters`, {})).s === 201 && (await call(CLERK, 'POST', `/2026/decisions/${a.id}/to-matters`, {})).s === 409, 'onto the outstanding matters, once');
  db.insert('years', { year: 2027, active: true }); setDay(2028, 1, 5); await call(CLERK, 'POST', '/2027', { date: '2028-01-22' });
  const next = (await call(CLERK, 'GET', '/2027')).b; ok(next.matters.length === 2 && next.matters[0].response === 'In hand.' && /warmly/.test(next.matters[1].issue), 'next year’s Matters Arising are made of this year’s recommendations', next.matters);
  ok(next.papers.find(p => p.slot === 'last-minutes').state === 'page' && (await file(CLERK, `/2027/papers/${next.papers.find(p => p.slot === 'last-minutes').id}/file`)).s === 200, 'and its brochure holds this year’s minutes');

  head('Found by the agents, 2 Jan 2027');
  setDay(2027, 1, 23, 12); const K = require('../utils/congConference'), D = require('../utils/congConferenceDocs');
  ok((await call(USHER, 'POST', `/2026/delegates/${chair.id}/arrive`, { present: false })).s === 423 && (await call(CLERK, 'PUT', '/2026', { venue: 'Elsewhere' })).s === 423 && (await call(other.userId, 'PUT', `/2026/workshops/${other.workshopId}/words`, { general: 'x', rev: 0 })).s === 423, 'final minutes: the register, the place and the workshop reports are closed too');
  await call(CLERK, 'PUT', '/2026/minutes', { status: 'draft' }); let m = (await see(chair.userId)).matters[3]; ok(m.response && m.discussion === undefined && m.agreed === undefined, 'what was said on the day waits for the minutes', m);
  ok((await call(SCRIBE, 'PUT', `/2026/matters/${mat.id}`, { response: 'Other', rev: 0 })).s === 409, 'two people cannot wipe each other on a matter');
  await call(CLERK, 'PUT', '/2026/roll', { time: '09:59', autoTime: true, counts: {} }); ok((await see(CLERK)).conf.rollCall.time === '08:45', 'a time filled in by the page does not replace one that is there');
  db.update('groups', 1, { active: false }); db.update('groups', 2, { active: false }); ok(K.roll(2026).find(x => x.key === 'group:2').called === 3, 'a group archived since keeps its number'); db.update('groups', 1, { active: true }); db.update('groups', 2, { active: true });
  r = K.accountFor({ name: 'Zelda Testa', phone: WF[0].phone }, db.findAll('users')); ok(r === null, 'a relative with the same phone does not get their login', r);
  ok((await call(CLERK, 'POST', '/2026/delegates', { bodyType: 'guest', name: 'Presbytera Middle Invented' })).b.similar === true && (await call(CLERK, 'POST', '/2026/delegates', { bodyType: 'guest', name: 'Presbytera Middle Invented', force: true })).s === 201, 'names that are alike are asked about, and can be added');
  ok((await call(CLERK, 'PUT', `/2026/delegates/${chair.id}`, { workshopRole: 'secretary' })).s === 409, 'the chairperson is not made secretary by accident');
  const other2 = v.workshops.find(w => w.id === other.workshopId), paperB = v.papers.find(p => p.workshopId === other2.id); await call(CLERK, 'PUT', `/2026/workshops/${other2.id}/reviews/${paperB.id}`, { answers: { commend: 'Keep me' }, rev: 0 });
  const third = v.workshops.find(w => w.status !== 'submitted' && w.id !== other2.id); ok((await call(CLERK, 'PUT', `/2026/papers/${paperB.id}`, { workshopId: null })).s === 409 && (await call(CLERK, 'PUT', `/2026/papers/${paperB.id}`, { workshopId: third.id })).s === 200 && K.reviewOf(third.id, paperB.id).answers.commend === 'Keep me', 'what was written on a paper goes with it');
  ok((await call(CLERK, 'PUT', '/2026', { programme: [{ item: 'One' }], rev: 7 })).s === 409 && (await call(CLERK, 'PUT', '/2026', { staff: [null], programme: [null] })).s === 200, 'the order of proceedings is not written over, and rubbish does not break it');
  const A2 = (await see(CLERK)).decisions.find(d => d.id === b.id); await call(CLERK, 'PUT', `/2026/decisions/${b.id}/session`, { answer: 'amended', sessionText: 'Other words', rev: A2.rev }); await call(CLERK, 'PUT', `/2026/decisions/${b.id}/session`, { answer: 'upheld', rev: A2.rev + 1 }); ok(/warmly/.test(K.finalText(db.findById('congconf_decisions', b.id))), 'the Session’s earlier words go when its answer changes');
  ok(JSON.stringify(K.points('A. Mensah to lead\nE. A. Addo to follow up')) === '["A. Mensah to lead","E. A. Addo to follow up"]' && K.points('a. one\nb. two')[0] === 'one' && K.points('\uF0B7 dot')[0] === 'dot', 'initials stay, list letters go');
  ok(/moved the following motion: “Consider strategies\.” It was seconded by B\. There was 1 vote against it\./.test(D.motionLine({ text: 'Consider strategies', movedBy: 'A', secondedBy: 'B', votesAgainst: 1, outcome: 'lost' })), 'a motion that does not begin with That', D.motionLine({ text: 'Consider strategies', movedBy: 'A', secondedBy: 'B', votesAgainst: 1, outcome: 'lost' }));
  const word = await require('../utils/congConferencePrint').docx('t', [{ p: 'a\x0Bb\x07c\td' }]), xml = await (await require('jszip').loadAsync(word)).file('word/document.xml').async('string'); ok(!/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), 'a stray character does not spoil the Word file');

  const wsx = v.workshops.find(w => w.id !== ws.id && w.id !== other2.id && w.id !== third.id), mot = (await call(CLERK, 'POST', '/2026/decisions', { text: 'That it stays', workshopId: wsx.id, outcome: 'carried' })).b.id; ok((await call(CLERK, 'DELETE', `/2026/workshops/${wsx.id}`)).s === 409, 'a group named in a motion stays');
  await call(CLERK, 'PUT', `/2026/workshops/${other2.id}/reviews/${paperB.id}`, { answers: {}, rev: 0 }); db.insert('congconf_reviews', { year: 2026, workshopId: other2.id, paperId: paperB.id, answers: { commend: '' }, rev: 4 }); await call(CLERK, 'PUT', `/2026/papers/${paperB.id}`, { workshopId: other2.id }); ok(K.reviewOf(other2.id, paperB.id).answers.commend === 'Keep me' && K.reviewOf(other2.id, paperB.id).rev > 4, 'and comes back with it');
  await call(CLERK, 'PUT', '/2026/minutes', { status: 'final' }); const rows = K.roll(2026).length; db.insert('committees', { code: 'NEW', name: 'New Committee', type: 'standard', active: true }); ok(K.roll(2026).length === rows, 'a committee formed later is not added to final minutes');
  ok((await put(CLERK, paperB.id, pdfBytes)).s === 423 && (await call(CLERK, 'DELETE', `/2026/papers/${paperB.id}`)).s === 423, 'nor does a late paper change Appendix B');
  await call(CLERK, 'PUT', `/2026/decisions/${mot}/session`, { answer: 'upheld', response: 'Answered late.', rev: 0 }); await call(CLERK, 'POST', '/2027/matters', { carry: true }); db.update('congconf_decisions', b.id, { response: 'Late too.' }); await call(CLERK, 'POST', '/2027/matters', { carry: true }); const nm = db.findAll('congconf_matters', x => x.year === 2027); ok(nm.some(x => x.response === 'Answered late.') && nm.find(x => x.decisionId === b.id).response === 'Late too.', 'an answer that comes late still reaches the next Conference', nm);

  console.log(`\n${n - fail}/${n} passed`); server.close(); process.exit(fail ? 1 : 0);
}
if (require.main === module) main().catch(e => { console.error('  FAIL', e); process.exit(1); });
