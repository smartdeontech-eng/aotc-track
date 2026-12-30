// The written parts of the congregational report, and what feeds that report.
//
// The report is made out of the reports of the committees and groups (the user,
// 30 Dec 2026). Their figures always came through by themselves; their words did
// not, and somebody typed the congregation's from nothing. gatherWords() lays
// out what each body wrote, as a start for a person to edit. Nothing here ever
// puts it into the report by itself, or in place of something already typed.
const db = require('./db');
const { sortGroups } = require('./groupOrder');
const { submissionRow, isIn, conferenceRow, conferenceStatus } = require('./reportPeriod');

const { ACTIVITY_ROWS } = require('./districtExcel');

const FIELDS = ['preamble', 'financial', 'achievements', 'challenges', 'recommendations'];
const GATHERED = ['achievements', 'challenges', 'recommendations'];
const congregationRow = (year, quarter) => db.findOne('narratives', n => Number(n.year) === Number(year)
  && Number(n.quarter) === Number(quarter) && n.entityType === 'congregation');

function congregationWords(year, quarter) {
  const n = congregationRow(year, quarter) || {};
  return Object.fromEntries(FIELDS.map(k => [k, n[k] || '']));
}

// `was`: what the page showed when it was opened. Where the record has moved on
// since, somebody else has saved, and theirs is not written over.
function saveCongregationWords(year, quarter, words, was) {
  if (isIn(submissionRow(year, quarter, 'congregation', 0))) return { status: 423, error: 'The congregation\'s own entry for this quarter is submitted and locked. An administrator can unlock it on Quarterly Entry.' };
  const now = congregationWords(year, quarter), patch = {};
  for (const k of FIELDS) {
    if (words[k] === undefined) continue;
    const v = String(words[k]).trim();
    if (v === now[k]) continue;
    if (String(was[k] || '').trim() !== now[k].trim()) return { status: 409, words: now, error: 'Somebody else has changed this report since you opened it. Copy what you typed, then open the page again to see theirs.' };
    patch[k] = v;
  }
  const row = congregationRow(year, quarter);
  const rec = row ? db.update('narratives', row.id, patch)
    : db.insert('narratives', { year, quarter, entityType: 'congregation', entityId: 0, ownerCode: 'OG', ...patch });
  return { rec };
}

const bodies = () => [
  ...db.findAll('committees', e => e.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name))).map(e => ({ type: 'committee', id: e.id, name: e.name })),
  ...sortGroups(db.findAll('groups', e => e.active !== false)).map(e => ({ type: 'group', id: e.id, name: e.name })),
];
// "None", "Nil", "N/A" say there is nothing to carry over.
const nothing = t => !t || /^(none|nil|no|n\/?a|-+|\.+)[\s.]*$/i.test(t);

function gatherWords(year, quarter) {
  const all = db.findAll('narratives', n => Number(n.year) === Number(year) && Number(n.quarter) === Number(quarter));
  const out = { achievements: [], challenges: [], recommendations: [] };
  bodies().forEach(b => {
    const n = all.find(x => x.entityType === b.type && Number(x.entityId) === Number(b.id));
    if (!n) return;
    const final = isIn(submissionRow(year, quarter, b.type, b.id));
    GATHERED.forEach(k => { const text = String(n[k] || '').trim(); if (!nothing(text)) out[k].push({ name: b.name, text, final }); });
  });
  return out;
}

// What the report and the District Excel are made of, and how much of it is in.
function districtReadiness(year, quarter) {
  const list = bodies();
  const count = f => list.filter(f).length;
  const inQ = count(b => isIn(submissionRow(year, quarter, b.type, b.id)));
  const has = v => v !== null && v !== undefined && v !== '';
  const goals = db.findAll('goals', g => g.year === year && (g.source === 'tyrp' || g.source === 'merged') && (g.ownerType === 'committee' || g.ownerType === 'congregation'));
  const F = require('./goalRollup').figuresFor(year);
  let want = 0, got = 0;
  goals.forEach(g => (g.kpis || []).forEach((k, i) => { if (k.origin === 'so') return; want++; if (has(F.value(g, i, quarter))) got++; }));
  const plans = {}, names = {};
  db.findAll('committees', c => c.active !== false).forEach(c => { names[c.code] = c.name; });
  const acts = db.findAll('activities', a => a.year === year && (names[a.ownerCode] || a.ownerCode === 'OG'));
  acts.forEach(a => { plans[a.ownerCode] = (plans[a.ownerCode] || 0) + 1; });
  const told = new Set(db.findAll('activity_updates', u => u.year === year && u.quarter === quarter && String(u.actual || '').trim()).map(u => u.activityId));
  const actIn = acts.filter(a => told.has(a.id)).length;
  // The District's sheets have room for 20 activities of each committee.
  const over = Object.keys(plans).filter(c => plans[c] > ACTIVITY_ROWS).map(c => names[c] || c);
  const mem = db.findOne('membership_quarterly', m => m.year === year && m.quarter === quarter);
  const fin = db.findOne('finance_quarterly', f => f.year === year && f.quarter === quarter);
  const pd = db.findOne('pdbp_quarterly', p => p.year === year && p.quarter === quarter);
  const days = new Set(db.findAll('service_attendance', s => s.year === year && s.quarter === quarter).map(s => s.date)).size;
  const of = (n, t) => (n >= t && t ? 'done' : n ? 'part' : 'none');
  const yes = v => (v ? 'done' : 'none');
  const memIn = !!mem && Object.values(mem.categories || {}).some(has);
  const finIn = !!fin && Object.values(fin.earmarked || {}).some(has);
  const pdIn = !!pd && [...(pd.lands || []).map(l => l.status), ...(pd.properties || []).map(p => p.insured)].some(has);
  return [
    { label: 'Committee and group reports', state: of(inQ, list.length), detail: `${inQ} of ${list.length} submitted`, href: '/reports.html' },
    ...(quarter === 4 ? [(n => ({ label: 'Annual reports for the Conference', state: of(n, list.length), detail: `${n} of ${list.length} submitted`, href: '/annual-reports.html' }))(count(b => conferenceStatus(conferenceRow(year, b.type, b.id)) === 'submitted'))] : []),
    { label: 'Goal figures', state: of(got, want), detail: `${got} of ${want} entered`, href: '/entry.html' },
    { label: 'Committee activities', state: of(actIn, acts.length), detail: `${actIn} of ${acts.length} updated for the quarter${over.length ? `. The District's sheet holds ${ACTIVITY_ROWS} for each committee, so some are left out for ${over.join(', ')}` : ''}`, href: '/entry.html' },
    { label: 'Membership numbers', state: yes(memIn), detail: memIn ? 'Entered' : 'Not entered yet. Administration and Human Resource Management enters them', href: '/entry.html' },
    { label: 'Sunday attendance', state: yes(days), detail: days ? `${days} service day${days === 1 ? '' : 's'} recorded` : 'Nothing recorded yet', href: '/attendance.html' },
    { label: 'Finance figures', state: yes(finIn), detail: finIn ? 'Entered' : 'Not entered yet. The Finance Committee enters them', href: '/entry.html' },
    { label: 'Lands and properties', state: yes(pdIn), detail: pdIn ? 'Entered' : 'Not entered yet. Physical Development, Building and Property enters them', href: '/entry.html' },
  ];
}

module.exports = { congregationWords, saveCongregationWords, gatherWords, districtReadiness };
