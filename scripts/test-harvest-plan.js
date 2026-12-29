// Self-contained test of the harvest schedule, quarter goals and analysis
// (29 Dec 2026): node scripts/test-harvest-plan.js
// Boots the real app on a throwaway data directory; never touches live records.
const os = require('os'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const APP = path.join(__dirname, '..');
process.env.AOTC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aotc-hplan-'));
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.chdir(APP);
const bcrypt = require('bcryptjs');
const db = require('../utils/db');
const HP = require('../utils/harvestPlan');
const { assemble } = require('../utils/reportData');
const { assembleConference } = require('../utils/conferenceData');
const PASS = 'Password#12345', Y = 2025;
let n = 0, fails = 0;
const ok = (c, m, x) => { n++; if (c) console.log('ok  :', m); else { fails++; console.log('FAIL:', m, x === undefined ? '' : JSON.stringify(x)); } };

const hrv = db.insert('committees', { code: 'HRV', name: 'Harvest Committee', type: 'local', special: 'fundraising', active: true, signatories: {} });
const wel = db.insert('committees', { code: 'Wel', name: 'Welfare', active: true, signatories: {} });
db.insert('years', { year: Y, active: true });
db.insert('goals', { year: Y, code: 'SO-2.2', description: 'Chapel', ownerType: 'committee', ownerCode: 'HRV', kpis: [{ description: 'Completion', unit: '%', target: 75 }] });
db.insert('goals', { year: Y, code: 'T-HRV-01', description: 'Plan the Annual Harvest', ownerType: 'committee', ownerCode: 'HRV', kpis: [] });
db.insert('goals', { year: Y, code: 'T-HRV-03', description: 'Render account', ownerType: 'committee', ownerCode: 'HRV', kpis: [] });
const person = (name, email, permissions, entity) => db.insert('users', { name, email, phone: '', role: 'secretary', permissions, entity, passwordHash: bcrypt.hashSync(PASS, 4), twoFactorEnabled: false, mustChangePassword: false });
person('Harvest Sec', 'h@t.com', ['fundraising.manage', 'entry.manage', 'reports.generate'], { type: 'committee', id: hrv.id });
person('Welfare Sec', 'w@t.com', ['entry.manage', 'reports.generate'], { type: 'committee', id: wel.id });
person('Treasurer', 't@t.com', ['fundraising.verify', 'fundraising.approve'], { type: 'congregation', id: 0 });

const server = require('../server.js').listen(0, async () => {
  const BASE = `http://127.0.0.1:${server.address().port}/api`, jar = {};
  const call = async (who, method, p, body) => {
    const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', cookie: jar[who] || '' }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
    const type = r.headers.get('content-type') || '';
    return { status: r.status, json: type.includes('json') ? await r.json() : null, buf: type.includes('json') ? null : Buffer.from(await r.arrayBuffer()) };
  };
  const h = (m, p, b) => call('h', m, p, b);
  try {
    for (const w of ['h', 'w', 't']) { const r = await call(w, 'POST', '/auth/login', { email: w + '@t.com', password: PASS }); if (r.status !== 200) throw new Error('login ' + JSON.stringify(r.json)); }

    console.log('\n-- before anything is scheduled --');
    ok(assemble({ year: Y, quarter: 1, entityType: 'committee', entityId: hrv.id }).harvest === null, 'a year with no harvest data leaves the report as it was');
    ok(assemble({ year: Y, quarter: 1, entityType: 'committee', entityId: hrv.id }).kpiTable.length === 1, '…and Table 1.0 too');

    console.log('\n-- the year in one go --');
    const rows = [{ name: 'Launch', date: `${Y}-03-09`, target: 50000 }, { name: '1st Fundraising', date: `${Y}-06-15`, target: 80000 },
      { name: '2nd Fundraising', date: `${Y}-06-29`, target: 100000 }, { name: 'Main Harvest', date: `${Y}-11-16`, target: 400000, remarks: 'Joint service' }];
    let r = await h('PUT', '/fundraising/schedule', { year: Y, rows });
    ok(r.status === 200 && r.json.saved === 4, 'four harvests saved together', r.json);
    const plan = () => HP.planFor(Y);
    let p = plan();
    ok(JSON.stringify(p.quarters.map(q => q.rows.length)) === '[1,2,0,1]', 'each date falls in its quarter', p.quarters.map(q => q.rows.length));
    ok(p.quarters[1].target === 180000 && p.quarters[2].target === null, 'the quarter target is its harvests added up');
    const id = Object.fromEntries(p.events.map(e => [e.name, e.id]));
    r = await h('PUT', '/fundraising/schedule', { year: Y, rows: [{ id: id.Launch, name: 'Launch', date: `${Y}-03-09`, target: 60000 }, { name: 'Bazaar', date: `${Y}-02-30` }] });
    ok(r.status === 400 && plan().events.find(e => e.name === 'Launch').target === 50000, 'one bad date: nothing is saved', r.json);
    r = await h('PUT', '/fundraising/schedule', { year: Y, rows: [{ name: 'Late', date: `${Y + 1}-01-04` }] });
    ok(r.status === 400 && /must be in 2025/.test(r.json.error), 'a date in another year is refused', r.json);
    r = await h('PUT', '/fundraising/schedule', { year: Y, rows: [{ name: 'launch', date: null }] });
    ok(r.status === 409, 'a second Launch is refused', r.json);
    r = await h('PUT', '/fundraising/schedule', { year: Y, rows: rows.map(x => ({ ...x, id: id[x.name] })) });
    ok(r.json.saved === 0, 'saving with nothing changed writes nothing');
    ok((await call('w', 'PUT', '/fundraising/schedule', { year: Y, rows: [] })).status === 403, 'another committee cannot change it');

    console.log('\n-- the amount realised, as one figure --');
    r = await h('PUT', `/fundraising/events/${id.Launch}/realised`, { amount: 52340.5 });
    ok(r.status === 200, 'typed against the harvest, on its scheduled date', r.json);
    const ov = async () => (await h('GET', `/fundraising/overview?year=${Y}`)).json;
    let o = await ov();
    ok(o.totalRaised === 52340.5 && o.events.find(e => e.name === 'Launch').raised === 52340.5 && o.plan.realised === 52340.5, 'the overview, the event and the plan agree');
    ok(o.plan.quarters[0].rows[0].pct === 104 && o.plan.quarters[0].rows[0].diff === 2340.5, '104% of target, 2,340.50 above', o.plan.quarters[0].rows[0]);
    r = await h('PUT', `/fundraising/events/${id.Launch}/realised`, { amount: 50000 });
    ok(r.status === 200 && (await ov()).totalRaised === 50000, 'typing again corrects it, never adds');
    r = await h('PUT', `/fundraising/events/${id.Launch}/realised`, { amount: 52000, date: `${Y}-03-16` });
    o = await ov();
    ok(o.totalRaised === 52000 && o.entries.length === 1 && o.days.length === 1 && o.plan.events[0].date === `${Y}-03-16`, 'a corrected date moves the day and the schedule', o.plan.events[0]);
    ok((await h('PUT', `/fundraising/events/${id.Launch}/realised`, { amount: 0 })).status === 400, 'no amount is refused');
    const next = new Date().getFullYear() + 1;
    r = await h('POST', '/fundraising/events', { year: next, name: 'Main Harvest', target: 1000, date: `${next}-11-15` });
    ok(r.status === 200 && r.json.plannedDate === `${next}-11-15`, "next year's harvest can be scheduled now", r.json);
    r = await h('PUT', `/fundraising/events/${r.json.id}/realised`, { amount: 5 });
    ok(r.status === 400 && /has not come yet/.test(r.json.error), 'no amount before the day', r.json);

    console.log('\n-- basket figures take over from a typed total --');
    await h('PUT', `/fundraising/events/${id['1st Fundraising']}/realised`, { amount: 60000 });
    r = await h('PUT', '/fundraising/entries/basket', { eventId: id['1st Fundraising'], date: `${Y}-06-15`, service: 'joint', key: 'gratitude', amount: 30000 });
    ok(r.status === 200 && r.json.entry.total === 30000, 'the money is not counted twice', r.json && r.json.entry && r.json.entry.total);
    await h('PUT', '/fundraising/entries/basket', { eventId: id['1st Fundraising'], date: `${Y}-06-15`, service: 'joint', key: 'dayborn.Monday', amount: 20000 });
    await h('PUT', '/fundraising/entries/basket', { eventId: id['1st Fundraising'], date: `${Y}-06-15`, service: 'joint', key: 'dayborn.Friday', amount: 12000 });
    r = await h('PUT', `/fundraising/events/${id['1st Fundraising']}/realised`, { amount: 1 });
    ok(r.status === 409, 'and one figure cannot wipe out the baskets', r.json);
    p = plan();
    ok(p.quarters[1].realised === 62000 && p.quarters[1].pct === 34, 'Q2: 62,000 of 180,000 is 34%', p.quarters[1].pct);

    console.log('\n-- money in another quarter --');
    r = await h('PUT', '/fundraising/entries', { eventId: id['1st Fundraising'], date: `${Y}-07-06`, service: 'joint', categories: { gratitude: 5000 } });
    p = plan();
    ok(p.quarters[2].rows.length === 1 && p.quarters[2].rows[0].kind === 'other' && p.quarters[2].rows[0].target === null, 'listed where it came in, with no second target');
    ok(p.quarters[1].realised === 62000 && p.quarters[2].realised === 5000, 'the earlier quarter keeps its figure');
    ok(p.quarters.reduce((s, q) => s + q.realised, 0) === p.realised && p.realised === (await ov()).totalRaised, 'the four quarters add up to the year');

    console.log('\n-- moved and not held --');
    r = await h('PUT', `/fundraising/events/${id['2nd Fundraising']}`, { date: `${Y}-08-31` });
    p = plan();
    ok(p.quarters[1].rows.some(x => x.kind === 'moved' && /31 August/.test(x.remarks)) && p.quarters[1].target === 80000 && p.quarters[2].target === 100000, 'a moved harvest leaves a note and takes its target along', p.quarters[1].rows);
    r = await h('PUT', `/fundraising/events/${id['1st Fundraising']}`, { cancelled: true });
    ok(r.status === 400, 'a harvest with figures cannot be "not held"');
    r = await h('PUT', `/fundraising/events/${id['2nd Fundraising']}`, { cancelled: true, remarks: 'Heavy rain' });
    p = plan();
    ok(p.quarters[2].target === null && p.quarters[2].rows.some(x => x.status === 'cancelled'), 'not held: still listed, target not counted');
    ok(p.quarters[2].analysis.some(t => /not held \(Heavy rain\)/.test(t)), '…and the analysis says so', p.quarters[2].analysis);

    console.log('\n-- the analysis --');
    const q2 = p.quarters[1].analysis.join(' ');
    ok(/^1 harvest was scheduled for the quarter and it was held\. The quarter realised GHS 62,000: 78% of the target of GHS 80,000, GHS 18,000 short\./.test(q2), 'result against target', q2);
    ok(/day-born offertory \(GHS 32,000, 52%\), then the Gratitude & Thanksgiving offering \(GHS 30,000, 48%\)/.test(q2) && /Monday-borns gave the most \(GHS 20,000\)/.test(q2), 'where the money came from');
    ok(/GHS 62,000 of these figures has not yet been approved/.test(q2), 'unapproved figures are said to be so');
    await h('POST', '/fundraising/submit-day', { eventId: id['1st Fundraising'], date: `${Y}-06-15` });
    r = await call('t', 'POST', '/fundraising/approve-day', { eventId: id['1st Fundraising'], date: `${Y}-06-15` });
    ok(r.status === 200 && !/not yet been approved/.test(plan().quarters[1].analysis.join(' ')), '…until the Treasurer approves', r.json);
    const near = HP.planFor(Y).quarters[0];
    db.update('fundraising_events', id.Launch, { target: 52100 });
    ok(plan().quarters[0].pct === 99 && near.pct === 104, 'a target missed by a little never reads 100%', plan().quarters[0].pct);
    db.update('fundraising_events', id.Launch, { target: 50000 });
    ok(HP.planFor(Y, { today: `${Y}-10-01` }).quarters[3].analysis[0] === '1 harvest is scheduled: Main Harvest (16 November), with a target of GHS 400,000.', 'a quarter still ahead says what is coming', HP.planFor(Y, { today: `${Y}-10-01` }).quarters[3].analysis);
    const ahead = HP.planFor(Y, { today: `${Y}-10-01` }).analysis.join(' ');
    ok(/^2 of 3 harvests have been recorded, realising GHS 119,000: 22% of the target of GHS 530,000, GHS 411,000 short\./.test(ahead), 'the year against its target', ahead);
    ok(/GHS 411,000 is still needed .* Even if it meets its target \(GHS 400,000\), the year would end GHS 11,000 short\./.test(ahead), 'and whether what is left is enough');
    db.insert('fundraising_entries', { eventId: 999, eventName: 'Launch', year: Y - 1, date: `${Y - 1}-03-10`, service: 'joint', total: 40000, categories: {} });
    ok(/Launch realised GHS 52,000, 30% more than 2024's GHS 40,000\./.test(plan().quarters[0].analysis.join(' ')), 'last year\'s same harvest is compared', plan().quarters[0].analysis);
    db.insert('fundraising_ious', { eventId: id.Launch, eventName: 'Launch', year: Y, date: `${Y}-03-16`, name: 'A', amount: 2000, dueDate: `${Y}-04-01`, status: 'outstanding' });
    ok(/GHS 2,000 of the amount realised \(4%\) is still in pledges/.test(plan().quarters[0].analysis.join(' ')), 'pledges not yet in hand');
    await h('POST', '/fundraising/expenses', { eventId: id.Launch, description: 'Canopies', amount: 5200, date: `${Y}-03-17` });
    ok(/Expenses were GHS 5,200, leaving GHS 46,800 net \(10% /.test(plan().quarters[0].analysis.join(' ')), 'expenses and net');
    ok(plan().toDo.some(t => /amount realised for Main Harvest/.test(t)) && plan().toDo.some(t => /1 pledge past/.test(t)), 'what is still to do', plan().toDo);

    const extra = db.insert('fundraising_events', { year: 2023, name: 'A', target: 100, plannedDate: '2023-05-07', order: 1 }), noT = db.insert('fundraising_events', { year: 2023, name: 'B', target: null, plannedDate: '2023-06-04', order: 2 });
    [[extra, 90], [noT, 50]].forEach(([e, total]) => db.insert('fundraising_entries', { eventId: e.id, eventName: e.name, year: 2023, date: e.plannedDate, service: 'joint', total, categories: { gratitude: total } }));
    const mix = HP.planFor(2023);
    ok(mix.quarters[1].pct === null && mix.pct === null && mix.quarters[1].rows[0].pct === 90, 'money from a harvest without a target never makes a missed target look met', mix.quarters[1]);

    console.log('\n-- into the reports --');
    const rep = assemble({ year: Y, quarter: 2, entityType: 'committee', entityId: hrv.id });
    ok(rep.harvest.rows.length === 2 && rep.harvest.realised === 62000 && rep.harvest.yearToDate === 114000, 'the quarterly report carries the quarter and the year so far', rep.harvest);
    const k = rep.kpiTable.find(x => /realised from harvests/.test(x.kpi));
    ok(k.code === 'T-HRV-01' && k.target === 530000 && JSON.stringify(k.quarters) === '[52000,62000,null,null]' && rep.kpiTable[0].code === 'SO-2.2', 'Table 1.0 has a line under the harvest goal', k);
    ok(assemble({ year: Y, quarter: 2, entityType: 'committee', entityId: wel.id }).harvest === null, 'no other committee gets it');
    const conf = assembleConference({ year: Y, entityType: 'committee', entityId: hrv.id });
    ok(conf.harvest.realised === 119000 && conf.harvest.quarters.length === 4, 'the annual report has all four quarters');
    for (const [name, url, magic] of [['quarterly PDF', '/reports/pdf?quarter=2', '%PDF'], ['quarterly Word', '/reports/docx?quarter=2', 'PK'], ['annual PDF', '/reports/conference/pdf?x=1', '%PDF'], ['statement', '/fundraising/statement.pdf?x=1', '%PDF']]) {
      r = await h('GET', `${url}&year=${Y}`);
      ok(r.status === 200 && r.buf && r.buf.slice(0, magic.length).toString() === magic, `${name} is made`, r.json);
    }
    r = await h('GET', `/entry/data?year=${Y}&quarter=2`);
    ok(r.json.special.harvest.rows.length === 2, 'Quarterly Entry shows the quarter\'s harvests');
    ok(!(await call('w', 'GET', `/entry/data?year=${Y}&quarter=2`)).json.special.harvest, '…for the Harvest Committee only');
    await h('PUT', '/fundraising/analysis-print', { year: Y, period: 2, show: false });
    ok(!assemble({ year: Y, quarter: 2, entityType: 'committee', entityId: hrv.id }).harvest.analysis.length && plan().quarters[1].analysis.length, 'the analysis can be left out of the report and still be read on screen');

    console.log('\n-- a submitted quarter --');
    await h('POST', '/entry/submit', { year: Y, quarter: 1 });
    r = await h('PUT', `/fundraising/events/${id.Launch}`, { target: 10 });
    ok(r.status === 423, 'its targets no longer change', r.json);
    r = await h('PUT', '/fundraising/targets', { year: Y, annualTarget: 600000, eventTargets: [{ id: id.Launch, target: 10 }] });
    ok(r.status === 423 && !plan().annualTarget, 'nor through the Targets card, and nothing is half saved', r.json);
    ok((await h('PUT', '/fundraising/targets', { year: Y, annualTarget: 600000, eventTargets: [{ id: id.Launch, target: 50000 }] })).status === 200, 'unchanged targets save as before');
    r = await h('POST', '/fundraising/events', { year: Y, name: 'Old One', date: `${Y}-02-02` });
    ok(r.status === 423, 'no harvest joins it afterwards', r.json);
    ok((await h('DELETE', `/fundraising/events/${id.Launch}`)).status === 423, 'and none is taken off it');

    console.log('\n-- data from before this release --');
    db.insert('fundraising_events', { year: 2024, name: 'Main Harvest', target: 1000, order: 4 });
    const old = db.findOne('fundraising_events', e => e.year === 2024);
    db.insert('fundraising_entries', { eventId: old.id, eventName: 'Main Harvest', year: 2024, date: '2024-11-17', service: '1st', total: 700, categories: { gratitude: 700 } });
    const was = HP.planFor(2024);
    ok(was.quarters[3].rows.length === 1 && was.quarters[3].rows[0].pct === 70 && was.events[0].dateFrom === 'recorded', 'a harvest never dated takes the quarter it was recorded in');
  } catch (e) { fails++; console.log('FAIL: threw', e); }
  console.log(`\n${n - fails}/${n} passed`);
  server.close(); process.exit(fails ? 1 : 0);
});
