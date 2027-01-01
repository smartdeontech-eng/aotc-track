// Approval of what goes out (Dec 2026, the user: "anything that goes out
// should go through approval … by the Session Clerk or an admin. The other
// messages are automated"). Announcements and chat texts from the Assistant
// Session Clerk or the Reporting Coordinator wait; the Session Clerk's and
// admins' go straight out; nothing is sent before approval; a declined one is
// never sent and the sender is told; automated reminders are untouched.
// Throwaway data in $HOME/sbx.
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
const push = require(path.join(root, 'utils/push'));
const pushed = []; const realSend = push.sendPushToUsers;
push.sendPushToUsers = async (ids, payload) => { pushed.push({ ids: ids.map(Number).sort((a, b) => a - b), payload }); return realSend(ids, payload); };
const texts = []; require(path.join(root, 'utils/sms')).sendSms = async ({ to, message }) => { texts.push({ to, message }); return { ok: true }; };
require(path.join(root, 'utils/mailer')).sendMail = async () => ({});
const { isMessageApprover } = require(path.join(root, 'utils/smsSenders'));

const U = (id, name, role, extra = {}) => ({ id, name, role, email: `u${id}@t.test`, phone: `02440000${id}`, permissions: [], position: '', ...extra });
const USERS = [U(1, 'Admin', 'admin'), U(8, 'Clerk', 'clerk', { permissions: ['approvals.manage'] }), U(9, 'Coord', 'coordinator'),
  U(12, 'Asst Clerk', 'secretary', { phone: '0205550001' }), U(10, 'Choir Sec', 'secretary', { position: 'Secretary', entity: { type: 'group', id: 7 } }),
  U(13, 'Office holder', 'secretary', { phone: '0205550009' })];

