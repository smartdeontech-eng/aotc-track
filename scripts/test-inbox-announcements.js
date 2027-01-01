// Notifications organised + Messages & Announcements (Dec 2026).
// Server: inbox areas, chat notices cleared when the chat is opened, the bell
// not double-counting chats, announcements kept and shown to the right people,
// only the four may send. Pages (jsdom): the inbox's filters, day groups,
// folded repeats and folded chat messages; the Announcements tab and composer.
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
const pushed = [];
const realSend = push.sendPushToUsers;
push.sendPushToUsers = async (ids, payload) => { pushed.push({ ids, payload }); return realSend(ids, payload); }; // real one writes the inbox; VAPID not set → no device push
const smsMod = require(path.join(root, 'utils/sms')); const texts = []; smsMod.sendSms = async ({ to, message }) => { texts.push({ to, message }); return { ok: true }; };
require(path.join(root, 'utils/mailer')).sendMail = async () => ({});
const { categoryOf } = require(path.join(root, 'routes/inbox'));

const U = (id, name, role, extra = {}) => ({ id, name, role, email: `u${id}@t.test`, phone: `02440000${id}`, permissions: [], position: '', ...extra });
const USERS = [U(1, 'Admin', 'admin'), U(8, 'Clerk', 'clerk', { permissions: ['approvals.manage'] }), U(9, 'Coord', 'coordinator'),
  U(10, 'Choir Sec', 'secretary', { position: 'Secretary', entity: { type: 'group', id: 7 } }), U(11, 'WF Chair', 'secretary', { position: 'Chairperson', entity: { type: 'group', id: 6 } })];

