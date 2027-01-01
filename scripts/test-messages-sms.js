// Messages also by SMS (Dec 2026): one text message only, text-only roster
// people in a group, who may send (admin, Session Clerk, Assistant Session
// Clerk, Reporting Coordinator only), the one-text limit on
// announcements, and the screens in jsdom. Throwaway data in $HOME/sbx.
process.env.AOTC_DATA_DIR = process.env.HOME + '/sbx';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
const path = require('path'), fs = require('fs'); const root = require('path').join(__dirname, '..');
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth, requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); } } };
const db = require(path.join(root, 'utils/db'));
const sent = { push: [], sms: [] };
const push = require(path.join(root, 'utils/push'));
push.sendPushToUsers = async (ids, payload) => { sent.push.push({ ids, payload }); return { sent: ids.length }; };
const smsMod = require(path.join(root, 'utils/sms')); smsMod.sendSms = async ({ to, message }) => { sent.sms.push({ to, message }); return to === '0249999999' ? { error: 'x' } : { ok: true }; };
const mailer = require(path.join(root, 'utils/mailer')); mailer.sendMail = async () => ({});
const S = require(path.join(root, 'public/js/sms-text'));

const U = (id, name, role, extra = {}) => ({ id, name, role, email: `u${id}@t.test`, phone: `02440000${id}`, permissions: [], position: '', ...extra });
const USERS = [
  U(1, 'Admin', 'admin'),
  U(8, 'Clerk', 'clerk', { permissions: ['approvals.manage'] }),
  U(10, 'Choir Sec', 'secretary', { position: 'Secretary', entity: { type: 'group', id: 7 } }),
  U(11, 'No Phone Sec', 'secretary', { position: 'Secretary', phone: '', entity: { type: 'group', id: 7 } }),
  U(12, 'Same Phone', 'secretary', { position: 'Secretary', phone: '0244000010', email: 'x12@t.test', entity: { type: 'group', id: 7 } }),
  U(13, 'Bad number', 'secretary', { position: 'Secretary', phone: '0249999999', entity: { type: 'group', id: 7 } }),
];
const MEMBERS = [
  { id: 201, name: 'Roster Sec', phone: '0207000201', email: '', entityType: 'group', entityId: 7, position: 'Secretary' },
  { id: 202, name: 'Roster Sec no phone', phone: '', email: '', entityType: 'group', entityId: 7, position: 'Secretary' },
  { id: 203, name: 'Plain member', phone: '0207000203', email: '', entityType: 'group', entityId: 7, position: 'Member' },
];