(async () => {
  db.writeAll('users', USERS);
  db.writeAll('groups', [{ id: 7, code: 'CC', name: 'Church Choir', active: true }]); db.writeAll('committees', []); db.writeAll('members', []);
  db.writeAll('session_members', [{ id: 1, name: 'Asst Clerk', office: 'assistant_session_clerk', phone: '0205550001', active: true }, { id: 2, name: 'Office holder', office: 'session_clerk', phone: '0205550009', active: true }]);
  ['user_notifications', 'announcements', 'conversations', 'messages', 'conversation_reads', 'activity_logs', 'notifications'].forEach(c => db.writeAll(c, []));

  head('Who approves');
  ok(isMessageApprover(db.findById('users', 1)) && isMessageApprover(db.findById('users', 8)), 'admin and Session Clerk (clerk role) approve');
  ok(isMessageApprover(db.findById('users', 13)), 'the holder of the Session Clerk office on Session Composition approves');
  ok(!isMessageApprover(db.findById('users', 9)) && !isMessageApprover(db.findById('users', 12)) && !isMessageApprover(db.findById('users', 10)), 'the Reporting Coordinator, Assistant Session Clerk and a secretary do not');

  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json());
  app.use('/api/messages', require(path.join(root, 'routes/messages')));
  app.use('/api/announcements', require(path.join(root, 'routes/announcements')));
  app.use('/api/inbox', require(path.join(root, 'routes/inbox')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (who, method, url, body) => { CURRENT = db.findById('users', who); const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

  head('Announcements');
  let r = await call(12, 'POST', '/api/announcements', { title: 'Notice', message: 'Session meets Thursday', sms: true });
  ok(r.status === 200 && r.body.pending && texts.length === 0, 'the Assistant Session Clerk sends to everyone with SMS → waiting, no texts, no announcement push');
  ok(!pushed.some(p => p.payload.kind === 'announcement'), '…nobody has been notified of the announcement yet');
  const ask = pushed.find(p => p.payload.kind === 'approval');
  ok(ask && ask.ids.join() === '1,8,13' && ask.payload.url === '/messages.html?tab=approvals', 'the approvers (admin, Clerk, office holder) are told it is waiting: ' + (ask && ask.ids));
  r = await call(10, 'GET', '/api/announcements');
  ok(!r.body.items.length, 'readers do not see it on the board yet');
  r = await call(12, 'GET', '/api/announcements');
  ok(r.body.items[0] && r.body.items[0].status === 'pending', 'the sender sees it as waiting');
  r = await call(9, 'GET', '/api/announcements/approvals');
  ok(r.status === 403, 'the Coordinator cannot open the approvals');
  r = await call(8, 'GET', '/api/announcements/approvals');
  ok(r.status === 200 && r.body.announcements.length === 1 && r.body.announcements[0].sms, 'the Clerk sees it waiting');
  r = await call(8, 'GET', '/api/messages/unread');
  ok(r.body.approvals === 1, 'the Clerk\'s Messages badge counts 1 waiting');
  r = await call(9, 'POST', `/api/announcements/${1}/approve`);
  ok(r.status === 403, 'the Coordinator cannot approve');
  r = await call(1, 'POST', '/api/announcements/1/approve');
  ok(r.status === 200 && r.body.smsSent === 6 && texts.length === 6, 'an admin approves → out to everyone, 6 texts: ' + JSON.stringify(r.body));
  ok(pushed.some(p => p.payload.title === 'Announcement approved and sent' && p.ids.join() === '12'), 'the sender is told it went out');
  r = await call(1, 'POST', '/api/announcements/1/approve');
  ok(r.status === 409, 'cannot be sent twice');
  r = await call(10, 'GET', '/api/announcements');
  ok(r.body.items.length === 1 && r.body.items[0].status === 'sent', 'now readers see it');

  texts.length = 0;
  r = await call(9, 'POST', '/api/announcements', { title: 'Choir', message: 'Rehearsal', to: ['u:10'], audiences: ['Secretaries'], sms: true });
  const a2 = r.body.id;
  r = await call(8, 'POST', `/api/announcements/${a2}/decline`, { reason: 'Please give the time' });
  ok(r.status === 200 && texts.length === 0, 'the Clerk declines → nothing goes out');
  ok(pushed.some(p => p.payload.title === 'Announcement not approved' && /Please give the time/.test(p.payload.body) && p.ids.join() === '9'), 'the Coordinator is told why');
  r = await call(9, 'GET', '/api/announcements');
  const mine = r.body.items.find(x => x.id === a2);
  ok(mine && mine.status === 'declined' && mine.declineReason === 'Please give the time', 'the sender sees "not approved" with the reason');
  r = await call(10, 'GET', '/api/announcements');
  ok(!r.body.items.some(x => x.id === a2), 'readers never see a declined one');
  r = await call(8, 'POST', `/api/announcements/${a2}/approve`);
  ok(r.status === 409, 'a declined one cannot then be sent');
  r = await call(8, 'POST', '/api/announcements', { title: 'Clerk notice', message: 'Straight out', sms: true });
  ok(r.status === 200 && !r.body.pending && texts.length === 6, "the Session Clerk's own announcement goes straight out");

  head('Chat texts');
  texts.length = 0;
  r = await call(9, 'POST', '/api/messages/conversations', { type: 'dm', userId: 10 });
  const conv = r.body.id;
  r = await call(9, 'POST', `/api/messages/conversations/${conv}/messages`, { text: 'Please call me', sms: true });
  ok(r.status === 200 && r.body.sms.status === 'pending' && texts.length === 0, 'Coordinator: the chat message posts, the text waits');
  r = await call(10, 'GET', `/api/messages/conversations/${conv}`);
  ok(r.body.messages[0].text === 'Please call me', '…the message is in the chat at once');
  r = await call(9, 'GET', `/api/messages/conversations/${conv}`);
  ok(r.body.smsNeedsApproval === true, 'the page knows to say texts need approval');
  r = await call(8, 'GET', '/api/announcements/approvals');
  const pend = r.body.sms[0];
  ok(pend && pend.text === 'Coord: Please call me' && pend.phones === 1, 'the Clerk sees the text waiting, and how many phones: ' + JSON.stringify(pend));
  r = await call(8, 'POST', `/api/announcements/sms/${pend.id}/approve`);
  ok(r.status === 200 && texts.length === 1 && texts[0].to === '0244000010', 'approved → texted');
  r = await call(9, 'GET', `/api/messages/conversations/${conv}`);
  ok(r.body.messages[0].sms.status === 'sent' && r.body.messages[0].sms.decidedByName === 'Clerk', 'the bubble shows sent, approved by the Clerk');
  r = await call(9, 'POST', `/api/messages/conversations/${conv}/messages`, { text: 'Second', sms: true });
  const m2 = r.body.id;
  r = await call(8, 'POST', `/api/announcements/sms/${m2}/decline`, { reason: 'No need' });
  ok(r.status === 200 && texts.length === 1, 'declined → no text');
  r = await call(9, 'GET', `/api/messages/conversations/${conv}`);
  ok(r.body.messages[1].sms.status === 'declined' && r.body.messages[1].text === 'Second', 'declined text: the message stays in the chat, marked not approved');
  r = await call(8, 'POST', `/api/messages/conversations/${conv}/messages`.replace(String(conv), String(conv)), { text: 'x', sms: true });
  ok(r.status === 404, '(the Clerk is not in that chat)');
  r = await call(8, 'POST', '/api/messages/conversations', { type: 'dm', userId: 10 });
  r = await call(8, 'POST', `/api/messages/conversations/${r.body.id}/messages`, { text: 'From the Clerk', sms: true });
  ok(r.body.sms.status === 'sent' && texts.length === 2, "the Session Clerk's own chat text goes straight out");

  head('Inbox');
  r = await call(8, 'GET', '/api/inbox');
  ok(r.body.items.some(x => x.cat === 'action' && /waiting for your approval/.test(x.title)), 'approval requests sit under Needs action');

  head('Automated reminders are untouched');
  const remSrc = fs.readFileSync(path.join(root, 'utils/reminders.js'), 'utf8');
  ok(!/isMessageApprover|pendingAnnouncements|chatSms/.test(remSrc), 'reminders do not pass through approval');
  server.close();

  head('Approvals tab (jsdom)');
  const { JSDOM } = require(path.join(root, 'node_modules/jsdom'));
  const html = fs.readFileSync(path.join(root, 'public/messages.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { url: 'http://localhost/messages.html?tab=approvals', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window; const posts = [];
  const routes = { '/messages/users': [], '/messages/audiences': [], '/messages/conversations': [],
    '/announcements/approvals': { announcements: [{ id: 5, title: 'Notice', message: 'Session Thursday', sentByName: 'Asst Clerk', requestedAt: new Date().toISOString(), everyone: true, audiences: [], people: null, sms: true, email: false }], sms: [{ id: 7, conversation: 'Secretaries', fromName: 'Coord', text: 'Coord: hi', chars: 9, limit: 160, requestedAt: new Date().toISOString(), phones: 4 }] },
    '/announcements': { items: [], canSend: true, canApprove: true, unread: 0, waiting: 2 } };
  w.api = async (pth, o) => { if (o && o.method === 'POST') { posts.push({ pth, body: o.body }); return { people: 30 }; } const k = Object.keys(routes).sort((a, b) => b.length - a.length).find(x => pth.startsWith(x)); return JSON.parse(JSON.stringify(routes[k])); };
  w.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  w.toast = m => { w.lastToast = m; }; w.confirmDialog = async () => true; w.promptDialog = async () => 'Too long';
  w.pageView = { register() {}, opened() {}, leave() {} }; w.aotcTrail = { shelf: { get: () => null, set() {} } };
  w.requireAuthAndRenderShell = async () => ({ id: 8, name: 'Clerk', role: 'clerk' });
  ['sms-text.js', 'page-messages.js', 'page-announcements.js'].forEach(f => w.eval(fs.readFileSync(path.join(root, 'public/js', f), 'utf8')));
  await sleep(80);
  const d = w.document;
  ok(d.getElementById('apTabBtn').style.display === '' && /2/.test(d.getElementById('apCount').textContent), 'the Approvals tab shows for the Clerk, with the count');
  ok(d.getElementById('apPane').style.display === '' && d.querySelectorAll('.ap-item').length === 2, 'deep link opens it: the announcement and the chat text');
  w.eval("document.querySelector('[data-ap=\"approve\"][data-kind=\"ann\"]').click()"); await sleep(30);
  ok(posts.some(x => x.pth === '/announcements/5/approve'), 'Approve & send posts the approval');
  w.eval("document.querySelector('[data-ap=\"decline\"][data-kind=\"sms\"]').click()"); await sleep(30);
  ok(posts.some(x => x.pth === '/announcements/sms/7/decline' && x.body.reason === 'Too long'), 'Decline asks why and sends the reason');

  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