(async () => {
  db.writeAll('users', USERS);
  db.writeAll('groups', [{ id: 6, code: 'WF', name: "Women's Fellowship", active: true }, { id: 7, code: 'CC', name: 'Church Choir', active: true }]);
  db.writeAll('committees', []); db.writeAll('members', []); db.writeAll('session_members', []);
  ['user_notifications', 'announcements', 'conversations', 'messages', 'conversation_reads', 'activity_logs', 'notifications'].forEach(c => db.writeAll(c, []));

  head('Areas');
  const cases = [[{ url: '/messages.html?c=4' }, 'message'], [{ kind: 'announcement', url: '/x' }, 'announcement'], [{ url: '/attendance.html' }, 'attendance'],
    [{ url: '/unlocks.html' }, 'action'], [{ url: '/finance-weekly.html' }, 'money'], [{ url: '/marriage.html' }, 'pastoral'], [{ url: '/session-matters.html' }, 'meetings'],
    [{ url: '/', title: 'Quarter-end: Q4 report due' }, 'reports'], [{ url: '/', title: 'Meeting tomorrow' }, 'meetings'], [{ url: '/', title: 'Reopen request' }, 'action'], [{ url: '/', title: 'Hello' }, 'other']];
  ok(cases.every(([x, c]) => categoryOf(x) === c), 'every notice falls in its area: ' + cases.filter(([x, c]) => categoryOf(x) !== c).map(([x]) => JSON.stringify(x)).join(' '));

  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json());
  app.use('/api/inbox', require(path.join(root, 'routes/inbox')));
  app.use('/api/messages', require(path.join(root, 'routes/messages')));
  app.use('/api/announcements', require(path.join(root, 'routes/announcements')));
  app.use('/api/push', require(path.join(root, 'routes/push')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (who, method, url, body) => { CURRENT = db.findById('users', who); const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

  head('Chat notices');
  let r = await call(8, 'POST', '/api/messages/conversations', { type: 'dm', userId: 10 });
  const conv = r.body.id;
  await call(8, 'POST', `/api/messages/conversations/${conv}/messages`, { text: 'Hello Choir' });
  await call(8, 'POST', `/api/messages/conversations/${conv}/messages`, { text: 'Again' });
  r = await call(10, 'GET', '/api/inbox');
  ok(r.body.items.filter(x => x.cat === 'message' && !x.readAt).length === 2, 'two chat messages land in the inbox as "message"');
  const src = fs.readFileSync(path.join(root, 'routes/auth.js'), 'utf8');
  ok(/n\.kind !== 'message'/.test(src), 'the bell count leaves chat messages out (Messages counts them)');
  r = await call(10, 'GET', '/api/messages/unread');
  ok(r.body.chats === 2 && r.body.count === 2, 'Messages badge: 2 chats');
  await call(10, 'GET', `/api/messages/conversations/${conv}`);
  r = await call(10, 'GET', '/api/inbox');
  ok(r.body.items.filter(x => x.cat === 'message' && !x.readAt).length === 0, 'opening the chat clears its inbox notices too');

  head('Announcements');
  r = await call(10, 'POST', '/api/announcements', { title: 'x', message: 'y' });
  ok(r.status === 403, 'a secretary cannot send');
  r = await call(9, 'POST', '/api/announcements', { title: 'Choir rehearsal', message: 'Friday 6:30 pm', to: ['u:10'], audiences: ['Secretaries'], sms: true });
  ok(r.status === 200 && r.body.pending === true && texts.length === 0, 'the Reporting Coordinator can send to a group — it waits for approval, nothing out yet: ' + JSON.stringify(r.body));
  const a1 = r.body.id;
  r = await call(8, 'POST', `/api/announcements/${a1}/approve`);
  ok(r.status === 200 && r.body.people === 1 && r.body.smsSent === 1, 'the Session Clerk approves: it goes out, with SMS: ' + JSON.stringify(r.body));
  ok(texts.length === 1 && texts[0].message === 'Choir rehearsal: Friday 6:30 pm', 'one text, "<title>: <message>"');
  const p = pushed.filter(x => x.payload.kind === 'announcement').slice(-1)[0].payload;
  ok(p.kind === 'announcement' && p.url === `/messages.html?tab=announcements&a=${a1}` && /📣/.test(p.title), 'the notice opens the announcement on the board');
  r = await call(8, 'POST', '/api/announcements', { title: 'All', message: 'Harvest this Sunday' });
  ok(r.status === 200 && r.body.people === 5, 'the Session Clerk can send to everyone (5 accounts)');
  r = await call(10, 'GET', '/api/announcements');
  ok(r.body.items.map(x => x.title).join() === 'All,Choir rehearsal' && r.body.canSend === false && r.body.items[0].counts === undefined, 'Choir Sec sees both (sent to them), no counts, cannot send');
  ok(r.body.unread === 2, '…2 unread');
  r = await call(11, 'GET', '/api/announcements');
  ok(r.body.items.map(x => x.title).join() === 'All', 'WF Chair sees only the one sent to everyone');
  r = await call(1, 'GET', '/api/announcements');
  ok(r.body.canSend && r.body.items.length === 2 && r.body.items[1].counts.smsSent === 1 && r.body.items[1].audiences.join() === 'Secretaries', 'the admin sees every announcement with who it went to and how many it reached');
  r = await call(10, 'GET', '/api/messages/unread');
  ok(r.body.announcements === 2 && r.body.count === 2, 'the Messages & Announcements badge counts unread announcements');
  r = await call(10, 'GET', '/api/inbox');
  ok(r.body.items.filter(x => x.cat === 'announcement').length === 2, 'announcements are in the inbox under Announcements');
  await call(10, 'POST', '/api/announcements/read');
  r = await call(10, 'GET', '/api/announcements');
  ok(r.body.unread === 0, 'opening the board marks them read');
  r = await call(1, 'POST', '/api/push/broadcast', { title: 'Old page', message: 'still works' });
  ok(r.status === 200 && db.findAll('announcements').length === 3, 'the old /push/broadcast still works and is kept on the board');
  server.close();

  head('Notifications page (jsdom)');
  const { JSDOM } = require(path.join(root, 'node_modules/jsdom'));
  const page = (file, scripts, user, routes) => {
    const html = fs.readFileSync(path.join(root, 'public', file), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
    const dom = new JSDOM(html, { url: 'http://localhost/' + file + (routes.__qs || ''), runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    w.posts = [];
    w.api = async (pth, o) => { if (o && o.method === 'POST') { w.posts.push({ pth, body: o.body }); return routes.__post ? routes.__post(pth, o.body) : { ok: true }; } const k = Object.keys(routes).filter(x => !x.startsWith('__')).sort((a, b) => b.length - a.length).find(x => pth.startsWith(x)); if (!k) throw Object.assign(new Error('no route ' + pth), { status: 404 }); return JSON.parse(JSON.stringify(routes[k])); };
    w.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    w.toast = m => { w.lastToast = m; }; w.confirmDialog = async () => true;
    w.isElevated = u => ['admin', 'localadmin'].includes(u.role);
    w.pageView = { register() {}, opened() {}, leave() {} }; w.aotcTrail = { shelf: { get: () => null, set() {} } };
    w.requireAuthAndRenderShell = async () => user;
    scripts.forEach(f => w.eval(fs.readFileSync(path.join(root, 'public/js', f), 'utf8')));
    return w;
  };
  const now = Date.now(), H = 3600e3, D = 24 * H;
  const iso = ms => new Date(now - ms).toISOString();
  const items = [
    { id: 1, title: 'Sunday attendance outstanding', body: 'JY not in', url: '/attendance.html', cat: 'attendance', readAt: null, createdAt: iso(1 * 60e3) },
    { id: 2, title: 'Sunday attendance outstanding', body: 'JY not in (4pm)', url: '/attendance.html', cat: 'attendance', readAt: null, createdAt: iso(2 * 60e3) },
    { id: 3, title: 'Sunday attendance outstanding', body: 'JY not in (1pm)', url: '/attendance.html', cat: 'attendance', readAt: null, createdAt: iso(3 * 60e3) },
    { id: 4, title: 'Reopen request', body: 'Choir asks to reopen Q4', url: '/unlocks.html', cat: 'action', readAt: null, createdAt: iso(5 * 60e3) },
    { id: 5, title: 'Clerk', body: 'Hello', url: '/messages.html?c=4', cat: 'message', readAt: null, createdAt: iso(6 * 60e3) },
    { id: 6, title: 'Clerk', body: 'Again', url: '/messages.html?c=4', cat: 'message', readAt: null, createdAt: iso(7 * 60e3) },
    { id: 7, title: 'Harvest approved', body: 'Day locked', url: '/fundraising.html', cat: 'money', readAt: iso(D), createdAt: iso(D + H) },
    { id: 8, title: 'Old thing', body: 'x', url: '/', cat: 'other', readAt: iso(10 * D), createdAt: iso(10 * D) },
  ];
  const w = page('notifications.html', ['page-notifications.js'], { id: 10, role: 'secretary' }, { '/inbox': { items, unread: 6 } });
  await sleep(60);
  const d = w.document;
  const chips = [...d.querySelectorAll('.nf-chip')].map(c => c.textContent.replace(/\s+/g, ' ').trim());
  ok(chips[0] === 'All 4' && chips.some(c => /^👥 Attendance 3$/.test(c)) && chips.some(c => /Needs action 1/.test(c)) && chips.some(c => /Money/.test(c)) && chips.some(c => /Chat messages 2/.test(c)), 'filter chips with unread counts, only areas that have something: ' + chips.join(' | '));
  ok(!chips.some(c => /Letters|Marriages/.test(c)), 'empty areas are not shown');
  const days = [...d.querySelectorAll('.nf-day')].map(x => x.textContent);
  ok(days.join() === 'Today,Yesterday,Older', 'grouped by day: ' + days);
  const rows = [...d.querySelectorAll('.nf-row')];
  ok(rows.length === 4, 'All shows 4 lines: attendance ×3 folded into one, the request, harvest, old (chat messages left out)');
  ok(/×3/.test(rows[0].textContent) && rows[0].dataset.ids === '1,2,3', 'the three reminders are one line ×3');
  ok(/2 new chat messages/.test(d.getElementById('nfMsgs').textContent), 'chat messages folded into one line that opens Messages');
  w.eval("document.querySelector('[data-expand]').click()"); await sleep(10);
  ok(/JY not in \(4pm\)/.test(d.getElementById('notifList').textContent), '"Show all 3" lists the folded ones');
  w.eval("document.querySelector('[data-filter=\"attendance\"]').click()"); await sleep(10);
  ok(d.querySelectorAll('.nf-row').length === 1 && d.getElementById('markAllBtn').textContent === 'Mark these read', 'the Attendance filter shows only attendance; button says "Mark these read"');
  w.eval("document.getElementById('markAllBtn').click()"); await sleep(10);
  ok(w.posts.some(x => x.pth === '/inbox/read' && x.body.ids && x.body.ids.sort().join() === '1,2,3'), 'marks only what the filter shows');
  ok(w.localStorage.getItem('aotc.nfFilter') === 'attendance', 'the filter is remembered');
  ok(!d.getElementById('bcCard') && !d.getElementById('bcSendBtn'), 'no announcement box on Notifications any more');

  head('Messages & Announcements page (jsdom)');
  const board = { items: [{ id: 2, title: 'All', message: 'Harvest this Sunday', sentAt: iso(H), sentByName: 'Clerk', status: 'sent', everyone: true, audiences: [], sms: false, email: false, counts: { people: 5, smsSent: 0, mailSent: 0, unreached: 0 } },
    { id: 1, title: 'Choir rehearsal', message: 'Friday', sentAt: iso(2 * H), sentByName: 'Coord', status: 'sent', decidedByName: 'Clerk', everyone: false, audiences: ['Secretaries'], sms: true, email: false, counts: { people: 1, smsSent: 1, mailSent: 0, unreached: 0 } }], canSend: true, unread: 1 };
  const w2 = page('messages.html', ['sms-text.js', 'page-messages.js', 'page-announcements.js'], { id: 9, name: 'Coord', role: 'coordinator' }, {
    __qs: '?tab=announcements&a=1',
    '/messages/users': [], '/messages/audiences': [], '/messages/conversations': [],
    '/announcements/audiences': [{ key: 'secretaries', label: 'Secretaries', people: [{ key: 'u:10', name: 'Choir Sec', account: true, position: 'Secretary', where: 'Church Choir' }] }],
    '/announcements': board,
    __post: async (pth, body) => pth === '/announcements' ? { id: 3, people: body.to ? body.to.length : 5, smsSent: 0, mailSent: 0, unreached: 0 } : { ok: true },
  });
  await sleep(80);
  const d2 = w2.document;
  ok(d2.querySelector('h1').textContent === 'Messages & Announcements', 'page is "Messages & Announcements"');
  ok(d2.getElementById('anPane').style.display === '' && d2.getElementById('chat').style.display === 'none', 'the deep link opens the Announcements tab');
  ok(d2.querySelectorAll('.an-card').length === 2 && /To: Secretaries · 1 person · 1 by SMS/.test(d2.getElementById('an-1').textContent), 'board lists them; a sender sees who it went to and the reach');
  ok(d2.getElementById('an-1').classList.contains('flash'), 'the linked announcement is highlighted');
  ok(w2.posts.some(x => x.pth === '/announcements/read'), 'viewing marks them read');
  ok(d2.getElementById('newAnBtn').style.display === '', '"New announcement" for a sender');
  w2.eval("document.getElementById('newAnBtn').click()"); await sleep(30);
  ok(d2.getElementById('anOverlay').style.display === 'flex', 'composer opens');
  d2.getElementById('bcToPick').checked = true; d2.getElementById('bcToPick').dispatchEvent(new w2.Event('change'));
  const sb = d2.querySelector('#bcAud input[data-aud="secretaries"]'); sb.checked = true; sb.dispatchEvent(new w2.Event('change', { bubbles: true }));
  d2.getElementById('bcTitle').value = 'Notice'; d2.getElementById('bcMessage').value = 'x'.repeat(160);
  d2.getElementById('bcSms').checked = true; d2.getElementById('bcSms').dispatchEvent(new w2.Event('change'));
  ok(d2.getElementById('bcSendBtn').disabled && /too long for one text/.test(d2.getElementById('bcSmsCount').textContent), 'SMS over one text: Send off, counter says so');
  d2.getElementById('bcMessage').value = 'Meeting Tuesday'; d2.getElementById('bcMessage').dispatchEvent(new w2.Event('input'));
  w2.eval("document.getElementById('bcSendBtn').click()"); await sleep(40);
  const sentA = w2.posts.find(x => x.pth === '/announcements');
  ok(sentA && sentA.body.to.join() === 'u:10' && sentA.body.audiences.join() === 'Secretaries' && sentA.body.sms === true, 'sends to the ticked people with the group names: ' + JSON.stringify(sentA && sentA.body));
  w2.eval("document.querySelector('.ma-tabs [data-tab=\"chats\"]').click()"); await sleep(10);
  ok(d2.getElementById('chat').style.display === '' && d2.getElementById('anPane').style.display === 'none' && d2.getElementById('chatBtns').style.display === 'flex', 'Chats tab brings the chats and their buttons back');
  const w3 = page('messages.html', ['sms-text.js', 'page-messages.js', 'page-announcements.js'], { id: 10, name: 'Choir Sec', role: 'secretary' }, {
    __qs: '?tab=announcements', '/messages/users': [], '/messages/audiences': [], '/messages/conversations': [], '/announcements': { ...board, canSend: false, items: board.items.map(({ counts, ...x }) => x) },
  });
  await sleep(80);
  ok(w3.document.getElementById('newAnBtn').style.display === 'none' && !/To:/.test(w3.document.getElementById('anList').textContent), 'a secretary reads the board but cannot send, and sees no reach figures');

  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