(async () => {
  db.writeAll('users', USERS); db.writeAll('members', MEMBERS);
  db.writeAll('committees', []); db.writeAll('groups', [{ id: 7, code: 'CC', name: 'Church Choir', active: true }]);
  ['conversations', 'messages', 'conversation_reads', 'migrations', 'activity_logs', 'notifications', 'session_members'].forEach(c => db.writeAll(c, []));

  head('Counting one text');
  ok(S.smsInfo('x'.repeat(160)).fits && !S.smsInfo('x'.repeat(161)).fits, '160 plain characters fit, 161 do not');
  ok(S.smsInfo('“Hi” — see you…').text === '"Hi" - see you...' && !S.smsInfo('“Hi” — see you…').unicode, 'curly quotes, long dash and … become plain, so they keep the 160');
  ok(S.smsInfo('Mɛnsa').limit === 70 && S.smsInfo('🙏').chars === 2, 'ɛ or an emoji makes it a 70-character text; an emoji takes 2');
  ok(S.smsInfo('a{b}').chars === 6, '{ } count as two');

  head('Who may send by SMS: admin, Session Clerk, Assistant Session Clerk, Reporting Coordinator only');
  const { canSendSms } = require(path.join(root, 'utils/smsSenders'));
  const authSrc = fs.readFileSync(path.join(root, 'middleware/auth.js'), 'utf8');
  ok(!/messages\.sms/.test(authSrc) && !/messages\.sms/.test(fs.readFileSync(path.join(root, 'public/js/page-users.js'), 'utf8')), 'no tickable SMS right: nobody else can be given it');
  db.writeAll('session_members', [
    { id: 1, name: 'Asst Clerk', office: 'assistant_session_clerk', phone: '+233 20 555 0001', email: '', active: true },
    { id: 2, name: 'Linguist', office: 'linguist', phone: '0205550002', email: 'ling@t.test', active: true },
    { id: 3, name: 'Old Asst', office: 'assistant_session_clerk', phone: '0205550003', active: false },
  ]);
  const who = extra => canSendSms({ id: 900, name: 'x', role: 'secretary', permissions: [], email: '', phone: '', position: '', ...extra });
  ok(canSendSms(db.findById('users', 1)), 'admin');
  ok(who({ role: 'localadmin' }), 'local admin');
  ok(canSendSms(db.findById('users', 8)), 'Session Clerk (clerk role)');
  ok(who({ role: 'coordinator' }), 'Reporting Coordinator');
  ok(who({ phone: '0205550001' }), 'Assistant Session Clerk — the office holder on Session Composition, matched by phone');
  ok(who({ position: 'Assistant Session Clerk' }), 'an account whose position says Assistant Session Clerk');
  ok(!who({ phone: '0205550003' }), 'a former Assistant Session Clerk (inactive on the roster) cannot');
  ok(!who({ email: 'ling@t.test' }), 'the Linguist cannot');
  ok(!who({}) && !who({ role: 'treasurer' }) && !who({ role: 'attendance' }), 'secretaries, the Treasurer and the Attendance Officer cannot');
  ok(!who({ permissions: ['approvals.manage', 'messages.sms'] }), 'holding approvals.manage or an old "messages.sms" tick does not count');
  ok(!who({ role: 'coordinator', disabled: true }), 'a switched-off account cannot');
  db.update('users', 8, { permissions: ['approvals.manage', 'messages.sms'] });
  const R2 = require(path.join(root, 'utils/migrations/messagesSmsRemoved2026'));
  const rm = R2.run();
  ok(rm && rm.length === 1 && db.findById('users', 8).permissions.join() === 'approvals.manage', 'the leftover 0.4.43 messages.sms is taken off accounts, other rights kept');
  ok(R2.run() === null, 'that clean-up runs once');
  ok(canSendSms(db.findById('users', 8)), 'the Session Clerk can still send by SMS without it');
  db.insert('users', U(30, 'Coord main', 'coordinator'));
  ok(canSendSms(U(31, 'Coord workspace', 'secretary', { linkedTo: 30 })), "a coordinator's linked workspace can");

  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json());
  app.use('/api/messages', require(path.join(root, 'routes/messages')));
  app.use('/api/push', require(path.join(root, 'routes/push')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (who, method, url, body) => { CURRENT = db.findById('users', who); const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

  head('Audiences and text-only people');
  let r = await call(10, 'GET', '/api/messages/audiences');
  ok(r.body.every(a => a.roster === undefined), 'no roster names for someone without the right');
  r = await call(8, 'GET', '/api/messages/audiences');
  const secs = r.body.find(a => a.key === 'secretaries');
  ok(secs && secs.roster.map(p => p.id).sort().join() === '201,202', 'the Clerk sees the roster secretaries without a login: ' + JSON.stringify(secs && secs.roster));
  r = await call(10, 'POST', '/api/messages/conversations', { type: 'group', title: 'Secs', memberIds: [11], textOnlyIds: [201] });
  ok(r.status === 403, 'adding text-only people needs the right');
  r = await call(8, 'POST', '/api/messages/conversations', { type: 'group', title: 'Secretaries', memberIds: [10, 11, 12, 13], textOnlyIds: [201, 202, 203, 999] });
  const conv = r.body;
  ok(r.status === 200 && conv.textOnly.map(p => p.id).sort().join() === '201,202', 'text-only: only roster officers the groups offer (not a plain member, not unknown): ' + JSON.stringify(conv.textOnly));

  head('Sending by SMS');
  sent.sms = []; sent.push = [];
  r = await call(10, 'POST', `/api/messages/conversations/${conv.id}/messages`, { text: 'Hi', sms: true });
  ok(r.status === 403 && sent.sms.length === 0, 'a member without the right cannot send by SMS');
  const long = 'x'.repeat(160 - 'Clerk: '.length + 1);
  r = await call(8, 'POST', `/api/messages/conversations/${conv.id}/messages`, { text: long, sms: true });
  ok(r.status === 400 && /161 of 160/.test(r.body.error), 'one character over (name included) is refused: ' + r.body.error);
  ok(db.findAll('messages').length === 0, '…and nothing is saved or sent');
  r = await call(8, 'POST', `/api/messages/conversations/${conv.id}/messages`, { text: 'Mɛnsa ' + 'x'.repeat(70), sms: true });
  ok(r.status === 400 && /70-character/.test(r.body.error), 'a Ghanaian letter makes the limit 70, and the refusal says why');
  r = await call(8, 'POST', `/api/messages/conversations/${conv.id}/messages`, { text: 'Secretaries’ meeting — Tuesday 6:30 pm', sms: true });
  const to = sent.sms.map(s => s.to).sort();
  ok(r.status === 200 && r.body.sms, 'a message that fits is sent');
  ok(to.join() === '0207000201,0244000010,0249999999', 'texted: account 10 (12 shares its number — once), the bad number, and the text-only roster sec: ' + to);
  ok(sent.sms[0].message === "Clerk: Secretaries' meeting - Tuesday 6:30 pm", 'the text is "<name>: <message>" with plain quotes and dash: ' + sent.sms[0].message);
  ok(r.body.sms.sent === 2 && r.body.sms.failed === 1 && r.body.sms.noPhone === 2, 'reported: 2 sent, 1 failed, 2 with no phone (account 11, roster 202): ' + JSON.stringify(r.body.sms));
  ok(sent.push.length === 1 && sent.push[0].ids.map(Number).sort().join() === '10,11,12,13', 'the app message still goes to the members as usual');
  r = await call(10, 'GET', `/api/messages/conversations/${conv.id}`);
  ok(r.body.messages[0].sms && r.body.messages[0].sms.sent === 2 && r.body.canSms === false, 'the SMS result is kept on the message; member sees canSms false');
  sent.sms = [];
  r = await call(10, 'POST', `/api/messages/conversations/${conv.id}/messages`, { text: 'An ordinary reply' });
  ok(r.status === 200 && sent.sms.length === 0, 'without the tick, no texts');

  head('Announcements: one text when SMS is ticked');
  sent.sms = [];
  r = await call(1, 'POST', '/api/push/broadcast', { title: 'Notice', message: 'y'.repeat(160), sms: true });
  ok(r.status === 400 && sent.sms.length === 0, 'too long with SMS ticked → refused, nothing sent');
  r = await call(1, 'POST', '/api/push/broadcast', { title: 'Notice', message: 'y'.repeat(300) });
  ok(r.status === 200, 'without SMS, the 300-character limit stands as before');
  r = await call(1, 'POST', '/api/push/broadcast', { title: 'Notice', message: 'Choir rehearsal moved — Friday', sms: true, to: ['m:201'] });
  ok(r.status === 200 && sent.sms.length === 1 && sent.sms[0].message === 'Notice: Choir rehearsal moved - Friday', 'targeted, fits: one text, plain dash: ' + JSON.stringify(sent.sms));
  server.close();

  head('Messages page, in jsdom');
  const { JSDOM } = require(path.join(root, 'node_modules/jsdom'));
  const page = (file, script, user, routes, extra = []) => {
    const html = fs.readFileSync(path.join(root, 'public', file), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
    const dom = new JSDOM(html, { url: 'http://localhost/' + file, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    w.api = async (p, o) => { if (routes.__post && o && o.method === 'POST') return routes.__post(p, o.body); const k = Object.keys(routes).find(x => p.startsWith(x)); if (!k) throw Object.assign(new Error('no route ' + p), { status: 404 }); return JSON.parse(JSON.stringify(routes[k])); };
    w.bodyKind = g => (g && g.type === 'fellowship' ? 'Fellowship' : 'Group');
    w.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    w.toast = (m) => { w.lastToast = m; }; w.confirmDialog = async () => true;
    w.isElevated = u => ['admin', 'localadmin'].includes(u.role);
    w.pageView = { register() {}, opened() {}, leave() {} }; w.aotcTrail = { shelf: { get: () => null, set() {} } };
    w.requireAuthAndRenderShell = async () => user;
    extra.forEach(f => w.eval(fs.readFileSync(path.join(root, 'public/js', f), 'utf8')));
    w.eval(fs.readFileSync(path.join(root, 'public/js', script), 'utf8'));
    return w;
  };
  const posts = [];
  const convData = { conversation: { id: 5, type: 'group', title: 'Secretaries', memberNames: ['A', 'B'], textOnly: [{ id: 201, name: 'Roster Sec', phone: true }] }, messages: [{ id: 1, fromName: 'Clerk', text: 'Hi', createdAt: new Date().toISOString(), mine: true, sms: { sent: 3, noPhone: 1, failed: 0 } }], canSms: true };
  const w = page('messages.html', 'page-messages.js', { id: 8, name: 'Clerk', role: 'clerk' }, {
    '/messages/users': [{ id: 10, name: 'Choir Sec', sub: '' }],
    '/messages/audiences': [{ key: 'secretaries', label: 'Secretaries', ids: [10], rosterOnly: 2, roster: [{ id: 201, name: 'Roster Sec', where: 'Church Choir', position: 'Secretary', phone: true }, { id: 202, name: 'No phone', where: 'Church Choir', position: 'Secretary', phone: false }] }],
    '/messages/conversations/5': convData, '/messages/conversations': [],
    __post: async (p, body) => { posts.push({ p, body }); if (/\/messages$/.test(p)) return { id: 2, sms: body.sms ? { sent: 3, noPhone: 1, failed: 0 } : null }; return { id: 5 }; },
  }, ['sms-text.js']);
  await sleep(80);
  const d = w.document;
  await w.eval('openConv(5)'); await sleep(30);
  ok(d.getElementById('smsRow').style.display === '', 'the SMS tick shows for someone with the right');
  ok(/\+ 1 by text only/.test(d.getElementById('chatTitle').textContent), 'title says who is text-only');
  ok(/tick SMS to reach them/.test(d.getElementById('smsHint').textContent), 'hint: text-only people need SMS ticked');
  ok(/By SMS to 3 · 1 with no phone/.test(d.getElementById('chatMsgs').textContent), 'a message sent by SMS says so');
  const inp = d.getElementById('msgInput'), tog = d.getElementById('smsToggle'), cnt = d.getElementById('smsCount'), btn = d.getElementById('msgSend');
  tog.checked = true; tog.dispatchEvent(new w.Event('change'));
  inp.value = 'Meeting Tuesday'; inp.dispatchEvent(new w.Event('input'));
  ok(cnt.textContent.startsWith('22/160 · 1 text') && !btn.disabled, 'counter counts the name too: ' + cnt.textContent);
  inp.value = 'x'.repeat(160); inp.dispatchEvent(new w.Event('input'));
  ok(/too long for one text, shorten by 7/.test(cnt.textContent) && cnt.classList.contains('over') && btn.disabled, 'over the limit: red, says by how much, Send disabled');
  inp.value = 'Choir 🙏'; inp.dispatchEvent(new w.Event('input'));
  ok(/\/70/.test(cnt.textContent) && /🙏 makes it a 70-character text/.test(cnt.textContent), 'an emoji: the 70 limit, and it says which character');
  inp.value = 'Meeting Tuesday'; inp.dispatchEvent(new w.Event('input'));
  d.getElementById('chatComposer').dispatchEvent(new w.Event('submit', { cancelable: true })); await sleep(40);
  const sentPost = posts.find(x => /\/messages$/.test(x.p));
  ok(sentPost && sentPost.body.sms === true, 'sends with sms: true');
  ok(!tog.checked, 'the tick clears after sending (texts cost credits)');
  ok(/by SMS to 3/.test(w.lastToast), 'says how many got the text: ' + w.lastToast);
  w.eval("document.getElementById('newGroupBtn').click()");
  ok(d.getElementById('grpTextWrap').style.display === '', 'New group shows the text-only list');
  const sb = d.querySelector('#grpAud input[data-aud="secretaries"]'); sb.checked = true; sb.dispatchEvent(new w.Event('change'));
  ok([...d.querySelectorAll('#grpText input:checked')].length === 2 && /no phone on file/.test(d.getElementById('grpText').textContent), 'ticking Secretaries ticks the text-only secretaries too; no phone is shown');
  d.getElementById('grpTitle').value = 'Secretaries';
  w.eval("document.getElementById('grpCreate').click()"); await sleep(30);
  const g = posts.find(x => x.body && x.body.type === 'group');
  ok(g && g.body.textOnlyIds.sort().join() === '201,202' && g.body.memberIds.join() === '10', 'creates the group with members and text-only people');

  const w2 = page('messages.html', 'page-messages.js', { id: 10, name: 'Choir Sec', role: 'secretary' }, {
    '/messages/users': [], '/messages/audiences': [], '/messages/conversations/5': { ...convData, canSms: false }, '/messages/conversations': [],
  }, ['sms-text.js']);
  await sleep(60); await w2.eval('openConv(5)'); await sleep(30);
  ok(w2.document.getElementById('smsRow').style.display === 'none', 'no SMS tick for someone without the right');

  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
