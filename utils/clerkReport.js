// The Session Clerk's annual report of the whole congregation (0.5.8): one draft,
// two editions. "District" goes to the District Session Clerk; "conference" is the
// one printed in the Congregational Conference brochure, with the money, the
// building and the full roll. Modelled on the Clerk's own 2025 reports.
//
// Every part is TEXT. Where the app knows something it writes the part itself,
// afresh each time, as figures and reports come in. Once the Clerk changes a part
// it is the Clerk's: kept as typed, never written over. What the app would say is
// still shown beside it when its figures have moved on. Nothing is guessed: a part
// with nothing in it says so, on the page and in the document, until it is written
// or the Clerk leaves it out on purpose.
//
// The text may carry a little shape (see blocks()):
//   * Title      a heading with a bullet         - item     a dashed item
//   a | b | c    a row of a table, first row its heading
//   Subject: …   the label in bold (Objective, Activity, Result, Remark …)
const path = require('path');
const db = require('./db');
const OT = require('./officeTerms');
const SM = require('./sessionMinutes');
const REG = require('./churchRegister');
const RF = require('../public/js/report-figures');
const { averageFilter, isDay } = require('./serviceDays');
const { sortGroups } = require('./groupOrder');
const { toLocalDate } = require('./dates');
const { conferenceRow, conferenceStatus, submissionRow, isIn } = require('./reportPeriod');
const { assembleConference } = require('./conferenceData');

const COLLECTION = 'clerk_reports';
const EDITIONS = { district: 'For the District', conference: 'For the Conference brochure' };

// ---------- words ----------
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function inWords(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${inWords(n % 100)}` : ''}`;
  return n.toLocaleString('en-GB');
}
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const num = n => Number(n).toLocaleString('en-GB');
const both = n => (n < 1000 ? `${inWords(n)} (${num(n)})` : num(n));
const wordNum = n => cap(both(n));
const joined = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
function longDay(day) {
  if (!isDay(day)) return '';
  return toLocalDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
const has = v => v !== null && v !== undefined && String(v).trim() !== '';
const cell = v => String(v === null || v === undefined ? '' : v).replace(/[|\r\n]+/g, ' ').trim();

// ---------- figures of each year ----------
const CATS = [['children', 'Children under 12 years'], ['jy', 'Children 12 to under 18 years'], ['youth', 'Youth 18 to under 30 years'], ['ya', 'Young adults 30 to 40 years'], ['adults', 'Adults 40+ years']];
const STAT_FIELDS = [...CATS.flatMap(([k]) => [`${k}M`, `${k}F`]), 'communicants', 'nonCommunicants', 'attCs', 'attJy', 'attAdult'];
// 2022 to 2025 as the Clerk's own 2025 annual report prints them, but for the
// attendance. That report gives 430 adults for 2024 and 470 for 2025; in the
// District workbook for those years 470 is ALL the services together and the
// adults are 355. This year's average is counted the workbook's way, so against
// the printed figures it would show a fall that did not happen. 2024 and 2025 are
// therefore the workbook's, and 2022 and 2023, which cannot be checked, have no
// attendance. The Clerk can type any of them over.
const REPORTED = {
  2022: [191, 206, 97, 145, 88, 98, 73, 123, 151, 379, 916, 635],
  2023: [202, 212, 100, 150, 92, 108, 81, 131, 156, 383, 1009, 602],
  2024: [204, 214, 100, 150, 96, 113, 85, 136, 151, 379, 1013, 615, 94, 31, 355],
  2025: [206, 217, 100, 150, 99, 125, 85, 136, 148, 361, 877, 750, 86, 29, 355],
};
const APP_CAT = { children: 'children', jy: 'juniorYouth', youth: 'youth', ya: 'youngAdults', adults: 'adults' };

// The District's workbook for 2026 holds the first half of that year, typed before
// the church used the app. Read once; a Sunday the app has of its own wins.
let half = null;
async function districtTyped(year) {
  const X = require('./districtExcel');
  if (Number(year) !== X.TEMPLATE_YEAR) return { days: [], members: null };
  if (half) return half;
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(__dirname, '..', 'templates', 'tyrp-template.xlsx'));
  const ws = wb.getWorksheet(`${year} Quarterly Data Input`);
  const val = (r, c) => { const v = ws.getRow(r).getCell(c).value; const x = v && typeof v === 'object' && !(v instanceof Date) ? v.result : v; return x instanceof Date ? x : Number(x) || 0; };
  const days = [];
  for (let r = 121; r <= 178; r++) {
    const d = val(r, 2);
    if (!(d instanceof Date) || isNaN(d)) continue;
    const [cs, jy, adult, csO, jyO, adultO] = [3, 4, 5, 6, 7, 8].map(c => val(r, c));
    if (cs + jy + adult) days.push({ date: d.toISOString().slice(0, 10), cs: cs + csO, jy: jy + jyO, adult: adult + adultO });
  }
  let members = null;
  [[9, 1], [11, 2], [13, 3], [15, 4]].forEach(([c, quarter]) => {
    const split = {}; let all = true;
    Object.keys(APP_CAT).forEach((k, i) => { split[k] = { m: val(111 + i, c), f: val(111 + i, c + 1) }; if (!(split[k].m + split[k].f)) all = false; });
    if (all) members = { quarter, split };
  });
  half = { days, members };
  return half;
}

