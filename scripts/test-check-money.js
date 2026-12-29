// Regression test of the money faults found in the check of 29 Dec 2026:
// harvests, pledges, sign-off, the weekly ledger. One block per fault.
//   node scripts/test-check-money.js
// Boots the real app on a throwaway data folder; never touches live records.
const os = require('os'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const APP = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-money-'));
process.env.AOTC_DATA_DIR = DATA;
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.chdir(APP);
const bcrypt = require('bcryptjs');
const { JSDOM } = require('jsdom');
const db = require('../utils/db');
const HP = require('../utils/harvestPlan');
const fw = require('../utils/financeWeekly');
const PASS = 'Password#12345', Y = 2025;
let n = 0, fails = 0;
const ok = (c, m, x) => { n++; if (c) console.log('  PASS ' + m); else { fails++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x)); } };
const head = t => console.log('\n── ' + t);

const hrv = db.insert('committees', { code: 'HRV', name: 'Harvest Committee', type: 'local', special: 'fundraising', active: true, signatories: {} });
db.insert('years', { year: Y, active: true });
const person = (key, role, permissions, entity) => db.insert('users', { name: key, email: `${key}@t.com`, phone: '', role, permissions, entity: entity || { type: 'congregation', id: 0 }, passwordHash: bcrypt.hashSync(PASS, 4), twoFactorEnabled: false, mustChangePassword: false });
person('h', 'secretary', ['fundraising.manage', 'entry.manage'], { type: 'committee', id: hrv.id });
person('clerk', 'accounts', ['fundraising.verify', 'finance.weekly']);
person('t', 'treasurer', ['fundraising.verify', 'fundraising.approve', 'finance.weekly.confirm', 'finance.quarterly']);
person('la', 'localadmin', []);

const lock = (q, on = true) => {
  db.findAll('submissions', s => s.year === Y && s.quarter === q).forEach(s => db.remove('submissions', s.id));
  if (on) db.insert('submissions', { year: Y, quarter: q, entityType: 'committee', entityId: hrv.id, status: 'submitted' });
};

