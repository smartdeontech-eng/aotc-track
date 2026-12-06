// Message / announcement audiences (Dec 2026): tick Secretaries, Assistant
// secretaries, Chairpersons & Presidents, Coordinators… Server (utils/audiences,
// GET /messages/audiences, GET /push/audiences, POST /push/broadcast with `to`)
// and the client (Messages → New group, Notifications → announcement) in jsdom.
// Throwaway data in $HOME/sbx.
process.env.AOTC_DATA_DIR = process.env.HOME + '/sbx';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(48);
const path = require('path'), fs = require('fs'); const root = process.env.HOME + '/mnt/aotc-track';
let fail = 0, n = 0; const ok = (c, m) => { n++; console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fail++; };
const head = t => console.log('\n── ' + t);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const authPath = require.resolve(path.join(root, 'middleware/auth')); const realAuth = require(authPath);
let CURRENT = null;
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { ...realAuth, requireAuth: (q, _r, nx) => { q.user = CURRENT; nx(); } } };
const db = require(path.join(root, 'utils/db'));
const sent = { push: [], sms: [], mail: [] };
const push = require(path.join(root, 'utils/push'));
push.sendPushToUsers = async (ids, payload) => { sent.push.push({ ids: [...ids].map(Number).sort((a, b) => a - b), payload }); return { sent: ids.length }; };
const sms = require(path.join(root, 'utils/sms')); sms.sendSms = async ({ to }) => { sent.sms.push(to); return { ok: true }; };
const mailer = require(path.join(root, 'utils/mailer')); mailer.sendMail = async ({ to }) => { sent.mail.push(to); return {}; };
const A = require(path.join(root, 'utils/audiences'));

const U = (id, name, role, position, extra = {}) => ({ id, name, role, position, email: `u${id}@t.test`, phone: `02440000${String(id).padStart(2, '0')}`, permissions: [], ...extra });
const USERS = [
  U(1, 'Admin', 'admin', ''),
  U(10, 'Choir Secretary', 'secretary', 'Secretary', { entity: { type: 'group', id: 7 } }),
  U(11, 'YPG Sec (no position)', 'secretary', '', { entity: { type: 'group', id: 3 } }),
  U(12, 'Men Asst Sec', 'secretary', 'Assistant Secretary', { entity: { type: 'group', id: 5 } }),
  U(13, 'ME Chair', 'secretary', 'Chairperson', { entity: { type: 'committee', id: 1 } }),
  U(14, 'Reporting Coord', 'coordinator', ''),
  U(15, 'Choir sec workspace', 'secretary', 'Secretary', { linkedTo: 13, entity: { type: 'group', id: 7 } }), // ME Chair also Choir secretary
  U(16, 'Switched off sec', 'secretary', 'Secretary', { disabled: true }),
  U(17, 'Old group sec', 'secretary', 'Secretary', { entity: { type: 'group', id: 99 } }),
];
const MEMBERS = [
  { id: 101, name: 'Choir Secretary', email: 'U10@t.test', phone: '', entityType: 'group', entityId: 7, position: 'Secretary' }, // same person as account 10
  { id: 102, name: 'Women President', email: '', phone: '0207000102', entityType: 'group', entityId: 6, position: 'President' },
  { id: 103, name: 'CS Coordinator', email: 'cs@t.test', phone: '', entityType: 'group', entityId: 1, position: 'Coordinator' },
  { id: 104, name: 'YPG Asst Sec', email: '', phone: '+233 24 400 0012', entityType: 'group', entityId: 3, position: 'Asst. Secretary' }, // phone = account 12
  { id: 105, name: 'A member', email: '', phone: '0200000105', entityType: 'group', entityId: 6, position: 'Member' },
  { id: 106, name: 'Archived group chair', email: '', phone: '0200000106', entityType: 'group', entityId: 99, position: 'Chairperson' },
  { id: 107, name: 'No contacts sec', email: '', phone: '', entityType: 'committee', entityId: 1, position: 'Secretary' },
];