// What the app itself can say of a year, before anything the Clerk typed over it.
function appFigures(year, typed) {
  const out = {}, notes = {};
  const counts = averageFilter(), byDate = {};
  db.findAll('service_attendance', s => Number(s.year) === year && counts(s.date)).forEach(s => {
    const d = (byDate[s.date] = byDate[s.date] || { cs: 0, jy: 0, adult: 0 });
    ['cs', 'jy', 'adult'].forEach(k => { const c = (s.counts || {})[k] || {}; d[k] += (Number(c.male) || 0) + (Number(c.female) || 0) + (Number(c.online) || 0); });
    // Teachers and Junior Youth leaders are adults, as on the District workbook.
    const g = (k, f) => Number(((s.counts || {})[k] || {})[f]) || 0;
    d.adult += g('cs', 'teachersMale') + g('cs', 'teachersFemale') + g('jy', 'leadersMale') + g('jy', 'leadersFemale');
  });
  Object.keys(byDate).forEach(d => { const x = byDate[d]; if (!(x.cs + x.jy + x.adult)) delete byDate[d]; });
  const own = Object.keys(byDate).length;
  typed.days.filter(d => counts(d.date)).forEach(d => { if (!byDate[d.date]) byDate[d.date] = d; });
  const all = Object.values(byDate);
  [['attCs', 'cs'], ['attJy', 'jy'], ['attAdult', 'adult']].forEach(([f, k]) => {
    if (all.length) out[f] = Math.round(all.reduce((a, d) => a + d[k], 0) / all.length);
  });
  if (all.length) notes.attendance = { days: all.length, typed: all.length - own };
  // Members: the latest quarter with all its figures.
  const rows = db.findAll('membership_quarterly', m => Number(m.year) === year && Object.values(m.categories || {}).some(has)).sort((a, b) => b.quarter - a.quarter);
  // A quarter with only some of the five filled in does not hide a full one before it.
  const full = m => Object.values(APP_CAT).every(c => has((m.categories || {})[c]) || has(((m.split || {})[c] || {}).male) || has(((m.split || {})[c] || {}).female));
  const top = rows.find(full) || (typed.members ? null : rows[0]);
  if (top && !(typed.members && typed.members.quarter > top.quarter)) {
    notes.members = { quarter: top.quarter };
    Object.entries(APP_CAT).forEach(([k, c]) => {
      const s = (top.split || {})[c] || {};
      if (has(s.male) || has(s.female)) { out[`${k}M`] = Number(s.male) || 0; out[`${k}F`] = Number(s.female) || 0; }
      else if (has((top.categories || {})[c])) out[`${k}T`] = Number(top.categories[c]) || 0;
    });
  } else if (typed.members) {
    notes.members = { quarter: typed.members.quarter, typed: true };
    Object.entries(typed.members.split).forEach(([k, s]) => { out[`${k}M`] = s.m; out[`${k}F`] = s.f; });
  }
  return { figures: out, notes };
}

// One year: what the app knows, under what the Clerk typed (collection
// church_year_stats, { year, figures: { field: number } }).
function yearStats(year, typed) {
  const app = appFigures(year, typed);
  const base = REPORTED[year] ? Object.fromEntries(STAT_FIELDS.slice(0, REPORTED[year].length).map((f, i) => [f, REPORTED[year][i]])) : app.figures;
  const mine = (db.findOne('church_year_stats', r => Number(r.year) === year) || {}).figures || {};
  const s = { ...base, ...mine };
  // One of male and female, and a total: the other follows. One alone is no total.
  CATS.forEach(([k]) => {
    const M = `${k}M`, F = `${k}F`, T = Number(s[`${k}T`]);
    if (!has(s[`${k}T`]) || has(s[M]) === has(s[F])) return;
    const known = Number(has(s[M]) ? s[M] : s[F]);
    if (known <= T) s[has(s[M]) ? F : M] = T - known;
  });
  const total = k => { const m = s[`${k}M`], f = s[`${k}F`]; return has(m) && has(f) ? Number(m) + Number(f) : !has(m) && !has(f) && has(s[`${k}T`]) ? s[`${k}T`] : null; };
  const cats = Object.fromEntries(CATS.map(([k]) => [k, total(k)]));
  const given = Object.values(cats).filter(v => v !== null);
  const gaps = [...CATS.filter(([k]) => !(has(s[`${k}M`]) && has(s[`${k}F`]))).map(([, l]) => `${l} (male and female)`),
    ...(has(s.communicants) ? [] : ['Communicants']), ...(has(s.nonCommunicants) ? [] : ['Non-communicants'])];
  // Counted before the year ended: said wherever the figure is used.
  const by = !REPORTED[year] && !Object.keys(mine).some(f => /[MF]$/.test(f)) && app.notes.members && app.notes.members.quarter < 4 ? app.notes.members.quarter : null;
  const att = ['attCs', 'attJy', 'attAdult'].map(k => s[k]);
  return { year, app: base, mine, values: s, cats, members: given.length === CATS.length ? given.reduce((a, b) => a + b, 0) : null, gaps, by,
    attendance: att.every(has) ? att.reduce((a, b) => a + Number(b), 0) : null, notes: REPORTED[year] ? {} : app.notes };
}