const server = require('../server.js').listen(0, async () => {
  const BASE = `http://127.0.0.1:${server.address().port}/api`, jar = {};
  const call = async (who, method, p, body) => {
    const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', cookie: jar[who] || '' }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
    const json = (r.headers.get('content-type') || '').includes('json');
    return { s: r.status, j: json ? await r.json() : null, buf: json ? null : Buffer.from(await r.arrayBuffer()) };
  };
  const F = '/fundraising';
  const h = (m, p, b) => call('h', m, F + p, b);
  const ev = async (name, o = {}) => { const r = await h('POST', '/events', { name, year: Y, ...o }); if (r.s !== 200) throw new Error(name + ': ' + JSON.stringify(r.j)); return r.j; };
  const plan = o => HP.planFor(Y, o);
  const inPlan = id => plan().events.find(e => e.id === id);
  const entry = (id, date, service = 'joint') => db.findOne('fundraising_entries', e => e.eventId === id && e.date === date && e.service === service);
  const P = (name, amount) => ({ name, contact: '', amount, dueDate: '2025-08-01' });
  const pay = async (id, name) => h('POST', `/ious/${db.findOne('fundraising_ious', i => i.eventId === id && i.name === name && i.status !== 'paid').id}/paid`);
  try {
    for (const w of ['h', 'clerk', 't', 'la']) { const r = await call(w, 'POST', '/auth/login', { email: w + '@t.com', password: PASS }); if (r.s !== 200) throw new Error('login ' + JSON.stringify(r.j)); }

    head('1 · an expense described with a quote; nothing typed runs as script');
    const page = fs.readFileSync(path.join(APP, 'public/js/page-fundraising.js'), 'utf8');
    ok(/onclick="editExp\(\$\{x\.id\}\)"/.test(page) && !/async function editExp[\s\S]{0,200}prompt\(/.test(page), 'Edit passes the id only and opens a window');
    const loose = ['page-fundraising.js', 'page-fundraising-plan.js', 'page-fundraising-sheets.js', 'page-finance-weekly.js']
      .flatMap(f => fs.readFileSync(path.join(APP, 'public/js', f), 'utf8').match(/on(click|change|input)="[^"]*'\$\{(esc\(|date)[^"]*"/g) || []);
    ok(!loose.length, 'no typed text or date is put inside a handler on these pages', loose);

    head('2 · a submitted quarter keeps its harvests');
    const a = await ev('Launch', { date: '2025-03-09', target: 500 });
    const b = await ev('First', { date: '2025-06-15', target: 800 });
    const undated = await ev('Old Harvest'), noMoney = await ev('Forgotten');
    db.insert('fundraising_entries', { eventId: undated.id, eventName: 'Old Harvest', year: Y, date: '2025-02-09', service: 'joint', total: 300, categories: { gratitude: 300 }, status: 'pending' });
    lock(1);
    const before = JSON.stringify(HP.quarterForReport(Y, 1).rows.map(r => [r.name, r.target, r.realised]));
    const refused = async (m, p, body, msg) => { const r = await h(m, p, body); ok(r.s === 423 && /Q1 2025 report has been submitted/.test(r.j.error) && /reopened first/.test(r.j.error), msg, r); };
    await refused('PUT', `/events/${a.id}`, { name: 'Launch 2' }, 'name');
    await refused('PUT', `/events/${a.id}`, { remarks: 'x' }, 'remarks');
    await refused('PUT', `/events/${a.id}`, { target: 1 }, 'target');
    await refused('PUT', `/events/${a.id}`, { cancelled: true }, 'not held');
    await refused('PUT', `/events/${a.id}`, { date: '2025-09-07' }, 'moving out');
    await refused('PUT', `/events/${b.id}`, { date: '2025-03-02' }, 'moving in');
    await refused('PUT', `/events/${noMoney.id}`, { date: '2025-03-02' }, 'an undated one with no money joining it');
    await refused('POST', '/events', { name: 'New', year: Y, date: '2025-01-05' }, 'a new harvest there');
    await refused('PUT', '/schedule', { year: Y, rows: [{ name: 'New', date: '2025-01-05' }] }, 'the same through the schedule');
    await refused('PUT', `/events/${a.id}/realised`, { amount: 100 }, 'a typed total');
    await refused('PUT', `/events/${b.id}/realised`, { amount: 100, date: '2025-03-30' }, 'a typed total dated into it');
    await refused('PUT', `/events/${undated.id}`, { target: 9000 }, 'target of a harvest placed only by its recorded day');
    await refused('DELETE', `/events/${undated.id}`, null, 'taking that one off');
    ok((await h('PUT', `/events/${undated.id}`, { date: '2025-02-09' })).s === 200, 'but it may be given its date in the same quarter');
    ok(JSON.stringify(HP.quarterForReport(Y, 1).rows.map(r => [r.name, r.target, r.realised])) === before, '…and the report still reads the same');
    ok((await h('PUT', '/entries', { eventId: a.id, date: '2025-03-09', service: 'joint', categories: { gratitude: 50 } })).s === 200, 'basket money is not blocked');
    lock(1, false);

    head('3 · pledges that have been paid');
    const c = await ev('Pledges', { date: '2025-05-17' });
    const D = '2025-05-17';
    await h('POST', '/days', { eventId: c.id, date: D, shape: 'joint' });
    let r = await h('PUT', '/sheets/1', { eventId: c.id, date: D, cashCount: { n100: 1 }, ious: [P('Ama', 200), P('Kofi', 50), P('Kofi', 50)], writtenTotal: 400 });
    ok(r.s === 200, 'a sheet with three pledges', r.j);
    await pay(c.id, 'Ama'); await pay(c.id, 'Kofi');
    const bal = e => [e.total, Math.round((e.methods.cash + e.iouTotal) * 100) / 100];
    const open = id => db.findAll('fundraising_ious', i => i.eventId === id && i.status !== 'paid').length;
    r = await h('GET', `/sheets/1?eventId=${c.id}&date=${D}`);
    ok(r.j.breakdown.ious.filter(i => i.paid).length === 2 && r.j.breakdown.ious.length === 3, 'the sheet shows the paid ones, marked', r.j.breakdown.ious);
    r = await h('PUT', '/entries', { eventId: c.id, date: D, service: 'joint', categories: { gratitude: 150 }, catMethods: { gratitude: { cash: 100, cashCount: { n100: 1 }, ious: [{ ...P('Kofi', 50), paid: true }, P('Kofi', 50)] } } });
    ok(r.s === 200 && bal(r.j).join() === '400,400' && open(c.id) === 1, 'a form that left one out still saves; it is counted once on each side, and the unpaid twin stays', r.j.error || bal(r.j));
    r = await h('PUT', '/entries/basket', { eventId: c.id, date: D, service: 'joint', key: 'chairpersons', breakdown: { cash: 10 } });
    ok(r.s === 200 && bal(r.j.entry).join() === '410,410' && open(c.id) === 1, 'saving another basket keeps it so', r.j.entry && bal(r.j.entry));
    r = await h('DELETE', `/sheets/1?eventId=${c.id}&date=${D}`);
    ok(r.s === 400 && /Ama, GHS 200\.00/.test(r.j.error), 'its sheet cannot be removed, and the message names the pledge', r.j);
    r = await h('PUT', '/sheets/1', { eventId: c.id, date: D, replace: true, cashCount: { n100: 1 }, ious: [P('Kofi', 50)], writtenTotal: 150 });
    ok(r.s === 400 && /has been paid/.test(r.j.error), 'nor typed again without it', r.j);
    ok((await h('PUT', '/entries/basket', { eventId: c.id, date: D, service: 'joint', key: 'gratitude', amount: 5 })).s === 400, 'nor its breakdown cleared');
    ok((await h('DELETE', `/entries/${entry(c.id, D).id}`)).s === 400, 'nor the entry deleted');
    ok((await h('POST', '/submit-day', { eventId: c.id, date: D })).s === 200, 'and the day balances and submits');

    head('4 · an administrator changes a confirmed week');
    const S = '2025-05-04', Wk = `/finance-weekly/week/${S}`;
    db.insert('finance_quarterly', { year: Y, quarter: 2, earmarked: {}, almanac: [], source: 'weekly' });
    const tithes = () => db.findOne('finance_quarterly', f => f.year === Y && f.quarter === 2).earmarked.tithes;
    ok((await call('clerk', 'PUT', Wk, { status: 'entered', amounts: { tithes: 1000 } })).s === 200, 'a week is entered');
    ok((await call('t', 'POST', Wk + '/reopen', { reason: 'x' })).s === 409, 'a week not confirmed is not "reopened"');
    await call('t', 'POST', Wk + '/confirm');
    ok(tithes() === 1000, 'confirmed: it counts');
    r = await call('la', 'PUT', Wk, { status: 'entered', amounts: { tithes: 10.005 }, programmes: [{ name: 'Revival', days: [{ date: '2025-05-02', amount: 4000.006 }] }] });
    ok(tithes() === 0, 'the quarter drops the old figure until it is confirmed again', tithes());
    ok(r.j.week.amounts.tithes === 10.01 && r.j.week.programmes[0].days[0].amount === 4000.01, '12 · weekly amounts are kept in whole pesewas', r.j.week.amounts);

    head('5 · correcting the date of a harvest typed as one total');
    const d = await ev('Second', { date: '2025-06-29', target: 100 });
    await h('PUT', `/events/${d.id}/realised`, { amount: 90 });
    r = await h('PUT', `/events/${d.id}`, { date: '2025-07-06' });
    ok(r.s === 200 && inPlan(d.id).days.length === 1 && inPlan(d.id).days[0].date === '2025-07-06' && inPlan(d.id).quarter === 3, 'its recorded day goes with it', inPlan(d.id));
    ok(!db.findOne('fundraising_days', x => x.eventId === d.id && x.date === '2025-06-29'), 'nothing is left on the old date');
    await h('PUT', `/entries`, { eventId: b.id, date: '2025-06-15', service: 'joint', categories: { gratitude: 70 } });
    await h('PUT', `/events/${b.id}`, { date: '2025-08-03' });
    ok(inPlan(b.id).days[0].date === '2025-06-15' && plan().toDo.some(x => /First .*Change the date of the recorded day, or the harvest's date/.test(x)), 'figures by basket stay, and the to-do line says what to do', plan().toDo);
    r = await h('POST', '/days/move', { eventId: b.id, from: '2025-06-15', to: '2025-08-03' });
    ok(r.s === 200 && inPlan(b.id).days[0].date === '2025-08-03', 'the recorded day can be moved', r.j);

    head('6 · verify and approve ask what submit asks');
    const g = await ev('Unbalanced', { date: '2025-05-03' }), at = { eventId: g.id, date: '2025-05-03' };
    await h('PUT', '/entries/basket', { ...at, service: 'joint', key: 'gratitude', amount: 1000 });
    await h('PUT', '/entries/basket', { ...at, service: 'joint', key: 'chairpersons', breakdown: { cash: 400 } });
    for (const [who, step] of [['h', 'submit'], ['clerk', 'verify'], ['t', 'approve']]) {
      r = await call(who, 'POST', `${F}/${step}-day`, at);
      ok(r.s === 400 && /does not reconcile/.test(r.j.error), `${step} refuses`, r.j);
    }
    ok(entry(g.id, '2025-05-03').status === 'pending', 'and the day stays open');
    r = await h('PUT', '/entries', { ...at, date: '2025-05-04', service: 'joint', categories: { gratitude: 100 }, methods: { cash: 99.99 } });
    ok(r.s === 400, '12 · one pesewa short is short', r.j);

    head('7 · two people in the schedule window');
    const m = await ev('Main', { date: '2025-11-16', target: 400 });
    const stamp = db.findById('fundraising_events', m.id).createdAt;
    ok(inPlan(m.id).updatedAt === (db.findById('fundraising_events', m.id).updatedAt || stamp), 'the window gets each harvest\'s stamp');
    const old = inPlan(m.id).updatedAt;
    await new Promise(x => setTimeout(x, 5));
    await h('PUT', '/schedule', { year: Y, rows: [{ id: m.id, name: 'Main', date: '2025-11-16', target: 500, updatedAt: old }] });
    r = await h('PUT', '/schedule', { year: Y, rows: [{ id: m.id, name: 'Main', date: '2025-11-23', target: 400, updatedAt: old }] });
    ok(r.s === 409 && /^Main was changed/.test(r.j.error) && r.j.changed[0].target === 500, 'the second is told which harvest changed', r.j);
    ok(inPlan(m.id).target === 500 && inPlan(m.id).date === '2025-11-16', 'and nothing was overwritten');

    head('8 · dates and amounts');
    const e8 = await ev('Amounts', { date: '2025-10-05' });
    const put = (o, c2) => h('PUT', '/entries', { eventId: e8.id, date: '2025-10-05', service: 'joint', categories: { gratitude: 100 }, ...o, ...(c2 ? { categories: c2 } : {}) });
    ok((await put({ date: 'junk' })).s === 400 && (await put({ date: '2024-10-05' })).s === 400 && (await put({ date: '2025-02-30' })).s === 400, 'a day needs a real date in the year or the next');
    ok((await put({ date: '2026-01-11' })).s === 200, 'money that came in the January after is taken');
    ok((await put({}, { gratitude: -5 })).s === 400 && (await put({}, { gratitude: 'abc' })).s === 400 && (await put({}, { gratitude: 1.005 })).s === 400, 'amounts: figures, 0 or more, two decimals');
    ok((await h('POST', '/days', { eventId: e8.id, date: '2062-05-03', shape: 'joint' })).s === 400, 'nor is a day set up in 2062');
    const X = o => ({ eventId: e8.id, description: "Rev's car", amount: 75, date: '2025-10-06', ...o });
    ok((await h('POST', '/expenses', X({ amount: -50 }))).s === 400 && (await h('POST', '/expenses', X({ date: '31/05/2025' }))).s === 400 && (await h('POST', '/expenses', X({ amount: '' }))).s === 400, 'the same for expenses');
    const odd = db.insert('fundraising_expenses', { eventId: e8.id, eventName: 'Amounts', year: Y, description: 'Odd', amount: 5, date: '31/05/2025' });
    ok((await h('PUT', `/expenses/${odd.id}`, { description: 'Odd', amount: 5, date: '2025-05-31' })).s === 200, 'an old odd one can be put right');
    db.insert('fundraising_entries', { eventId: e8.id, eventName: 'Amounts', year: Y, date: '2062-05-03', service: 'joint', total: 5, categories: { gratitude: 5 }, status: 'pending' });
    ok((await put({ date: '2062-05-03' }, { gratitude: 6 })).s === 200 && (await h('POST', '/days/move', { eventId: e8.id, from: '2062-05-03', to: '2025-10-12' })).s === 200, 'and so can an old odd day');

    head('11 · the day is signed off, not one service');
    const k = await ev('Dual', { date: '2025-05-10' }), kd = { eventId: k.id, date: '2025-05-10' };
    await h('POST', '/days', { ...kd, shape: 'dual' });
    await h('PUT', '/entries', { ...kd, service: '1st', categories: { gratitude: 500 }, methods: { cash: 500 } });
    ok((await call('t', 'POST', F + '/approve-day', kd)).s === 200, 'the Treasurer still verifies and approves in one step');
    ok((await h('PUT', '/entries', { ...kd, service: '2nd', categories: { gratitude: 700 } })).s === 423, 'the other service cannot be added to an approved day');
    ok((await h('POST', '/unconfirm-day', kd)).s === 403, 'the committee cannot unlock it');
    ok((await call('la', 'POST', F + '/unconfirm-day', kd)).s === 200 && entry(k.id, kd.date, '1st').status === 'pending', 'the local administrator can');

    head('12 · the smaller ones');
    const z = await ev('Rained off', { date: '2025-09-07' });
    await h('PUT', `/events/${z.id}`, { cancelled: true });
    await h('PUT', '/entries', { eventId: z.id, date: '2025-09-07', service: 'joint', categories: { gratitude: 20 } });
    ok(db.findById('fundraising_events', z.id).cancelled === false, 'money recorded: no longer "not held"');
    db.insert('fundraising_entries', { eventId: m.id, eventName: 'Main', year: Y, date: '2025-10-19', service: 'joint', total: 10, categories: { gratitude: 10 }, status: 'pending' });
    const early = HP.planFor(Y, { today: '2025-10-20' });
    const row = early.quarters[3].rows.find(x => x.eventId === m.id);
    ok(row.statusText === 'Money received early' && row.pct === null && row.diff === null, 'money before the day is "received early", not a missed target', row);
    ok(early.quarters[3].analysis.concat(early.analysis).every(x => !/Main \(\d+%\)|Main did/.test(x)) && early.quarters[3].analysis.some(x => /GHS 10 has already come in for Main/.test(x)), '…in the analysis too', early.quarters[3].analysis);
    r = await h('GET', `/announcement.pdf?eventId=${c.id}&date=${D}`);
    ok(r.s === 200 && r.buf.slice(0, 4).toString() === '%PDF' && /\['Pledges', 'iouTotal'\]/.test(fs.readFileSync(path.join(APP, 'utils/fundraisingPdf.js'), 'utf8')), 'the announcement has a Pledges column');

    head('The pages');
    const dom = file => new JSDOM(fs.readFileSync(path.join(APP, 'public', file), 'utf8'), { runScripts: 'outside-only', url: 'https://x.test/' + file }).window;
    const w = dom('fundraising.html');
    w.eval(`window.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      window.numVal = v => { const c = String(v || '').replace(/,/g, '').trim(); return c === '' ? null : Number(c); };
      window.toast = () => {}; window.asked = []; window.confirmDialog = async m => { asked.push(m); return false; }; window.fmtDate = d => String(d);
      window.todayInputValue = () => '2025-12-29'; window.sent = []; window.apiAnswer = {}; window.api = async (p, o) => { if (o) sent.push({ p, body: o.body }); if (apiAnswer.fail) throw Object.assign(new Error(apiAnswer.fail.error), { data: apiAnswer.fail }); return {}; };
      window.showActionsMenu = () => {}; window.requireAuthAndRenderShell = () => new Promise(() => {});`);
    w.eval(page.replace('let me, data = null;', 'var me, data = null;') + '\nwindow.load = async () => {};'); w.eval(fs.readFileSync(path.join(APP, 'public/js/page-fundraising-plan.js'), 'utf8'));
    w.ov = (await h('GET', `/overview?year=${Y}`)).j;
    w.eval("me = { id: 1, role: 'admin', permissions: [] }; data = ov;");
    const $ = q => w.document.querySelector(q);
    const T = await ev('Whole', { date: '2025-04-06' });
    await h('PUT', `/events/${T.id}/realised`, { amount: 1234 });
    const jan = await ev('January money');
    await h('PUT', '/entries', { eventId: jan.id, date: '2026-01-11', service: 'joint', categories: { gratitude: 5 } });
    w.ov = (await h('GET', `/overview?year=${Y}`)).j; w.eval('data = ov;');
    $('#eEvent').innerHTML = w.ov.events.map(e => `<option value="${e.id}">x</option>`).join('');
    w.eval(`editDay(${T.id}, '2025-04-06')`);
    ok($('#eTotal').textContent === '1,234.00' && /Total \(not broken down\)/.test($('#catSpecials').textContent), '12 · "Edit totals" shows a total typed as one figure', $('#eTotal').textContent);
    ok(await w.eval(`otherTotalOk(${T.id}, '2025-04-13')`) === false && /already typed as one total for Whole/.test(w.asked[0]) && await w.eval(`otherTotalOk(${T.id}, '2025-04-06')`) === true, '12 · figures on another day than the typed total: asked first');
    w.eval(`editDay(${c.id}, '${D}')`);
    ok(w.document.querySelectorAll('[data-bdiou][data-paid]').length === 2 && w.document.querySelectorAll('[data-bdiou]').length === 3 && $('[data-paid] input').readOnly && /Reconciles/.test($('#recon-s1').textContent) && !/not/.test($('#recon-s1').textContent), '3 · paid pledges are in their basket, read-only, and the form balances', $('#recon-s1').textContent);
    w.eval(`editExp(${odd.id})`);
    ok($('#xOverlay').style.display === 'flex' && $('#xEdDate').min === '2025-01-01', '1 · the expense window opens');
    w.eval("document.getElementById('hvEditBtn').onclick()");
    const hr = id => $(`#hvRows .hv-er[data-id="${id}"]`), f = (id, k2) => hr(id).querySelector(`[data-f="${k2}"]`);
    ok(f(jan.id, 'date').value === '', '10 · a recorded day in next January is not put in the date box');
    f(m.id, 'remarks').value = 'Joint'; w.sent.length = 0;
    w.apiAnswer = { fail: { error: 'Main was changed.', changed: [{ id: m.id, name: 'Main', date: '2025-11-16', target: 777, remarks: '', cancelled: false, updatedAt: 'later' }] } };
    await w.eval("document.getElementById('hvSaveBtn').onclick()");
    ok(w.sent[0].body.rows.length === 1 && w.sent[0].body.rows[0].updatedAt, '7 · only the changed harvest is sent, with its stamp', w.sent[0].body.rows);
    ok(f(m.id, 'remarks').value === 'Joint' && f(m.id, 'target').value === '777', '7 · what was typed is kept, the other person\'s figure is shown', f(m.id, 'target').value);
    w.apiAnswer = {}; await w.eval("document.getElementById('hvSaveBtn').onclick()");
    ok(w.sent[1].body.rows[0].updatedAt === 'later' && w.sent[1].body.rows[0].target === 777, '7 · saving again keeps both', w.sent[1].body.rows);
    ok(/const total = week\.receiptsTotal;/.test(fs.readFileSync(path.join(APP, 'public/js/page-finance-weekly.js'), 'utf8')) && fw.receiptsTotal(db.findOne('finance_weekly', x => x.date === S)).toFixed(2) === '4010.02', '9 · the confirmation shows the week\'s true total');
  } catch (e) { fails++; console.log('  FAIL threw', e.stack); }
  console.log(`\n${n - fails}/${n} passed`);
  server.close(); fs.rmSync(DATA, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
});