(async () => {
  db.writeAll('users', USERS); db.writeAll('members', MEMBERS);
  db.writeAll('committees', [{ id: 1, code: 'ME', name: 'Mission and Evangelism', active: true }]);
  db.writeAll('groups', [1, 3, 5, 6, 7].map(id => ({ id, code: 'G' + id, name: ({ 1: "Children's Service", 3: 'YPG', 5: "Men's Fellowship", 6: "Women's Fellowship", 7: 'Church Choir' })[id], active: true })).concat([{ id: 99, code: 'OLD', name: 'Old group', active: false }]));
  db.writeAll('activity_logs', []); db.writeAll('notifications', []);

  head('Who falls into which group');
  const list = A.audienceList();
  const keysOf = k => ((list.find(a => a.key === k) || { people: [] }).people.map(p => p.key)).sort();
  ok(keysOf('secretaries').join() === 'm:107,u:10,u:11,u:13', 'Secretaries: Choir sec (account + roster = once), YPG sec with no position (secretary login), ME Chair via the Choir workspace, roster sec without contacts: ' + keysOf('secretaries'));
  ok(!keysOf('secretaries').includes('u:15') && !keysOf('secretaries').includes('u:16') && !keysOf('secretaries').includes('u:17'), 'workspace folds into its main account; switched-off and archived-group accounts left out');
  ok(keysOf('assistants').join() === 'u:12', 'Assistant secretaries: Men Asst Sec, and the YPG roster "Asst. Secretary" is the same person (phone matches) — once');
  ok(keysOf('chairs').join() === 'm:102,u:13', 'Chairpersons & Presidents: ME Chair (account), Women President (roster) — archived group chair left out');
  ok(keysOf('coordinators').join() === 'm:103', 'Coordinators: CS Coordinator (roster). The Reporting Coordinator login with no position is not a group coordinator');
  ok(!list.some(a => a.people.some(p => p.key === 'm:105')), 'plain Members are in no group');
  const chair = list.find(a => a.key === 'chairs').people.find(p => p.key === 'u:13');
  ok(/Mission and Evangelism/.test(chair.where) && /Church Choir/.test(chair.where), 'a person shows every body they serve: ' + chair.where);

  head('APIs');
  const express = require(path.join(root, 'node_modules/express'));
  const app = express(); app.use(express.json());
  app.use('/api/messages', require(path.join(root, 'routes/messages')));
  app.use('/api/push', require(path.join(root, 'routes/push')));
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (who, method, url, body) => { CURRENT = db.findById('users', who); const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  let r = await call(10, 'GET', '/api/messages/audiences');
  const ms = r.body.find(a => a.key === 'secretaries');
  ok(r.status === 200 && ms && ms.ids.sort().join() === '11,13' && ms.rosterOnly === 1, 'messages: Secretaries for user 10 = accounts 11 and 13 (not themself), 1 roster-only: ' + JSON.stringify(ms));
  ok(!r.body.some(a => a.key === 'coordinators' && a.ids.length), 'messages: Coordinators has no accounts (roster only)');
  r = await call(10, 'GET', '/api/push/audiences');
  ok(r.status === 403, 'push audiences: admin only');
  r = await call(1, 'GET', '/api/push/audiences');
  ok(r.status === 200 && r.body.length >= 4, 'push audiences for an admin');

  sent.push = []; sent.sms = []; sent.mail = [];
  r = await call(1, 'POST', '/api/push/broadcast', { title: 'Meeting', message: 'Secretaries meet Tuesday', sms: true, to: ['u:10', 'u:13', 'm:102', 'm:107', 'm:105', 'u:16', 'u:999'] });
  ok(r.status === 200 && r.body.targeted && r.body.people === 4, 'targeted broadcast keeps only people the groups offer (drops plain member, switched-off, unknown): ' + JSON.stringify(r.body));
  ok(sent.push.length === 1 && sent.push[0].ids.join() === '10,13', 'push only to the two accounts');
  ok(sent.sms.length === 3 && sent.sms.includes('0207000102'), 'SMS to the two accounts + the roster President (the roster sec has no phone): ' + sent.sms);
  ok(r.body.unreached === 1, 'reports 1 without a login it could not reach');
  ok(sent.mail.length === 0, 'no email unless ticked');
  sent.push = [];
  r = await call(1, 'POST', '/api/push/broadcast', { title: 'All', message: 'Everyone' });
  ok(r.status === 200 && !r.body.targeted && sent.push[0].ids.length === USERS.length, 'without `to`, still goes to every account as before');
  r = await call(1, 'POST', '/api/push/broadcast', { message: 'x', to: [] });
  ok(r.status === 400, 'empty pick refused');
  r = await call(10, 'POST', '/api/push/broadcast', { message: 'x', to: ['u:13'] });
  ok(r.status === 403, 'non-admin cannot send announcements');
  server.close();

  head('Messages → New group, in jsdom');
  const { JSDOM } = require(path.join(root, 'node_modules/jsdom'));
  const page = (file, script, user, routes) => {
    const html = fs.readFileSync(path.join(root, 'public', file), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
    const dom = new JSDOM(html, { url: 'http://localhost/' + file, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    w.api = async (p) => { const k = Object.keys(routes).find(x => p.startsWith(x)); if (!k) throw Object.assign(new Error('no route ' + p), { status: 404 }); return JSON.parse(JSON.stringify(routes[k])); };
    w.esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    w.toast = () => {}; w.confirmDialog = async () => true;
    w.isElevated = u => ['admin', 'localadmin'].includes(u.role);
    w.requireAuthAndRenderShell = async () => user;
    w.eval(fs.readFileSync(path.join(root, 'public/js', script), 'utf8'));
    return w;
  };
  const w = page('messages.html', 'page-messages.js', { id: 1, role: 'admin' }, {
    '/messages/users': [11, 12, 13, 20].map(id => ({ id, name: 'P' + id, sub: '' })),
    '/messages/audiences': [{ key: 'secretaries', label: 'Secretaries', ids: [11, 13], rosterOnly: 1 }, { key: 'chairs', label: 'Chairpersons & Presidents', ids: [13], rosterOnly: 1 }, { key: 'coordinators', label: 'Coordinators', ids: [], rosterOnly: 1 }],
    '/messages/conversations': [],
  });
  await sleep(80);
  const d = w.document;
  w.eval("document.getElementById('newGroupBtn').click()");
  const box = k => d.querySelector(`#grpAud input[data-aud="${k}"]`);
  const ticked = () => [...d.querySelectorAll('#grpPeople input:checked')].map(c => Number(c.value)).sort((a, b) => a - b).join();
  ok(d.getElementById('grpAudWrap').style.display === '' && !!box('secretaries'), 'quick picks shown');
  ok(box('coordinators').disabled, 'a group with nobody who has a login cannot be ticked');
  box('secretaries').checked = true; box('secretaries').dispatchEvent(new w.Event('change'));
  ok(ticked() === '11,13', 'ticking Secretaries ticks 11 and 13');
  ok(d.getElementById('grpTitle').value === 'Secretaries', 'group name filled in');
  box('chairs').checked = true; box('chairs').dispatchEvent(new w.Event('change'));
  ok(ticked() === '11,13' && d.getElementById('grpTitle').value === 'Secretaries + Chairpersons & Presidents', 'adding Chairpersons: 13 already in; name updated');
  box('secretaries').checked = false; box('secretaries').dispatchEvent(new w.Event('change'));
  ok(ticked() === '13', 'unticking Secretaries keeps 13 (still a chairperson), drops 11');
  ok(/\(1 ticked\)/.test(d.getElementById('grpCount').textContent), 'count shown');
  ok(/no login/.test(d.getElementById('grpAudNote').textContent), 'note about roster officers without a login');

  head('Notifications → announcement, in jsdom');
  const posted = [];
  const w2 = page('notifications.html', 'page-notifications.js', { id: 1, role: 'admin' }, {
    '/push/audiences': [{ key: 'secretaries', label: 'Secretaries', people: [{ key: 'u:10', name: 'Choir Secretary', account: true, position: 'Secretary', where: 'Church Choir' }, { key: 'm:107', name: 'No contacts sec', account: false, position: 'Secretary', where: 'ME' }] },
      { key: 'chairs', label: 'Chairpersons & Presidents', people: [{ key: 'u:13', name: 'ME Chair', account: true, position: 'Chairperson', where: 'ME' }] }],
    '/inbox': { items: [], unread: 0 }, '/push': {},
  });
  const origApi = w2.api; w2.api = async (p, o) => { if (p === '/push/broadcast') { posted.push(o.body); return { targeted: true, people: o.body.to.length, pushSent: 1, smsSent: 0, mailSent: 0, unreached: 0 }; } return origApi(p, o).catch(() => []); };
  await sleep(120);
  const d2 = w2.document;
  ok(d2.getElementById('bcCard').style.display === '', 'announcement card shown to admin');
  d2.getElementById('bcToPick').checked = true; d2.getElementById('bcToPick').dispatchEvent(new w2.Event('change'));
  ok(d2.getElementById('bcPick').style.display === '', '"Only the groups I tick" shows the picks');
  const sb = d2.querySelector('#bcAud input[data-aud="secretaries"]'); sb.checked = true; sb.dispatchEvent(new w2.Event('change', { bubbles: true }));
  const pk = () => [...d2.querySelectorAll('#bcPeople input:checked')].map(c => c.dataset.key).sort().join();
  ok(pk() === 'm:107,u:10', 'ticking Secretaries lists and ticks both');
  ok(/no login/.test(d2.getElementById('bcPeople').textContent) && /no login/.test(d2.getElementById('bcRosterNote').textContent), 'roster-only person marked, note shown');
  const m107 = d2.querySelector('#bcPeople input[data-key="m:107"]'); m107.checked = false; m107.dispatchEvent(new w2.Event('change', { bubbles: true }));
  const cb = d2.querySelector('#bcAud input[data-aud="chairs"]'); cb.checked = true; cb.dispatchEvent(new w2.Event('change', { bubbles: true }));
  ok(pk() === 'u:10,u:13', 'an unticked person stays unticked when another group is added');
  d2.getElementById('bcMessage').value = 'Hello';
  w2.eval("document.getElementById('bcSendBtn').click()"); await sleep(50);
  ok(posted.length === 1 && posted[0].to.sort().join() === 'u:10,u:13', 'sends only the ticked people: ' + JSON.stringify(posted[0] && posted[0].to));

  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