const change = (from, to) => (from ? (to - from) / from * 100 : null);
// A target that was just missed never shows as reached: 9.96 is not 10.0.
function pct(c) {
  const a = Math.abs(c);
  if (a < 0.05) return 'less than 0.1%';
  return `${a.toFixed(1)}%` === '10.0%' && a < 10 ? `${(Math.floor(a * 100) / 100).toFixed(2)}%` : `${a.toFixed(1)}%`;
}
function trend(list, what) {
  // [{year, v}] oldest first → "increased from 526 in 2022 to 589 in 2023, representing a 12.0% growth. In 2024, …"
  if (list.length < 2) return list.length ? `${what} was ${num(list[0].v)} in ${list[0].year}.` : '';
  return list.slice(1).map((x, i) => {
    const p = list[i], c = change(p.v, x.v), word = x.v > p.v ? 'growth' : 'decrease', say = c === null ? '' : pct(c), by = c === null ? '' : say.startsWith('less') ? `a ${word} of ${say}` : `${/^(8|11\.|18)/.test(say) ? 'an' : 'a'} ${say} ${word}`;
    if (!i) return x.v === p.v ? `${what} was ${num(x.v)} in both ${p.year} and ${x.year}.`
      : `${what} ${x.v > p.v ? 'increased' : 'decreased'} from ${num(p.v)} in ${p.year} to ${num(x.v)} in ${x.year}${by ? `, representing ${by}` : ''}.`;
    return x.v === p.v ? `In ${x.year} it remained at ${num(x.v)}.` : `In ${x.year} it ${x.v > p.v ? 'rose' : 'declined'} to ${num(x.v)}${by ? `, ${by}` : ''}.`;
  }).join(' ');
}

// ---------- what each part says by itself ----------
// `keep`: also one that is archived now but is written about in this report.
function bodies(keep = () => false) {
  const on = type => e => e.active !== false || keep(`${type}:${e.id}`);
  return [
    ...db.findAll('committees', on('committee')).sort((a, b) => String(a.name).localeCompare(String(b.name))).map(e => ({ type: 'committee', id: e.id, code: e.code, name: e.name })),
    ...sortGroups(db.findAll('groups', on('group'))).map(e => ({ type: 'group', id: e.id, code: e.code, name: e.name })),
  ];
}
const writtenOf = year => { const t = (rowFor(year) || {}).text || {}; return key => !!String(t[key] || '').trim(); };
const bodyKey = b => `${b.type}:${b.id}`;

// People of the Session as they stood at the end of the year. Names are written
// as on the roster; a transferred minister is named for the year he served.
function officers(year) {
  const end = `${year}-12-31`, name = m => (m ? SM.displayName(m) : ''), at = m => String(m.position || '').trim();
  const now = db.findAll('session_members').filter(m => m.active !== false);
  const roster = db.findAll('session_members').filter(m => (m.active !== false || (m.leftOn && m.leftOn > end)) && !(m.coOptedOn && m.coOptedOn > end)).sort(SM.byRank);
  // The dated terms where there are any; the roster only for an office without.
  const held = (key, label, today) => (OT.termsFor(key).length ? name(today ? OT.currentHolder(key) : OT.holderOn(key, end)) : name((today ? now : roster).find(m => at(m) === label)));
  const line = (who, pos) => (who ? `${who}, ${pos}` : '');
  return {
    agents: [line(held('district_minister', 'District Minister'), 'District Minister/Minister-In-Charge'), line(held('associate_minister', 'Associate Minister'), 'Associate Minister'),
      ...roster.filter(m => at(m) === 'Catechist').map(m => line(name(m), 'Catechist'))].filter(Boolean).join('\n'),
    officers: [line(held('senior_presbyter', 'Senior Presbyter'), 'Senior Presbyter'), line(held('session_clerk', 'Session Clerk'), 'Session Clerk'), line(held('treasurer', 'Treasurer'), 'Treasurer')].filter(Boolean).join('\n'),
    presbyters: roster.filter(m => !/minister|catechist/i.test(at(m))).map(m => name(m) + (SM.isCoOpted(m) ? ' (Co-opted)' : '')).join('\n'),
    // The report is signed by whoever holds the office on the day it is signed.
    clerk: held('session_clerk', 'Session Clerk', true), minister: held('district_minister', 'District Minister', true),
  };
}

const sexes = c => {
  const bits = [c.male && `${num(c.male)} male${c.male === 1 ? '' : 's'}`, c.female && `${num(c.female)} female${c.female === 1 ? '' : 's'}`].filter(Boolean);
  const rest = c.total - c.male - c.female;
  return bits.length && !rest ? ` (${joined(bits)})` : '';
};

// What somebody typed, made fit to stand inside a sentence or a list: one line, no
// bar (which would make a table of it), no full stop before a joining mark.
const tidy = t => String(t || '').replace(/\s*\|\s*/g, ', ').replace(/\s+/g, ' ').trim();
const bare = t => tidy(t).replace(/[.;,:]+$/, '');
const unique = list => list.filter((t, i) => t && list.findIndex(x => x.toLowerCase() === t.toLowerCase()) === i);
const NOTHING = /^(nil|none|no|n\/?a|-+|\.+|not (yet )?(done|held|started|carried out)( yet)?|not yet|pending)[\s.]*$/i;

// One committee or group: its goals and activities in the Clerk's own form.
function bodyText(year, b) {
  const d = assembleConference({ year, entityType: b.type, entityId: b.id });
  if (!d) return '';
  const rows = {}; let code = '';
  // The harvest's own line has its figures shortened ("1.25m"); it is added below.
  d.kpiTable.filter(r => !(d.harvest && r.kpi === d.harvest.kpi.kpi)).forEach(r => { if (r.code) code = r.code; (rows[code] = rows[code] || []).push(r); });
  const updates = db.findAll('activity_updates', u => Number(u.year) === year);
  const goals = db.findAll('goals', g => g.year === year && g.ownerCode === b.code);
  const acts = db.findAll('activities', a => Number(a.year) === year && a.entityType === b.type && Number(a.entityId) === Number(b.id)).map(a => {
    const ups = updates.filter(u => u.activityId === a.id).sort((x, y) => x.quarter - y.quarter);
    return { goalId: a.goalId, name: bare(a.description), did: unique(ups.map(u => bare(u.actual)).filter(t => !NOTHING.test(t))), remarks: ups.map(u => bare(u.remarks)).filter(t => t && !NOTHING.test(t)) };
  }).filter(a => a.did.length);
  const out = [];
  const write = (subject, goal, done, figures, said, next) => {
    out.push(`Subject: ${subject}`);
    if (goal) out.push(`Objective: ${goal}`);
    if (done.length === 1) out.push(done[0].did.length === 1 ? `Activity: ${done[0].did[0]}` : ['Activities:', ...done[0].did.map(t => `- ${t}`)].join('\n'));
    else if (done.length) out.push(['Activities:', ...done.map(a => `- ${a.name}: ${a.did.join('; ')}`)].join('\n'));
    if (said && !figures.length) out.push(`Result: ${said}`);
    else if (figures.length) out.push(['Results:', ...(said ? [`- ${said}`] : []), ...figures.map(f => `- ${f}`)].join('\n'));
    const remarks = unique(done.flatMap(a => a.remarks));
    if (remarks.length) out.push(`Remark: ${remarks.join('; ')}`);
    if (next) out.push(`Recommendation: ${next}`);
    out.push('');
  };
  goals.forEach(g => {
    const sec = d.goalSections.find(s => s.code === g.code && s.description === g.description) || {};
    const done = acts.filter(a => a.goalId === g.id);
    const figures = (rows[g.code] || []).map(r => {
      const v = RF.yearFigure({ ...r, description: r.kpi }, r.quarters);
      if (!has(v) || Number(v) === 0) return null;
      if (RF.isDate(r.unit)) return `${tidy(r.kpi)}: ${longDay(String(v).slice(0, 10)) || tidy(v)}`;
      const show = x => { const t = tidy(RF.valueText(x, r.unit, r.target)); return RF.isPercent(r.unit) && !t.endsWith('%') ? `${t}%` : t; };
      return `${tidy(r.kpi)}: ${/^ghs?$/i.test(String(r.unit)) ? 'GHS ' : ''}${show(v)}${has(r.target) ? ` (target ${show(r.target)})` : ''}`;
    }).filter(Boolean);
    const said = tidy(sec.performance), next = tidy(sec.wayForward), goal = tidy(g.description);
    if (!done.length && !figures.length && !said && !next) return;
    if (done.length === 1) write(done[0].name, goal, done, figures, said, next); else write(goal, '', done, figures, said, next);
  });
  // An activity planned under no goal was still done.
  acts.filter(a => !goals.some(g => g.id === a.goalId)).forEach(a => write(a.name, '', [a], [], '', ''));
  if (d.harvest && d.harvest.realised) write('Harvest and fundraising', '', [], [`Amount realised: GHS ${GHS(d.harvest.realised)}${d.harvest.target ? ` (target GHS ${GHS(d.harvest.target)})` : ''}`], '', '');
  // A body that wrote only the year's achievements still has something to say.
  if (!out.length && d.achievements) out.push(String(d.achievements).split('\n').map(tidy).join('\n'));
  return out.join('\n').trim();
}

const GHS = v => Number(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function harvestText(year) {
  const h = require('./harvestPlan').yearForReport(year);
  if (!h || !h.realised) return '';
  // Money that came in another quarter stands on a line of its own there: one harvest, one line here.
  const rows = [];
  h.quarters.flatMap(q => q.rows).forEach(r => {
    const had = rows.find(x => x.name === r.name);
    if (!had) { rows.push({ name: r.name, date: r.date, target: r.target, realised: Number(r.realised) || 0 }); return; }
    had.realised += Number(r.realised) || 0; had.target = had.target || r.target; had.date = had.date || r.date;
  });
  const got = rows.filter(r => r.realised), top = [...got].sort((a, b) => b.realised - a.realised);
  return ['Harvest | Date | Target (GHS) | Realised (GHS)',
    ...got.map(r => [r.name, r.date ? longDay(r.date) : '', r.target ? GHS(r.target) : '', GHS(r.realised)].map(cell).join(' | ')),
    `Total | | ${h.target ? GHS(h.target) : ''} | ${GHS(h.realised)}`, '',
    `A total of GHS ${GHS(h.realised)} was raised in ${year}${h.pct !== null && h.target ? `, ${h.pct}% of the target of GHS ${GHS(h.target)}` : ''}.${top.length > 1 && top[0].realised > top[1].realised ? ` ${tidy(top[0].name)} recorded the highest amount, GHS ${GHS(top[0].realised)}.` : ''}`].join('\n');
}

// The Clerk's standing wording, offered as a start and never put in by itself:
// what it says must be true of the year, and only the Clerk knows that.
const WORDING = {
  preamble: y => `With gratitude to Almighty God, I present the Session Clerk's Annual Report of the PCG – Adabraka Official Town Congregation, reflecting the life, work, and progress of the Congregation over the past year.\n\nThis report serves both as a record of stewardship for the year under review and a guide for continued growth, as we seek to build wisely, faithfully, and purposefully, to the glory of God and the advancement of His Kingdom.`,
  transfers: () => 'There was no transfer in the period under review.',
  resignations: () => 'There were no resignations during the year under review.',
  services: () => 'Church Services were held every Sunday, with Holy Communion observed on the first Sunday of each month, except where replaced by fundraising or special programmes. Ordinarily, two Church Services were conducted each Sunday, with a single combined service held on special occasions.',
  midweek: () => 'Midweek services are scheduled on Wednesdays at 6:30pm. ',
  friday: () => 'The month-end prayer meetings, held on the last Friday of each month at 6:30pm, continued to provide an opportunity for congregants to gather for prayer. Attendance averaged ___ participants.',
  monthly: () => "Prayer into the Month is a monthly programme jointly organised by the Deliverance Team and the Church and is held on the first day of each month from 4:30am to 5:30am. The programme focuses on committing the month ahead into God's hands and seeking His protection and guidance. Attendance averaged ___ participants.",
  marriages: () => 'There were no marriages in the year under review.',
  births: () => 'There were no naming ceremonies in the year under review.',
  converts: () => 'There were no new converts in the year under review.',
  baptism: () => 'There were no baptisms in the year under review.',
  confirmation: () => 'There were no confirmations in the year under review.',
  departed: () => 'No member was called into eternity during the year under review. We thank God for their lives.'.replace(' We thank God for their lives.', ''),
};

// The running order, as the Clerk's own reports have it. `in`: the editions it is
// in (both when not said). `h`: 1 a main heading, 2 under it, 0 no heading.
const PARTS = [
  { key: 'theme', title: 'Theme', h: 0, one: true, hint: 'The theme and its scripture, such as “Celebrating our heritage” (1 Corinthians 3:11)' },
  { key: 'preamble', title: 'Preamble', h: 1 },
  { key: 'agents', title: 'Agents', h: 1, people: true, before: 'The Congregation is administered by the following:' },
  { key: 'officers', title: 'Office Bearers', h: 1, people: true },
  { key: 'presbyters', title: 'Presbyters', h: 1, names: true, in: ['conference'] },
  { key: 'fullTime', title: 'Full Time Staff', h: 1, people: true },
  { key: 'supporting', title: 'Supporting Staff', h: 1, people: true },
  { key: 'transfers', title: 'Transfers/Staff Movement', h: 1 },
  { key: 'resignations', title: 'Resignations', h: 1 },
  { key: 'stats', title: 'Congregational Statistics', h: 1, figures: true },
  { key: 'remarks', title: 'Remarks', h: 2, in: ['conference'] },
  { key: 'services', title: 'Sunday Services', h: 2, group: 'General Church Life' },
  { key: 'attendance', title: 'Attendance at Sunday services', h: 0, group: 'General Church Life', chart: true },
  { key: 'midweek', title: 'Midweek Teaching Services', h: 2, group: 'General Church Life' },
  { key: 'friday', title: 'Friday Prayer', h: 2, group: 'General Church Life' },
  { key: 'monthly', title: 'Prayer into the Month', h: 2, group: 'General Church Life' },
  { key: 'marriages', title: 'Marriages', h: 1, register: 'marriage' },
  { key: 'births', title: 'Births', h: 1, register: 'naming' },
  { key: 'converts', title: 'New Converts', h: 1, register: 'convert' },
  { key: 'baptism', title: 'Baptism', h: 1, register: 'baptism' },
  { key: 'confirmation', title: 'Confirmation', h: 1, register: 'confirmation' },
  { key: 'departed', title: 'Faithful Departed', h: 1, register: 'departed' },
  { key: 'departedPresbyters', title: 'Presbyters who died', h: 0, with: 'departed', in: ['district'], register: 'departed', optional: true },
  { key: 'departedRoll', title: 'Roll of the Faithful Departed', h: 0, with: 'departed', in: ['conference'], register: 'departed', optional: true },
  { key: 'donations', title: 'Donations', h: 1, in: ['conference'], hint: 'One on each line: Name | Item. Make the first line: Name | Items' },
  { key: 'fundraising', title: 'Fund Raising', h: 1, in: ['conference'] },
  { key: 'pledges', title: 'Pledge System', h: 1, in: ['conference'] },
  { key: 'specialDonations', title: 'Special Donations Towards the New Chapel Project', h: 1, in: ['conference'] },
  { key: 'building', title: 'New Chapel Building', h: 1, in: ['conference'] },
  { key: 'software', title: 'Church Management Software', h: 1, in: ['conference'] },
  { key: 'committees', title: 'Committees', h: 1, in: ['conference'] },
  { key: 'events', title: 'Notable Events', h: 1, gather: true },
  { key: 'challenges', title: 'Major Challenges', h: 1, gather: true },
  { key: 'wayForward', title: 'Way Forward', h: 1, gather: true },
  { key: 'bodies', marker: true },
  { key: 'notReceived', title: 'Reports not received', h: 1, optional: true, in: ['district'] },
  { key: 'conclusion', title: 'Conclusion', h: 1 },
];
const inEdition = (p, e) => !p.in || p.in.includes(e);

function gather(year) {
  const out = { events: [], challenges: [], wayForward: [] };
  const empty = t => !t || NOTHING.test(t);
  const notes = db.findAll('conference_notes', n => Number(n.year) === year);
  const narr = db.findAll('narratives', n => Number(n.year) === year);
  bodies().forEach(b => {
    const mine = r => r.entityType === b.type && Number(r.entityId) === Number(b.id);
    const n = notes.find(mine) || {}, qs = narr.filter(mine).sort((x, y) => x.quarter - y.quarter);
    const final = conferenceStatus(conferenceRow(year, b.type, b.id)) === 'submitted';
    const put = (k, annual, q) => {
      const a = String(annual || '').trim();
      // The annual report speaks for the year; its quarters only until it is written.
      const list = a && !empty(a) ? [{ text: a, final, from: 'annual report' }]
        : qs.map(r => ({ text: String(r[q] || '').trim(), final: isIn(submissionRow(year, r.quarter, b.type, b.id)), from: `Q${r.quarter} report` })).filter(x => !empty(x.text));
      list.forEach(x => out[k].push({ name: b.name, ...x, text: x.text.split('\n').map(tidy).filter(Boolean).join('\n') }));
    };
    put('events', n.achievements, 'achievements');
    put('challenges', n.challenges, 'challenges');
    put('wayForward', n.emergingFocus, 'recommendations');
  });
  return out;
}

function autoTexts(year, stats, leftOut) {
  const now = stats[year], years = [year - 3, year - 2, year - 1, year], t = {}, reg = REG.countsFor(year);
  const of = f => years.map(y => ({ year: y, v: f(stats[y]) })).filter(x => has(x.v)).map(x => ({ ...x, v: Number(x.v) }));
  // A year with nothing between two others would read as if they were neighbours.
  const run = list => { let i = list.length - 1; while (i > 0 && list[i].year - list[i - 1].year === 1) i--; return list.slice(i); };
  const reaches = list => list.length && list[list.length - 1].year === year;
  const o = officers(year);
  t.agents = o.agents; t.officers = o.officers; t.presbyters = o.presbyters;

  const all = run(of(s => s.attendance));
  if (reaches(all)) {
    const parts = [['attCs', "the Children's Service"], ['attJy', 'the Junior Youth Service'], ['attAdult', 'the Adult Service']];
    const was = stats[year - 1], moves = parts.filter(([f]) => has(was.values[f]) && has(now.values[f])).map(([f, label]) => {
      const a = Number(was.values[f]), b = Number(now.values[f]);
      return a === b ? `${label} stayed at ${num(b)}` : `${label} ${b > a ? 'rose' : 'fell'} from ${num(a)} to ${num(b)}`;
    });
    const few = now.notes.attendance && !['attCs', 'attJy', 'attAdult'].some(f => has(now.mine[f])) && now.notes.attendance.days < 48 ? ` The ${year} average is taken from the ${now.notes.attendance.days} service days recorded.` : '';
    t.attendance = [`${trend(all, 'The combined average Church Service attendance (Children, Junior Youth and Adult services)')}${few}`,
      moves.length ? `Compared with ${year - 1}, average attendance at ${joined(moves)}.` : ''].filter(Boolean).join('\n');
  }
  const mem = run(of(s => s.members));
  if (reaches(mem) && mem.length > 1) {
    const c = change(mem[mem.length - 2].v, now.members), goal = 10, by = now.by && ['', 'first', 'second', 'third'][now.by];
    const added = reg.convert.total + reg.naming.total;
    // A count taken during the year is not judged by what a whole year should bring.
    t.remarks = [`${trend(mem, "The Congregation's total membership")} ${by ? `The ${year} figure is as at the end of the ${by} quarter.` : c !== null && c >= goal ? `This meets the target of ${goal}% annual growth.` : `The target is ${goal}% annual growth.`}`,
      added || reg.departed.total ? `During the year under review, ${joined([reg.convert.total && `${num(reg.convert.total)} new convert${reg.convert.total === 1 ? ' was' : 's were'} received${sexes(reg.convert)}`, reg.naming.total && `${num(reg.naming.total)} birth${reg.naming.total === 1 ? ' was' : 's were'} recorded${sexes(reg.naming)}`, reg.departed.total && `${num(reg.departed.total)} member${reg.departed.total === 1 ? '' : 's'} died`].filter(Boolean))}.` : ''].filter(Boolean).join('\n');
  }
  const say = (kind, one, many) => { const c = reg[kind]; return c.total ? (c.total === 1 ? one(c) : many(c)) : ''; };
  t.marriages = say('marriage', () => 'One (1) marriage was registered in the Congregation.', c => `${wordNum(c.total)} marriages were registered in the Congregation.`);
  t.births = say('naming', c => `There was one (1) naming ceremony for members in the year${sexes(c)}.`, c => `There were ${both(c.total)} naming ceremonies for members in the year${sexes(c)}.`);
  t.converts = say('convert', c => `One (1) new convert has been recorded for the year under review${sexes(c)}.`, c => `A total of ${both(c.total)} new converts has been recorded for the year under review${sexes(c)}.`);
  t.baptism = say('baptism', c => `One (1) person${sexes(c)} was baptized during the year under review.`, c => `${wordNum(c.total)} persons${sexes(c)} were baptized during the year under review.`);
  t.confirmation = say('confirmation', c => `One (1) person${sexes(c)} was confirmed during the year under review.`, c => `${wordNum(c.total)} persons${sexes(c)} were confirmed during the year under review.`);
  t.departed = say('departed', () => 'One (1) member was called into eternity during the year under review. We thank God for this life and service to the Church, and we pray that the departed soul may rest in perfect peace.',
    c => `${wordNum(c.total)} members were called into eternity during the year under review. We thank God for their lives and service to the Church, and we pray that their souls may rest in perfect peace.`);
  const roll = REG.departedRoll(year);
  const table = list => ['No. | Name | Date of Death | Place of Burial | Date Buried', ...list.map((r, i) => [`${i + 1}.`, r.name, longDay(r.date), r.buriedAt, longDay(r.buriedOn)].map(cell).join(' | '))].join('\n');
  const pres = roll.filter(r => r.presbyter);
  t.departedPresbyters = pres.length ? `Out of this number, ${inWords(pres.length)} ${pres.length === 1 ? 'was a Presbyter' : 'were Presbyters'}, whose details are as follows:\n${table(pres)}` : '';
  const unnamed = reg.departed.total - roll.length;
  t.departedRoll = roll.length ? table(roll) + (unnamed > 0 ? `\n\n${unnamed === 1 ? 'The name of one other member is' : `The names of ${inWords(unnamed)} other members are`} not listed here.` : '') : '';
  t.fundraising = harvestText(year);
  const list = bodies(writtenOf(year));
  list.forEach(b => { t[bodyKey(b)] = bodyText(year, b); });
  // Only those this report writes about; a group left out sends its own.
  const late = bodies().filter(b => !leftOut(bodyKey(b), b.type) && conferenceStatus(conferenceRow(year, b.type, b.id)) !== 'submitted');
  t.notReceived = late.length ? `When this report was prepared, the ${year} annual report had not been received from the following.${late.some(b => t[bodyKey(b)]) ? ' Where something is said of them above, it is from what they had entered so far.' : ''}\n${late.map(b => `- ${b.name}`).join('\n')}` : '';
  return t;
}

// ---------- the draft ----------
// The District asked for the 2026 report by 11 January 2027. Other years have no
// date until the Clerk puts one in.
const dueFor = (year, row) => (row && typeof row.due === 'string' ? row.due : Number(year) === 2026 ? '2027-01-11' : '');
const rowFor = year => db.findOne(COLLECTION, r => Number(r.year) === Number(year));
function partList(year) {
  return PARTS.flatMap(p => (p.key !== 'bodies' ? [p] : bodies(writtenOf(year)).map(b => ({ key: bodyKey(b), title: b.name, h: 2, body: true, type: b.type, in: ['district'],
    group: 'Update on Committee and Group Activities', status: conferenceStatus(conferenceRow(year, b.type, b.id)) }))
    // One whose report has not come, and who has entered nothing, is named under
    // "Reports not received". It is not the Clerk's to write.
    .map(p => ({ ...p, optional: p.status !== 'submitted' }))));
}

async function draft(year) {
  year = Number(year);
  const typed = await districtTyped(year), none = { days: [], members: null }, stats = {};
  for (let y = year - 3; y <= year; y++) stats[y] = yearStats(y, y === year ? typed : await districtTyped(y).catch(() => none));
  const row = rowFor(year) || {}, mine = row.text || {}, basis = row.basis || {}, out = row.out || {};
  const last = (rowFor(year - 1) || {}).text || {};
  // Groups send the District their own reports, so they start left out.
  const leftOut = (key, type) => (Object.prototype.hasOwnProperty.call(out, key) ? !!out[key] : type === 'group');
  const auto = autoTexts(year, stats, leftOut);
  const parts = partList(year).map(p => {
    const own = Object.prototype.hasOwnProperty.call(mine, p.key), app = auto[p.key] || '';
    return { ...p, text: own ? mine[p.key] : app, own, app, moved: own && (basis[p.key] || '') !== app, leftOut: leftOut(p.key, p.type),
      start: last[p.key] ? { text: last[p.key], from: String(year - 1) } : WORDING[p.key] ? { text: WORDING[p.key](year), from: '' } : null };
  });
  parts.forEach(p => { p.empty = p.figures ? stats[year].gaps.length > 0 : !String(p.text).trim(); });
  return { year, parts, stats, gathered: gather(year), due: dueFor(year, row), sentAt: row.sentAt || null, sentBy: row.sentBy || '', signed: officers(year), updatedAt: row.updatedAt || null };
}

// `was`: what the page showed for each changed part (the Clerk's own text, or null
// where it was the app's); `statsWas` and `dueWas` the same. Where the record has
// moved on, somebody else saved: that part is not written and is named in `clash`.
// The rest is saved.
function save(year, body) {
  year = Number(year);
  const row = rowFor(year) || {}, text = { ...(row.text || {}) }, basis = { ...(row.basis || {}) }, out = { ...(row.out || {}) };
  const all = partList(year), known = new Set(all.filter(p => !p.figures).map(p => p.key)), names = new Set(all.map(p => p.key));
  const was = body.was || {}, clash = [], none = v => (v === undefined || v === '' ? null : v);
  const held = k => (Object.prototype.hasOwnProperty.call(text, k) ? text[k] : null);
  Object.entries(body.text || {}).forEach(([k, v]) => {
    if (!known.has(k)) return;
    const mine = v === null ? null : String(v).replace(/\r\n/g, '\n').slice(0, 40000);
    if (held(k) !== (was[k] === undefined ? null : was[k]) && held(k) !== mine) { clash.push(k); return; }
    if (mine === null) { delete text[k]; delete basis[k]; return; }
    text[k] = mine;
    basis[k] = String((body.basis || {})[k] || '').slice(0, 40000);
  });
  Object.entries(body.out || {}).forEach(([k, v]) => { if (names.has(k)) out[k] = !!v; });
  const patch = { text, basis, out };
  if (body.due !== undefined) {
    if (body.due && !isDay(body.due)) return { status: 400, error: 'That due date is not a real day.' };
    if (body.dueWas !== undefined && dueFor(year, row) !== (body.dueWas || '') && dueFor(year, row) !== (body.due || '')) clash.push('due');
    else patch.due = body.due || '';
  }
  const figures = [], saved = y => ((db.findOne('church_year_stats', x => Number(x.year) === y) || {}).figures || {});
  const label = f => (CATS.filter(([k]) => f === `${k}M` || f === `${k}F`).map(([, l]) => `${l}, ${f.endsWith('M') ? 'male' : 'female'}`)[0])
    || { communicants: 'Communicants', nonCommunicants: 'Non-communicants' }[f] || 'Average attendance';
  for (const [y, set] of Object.entries(body.stats || {})) {
    if (!(Number(y) >= year - 3 && Number(y) <= year)) continue;
    for (const [f, v] of Object.entries(set || {})) {
      if (!STAT_FIELDS.includes(f)) continue;
      const n = has(v) ? Number(String(v).replace(/,/g, '')) : null;
      if (n !== null && !(Number.isInteger(n) && n >= 0 && n < 1000000)) return { status: 400, error: `${label(f)}, ${y}: “${v}” is not a whole number. Nothing was saved yet.` };
      const before = ((body.statsWas || {})[y] || {})[f], cur = none(saved(Number(y))[f]);
      if (before !== undefined && none(before) !== cur && cur !== n) { if (!clash.includes('stats')) clash.push('stats'); continue; }
      figures.push([Number(y), f, n]);
    }
  }
  figures.forEach(([y, f, n]) => {
    const r = db.findOne('church_year_stats', x => Number(x.year) === y), cur = { ...((r || {}).figures || {}) };
    if (n === null) delete cur[f]; else cur[f] = n;
    if (r) db.update('church_year_stats', r.id, { figures: cur }); else db.insert('church_year_stats', { year: y, figures: cur });
  });
  const rec = row.id ? db.update(COLLECTION, row.id, patch) : db.insert(COLLECTION, { year, ...patch });
  return { rec, clash };
}

// ---------- shape of a text ----------
const LABEL = /^(Subject|Objectives?|Activity|Activities|Results?|Remarks?|Recommendations?)\s*:\s*(.*)$/i;
function blocks(text) {
  const out = []; let table = null;
  const lines = String(text || '').split('\n').map(l => l.trim());
  const plain = l => !/^[*•–-]\s+/.test(l) && !LABEL.test(l);
  const row = l => l !== undefined && l.includes('|') && plain(l);
  lines.forEach((line, i) => {
    // One line with a bar in it is a sentence; two together are a table.
    if (row(line) && (table || row(lines[i + 1]))) {
      const cells = (/^\|.*\|$/.test(line) ? line.slice(1, -1) : line).split('|').map(c => c.trim());
      if (!table) out.push(table = { t: 'table', rows: [] });
      table.rows.push(cells); return;
    }
    table = null;
    if (!line) { out.push({ t: 'gap' }); return; }
    const l = line.match(LABEL);
    if (/^\*\s+/.test(line)) out.push({ t: 'head', text: line.replace(/^\*\s+/, '') });
    else if (/^[-–•]\s+/.test(line)) out.push({ t: 'item', text: line.replace(/^[-–•]\s+/, '') });
    else if (l) out.push({ t: 'label', label: `${l[1]}:`, text: l[2], subject: /^subject/i.test(l[1]) });
    else out.push({ t: 'p', text: line });
  });
  out.filter(b => b.t === 'table').forEach(b => { const w = Math.max(...b.rows.map(r => r.length)); b.rows = b.rows.map(r => [...r, ...Array(w - r.length).fill('')]); });
  return out.filter((b, i) => b.t !== 'gap' || (i && i < out.length - 1 && out[i - 1].t !== 'gap'));
}
// "Mr. Samuel Issifu, Chapel Warden" → name and position, at the LAST comma.
// A name with commas of its own can be parted from the position with a bar instead.
function person(line) {
  if (line.includes('|')) { const [name, ...rest] = line.split('|'); return { name: name.trim(), position: rest.join(' ').trim() }; }
  const t = line.trim(), i = t.lastIndexOf(',');
  return i < 1 ? { name: t, position: '' } : { name: t.slice(0, i).trim(), position: t.slice(i + 1).trim() };
}

// What a document is built from: the parts of one edition, in order.
function forDocument(d, edition) {
  const e = EDITIONS[edition] ? edition : 'district';
  const gone = new Set(d.parts.filter(p => p.leftOut).map(p => p.key));
  const parts = d.parts.filter(p => inEdition(p, e) && !p.leftOut && !gone.has(p.with) && !(p.empty && p.optional));
  return { ...d, edition: e, parts, missing: parts.filter(p => p.empty).map(p => p.title) };
}

// For the conference brochure and the workshop packs (utils/conference*.js): the
// conference edition as a PDF, or null while parts of it are still to be written.
async function conferencePdf(year) {
  const d = forDocument(await draft(year), 'conference');
  return d.missing.length ? null : require('./clerkDocument').buildClerkPdf(d);
}

module.exports = { conferencePdf, COLLECTION, EDITIONS, CATS, STAT_FIELDS, draft, save, blocks, person, forDocument, inEdition, rowFor, dueFor, bodies, longDay, inWords };
