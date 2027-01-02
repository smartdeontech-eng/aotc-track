// The Congregational Conference: who comes, the workshop groups and the papers
// they review, the order of proceedings, the minutes, the decisions taken and
// what the Session did with them (Jan 2027).
//
// Modelled on the 35th Conference's brochure. One conference for each year
// under review: the 2026 conference is the 36th and sits in January 2027.
//
//   congconf_conferences  one row a year: date, theme, programme, who helps
//   congconf_delegates    everybody expected or present, and their workshop group
//   congconf_workshops    the groups (Andrew, Peter…), their report and its presentation
//   congconf_papers       what goes in the brochure, and which group reviews it
//   congconf_reviews      one group's answers on one paper
//   congconf_sections     the minutes, one row a heading
//   congconf_decisions    recommendations and motions, and the Session's answer
//   congconf_matters      matters arising out of the last conference
//
// Who may do what:
//   the Clerk and administrators      everything
//   helpers named on the conference   'arrivals' (the register) or 'minutes'
//   a committee or group's secretary  its own delegates and its own accounts
//   members of a workshop group       read its papers, write its report until it is sent
'use strict';

const db = require('./db');
const { toDayKey, toLocalDate } = require('./dates');
const { personGroup } = require('./scope');
const { isDisabled, activeUsers } = require('./accountStatus');
const { classify, phoneKey } = require('./audiences');
const { sortGroups } = require('./groupOrder');
const { conferenceRow, conferenceStatus } = require('./reportPeriod');

const C = {
  conf: 'congconf_conferences', del: 'congconf_delegates', ws: 'congconf_workshops', pap: 'congconf_papers',
  rev: 'congconf_reviews', sec: 'congconf_sections', dec: 'congconf_decisions', mat: 'congconf_matters',
};
const LONG = 20000;
const clean = (v, max = 300) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, max);
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && toDayKey(toLocalDate(v)) === String(v);
const isTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const today = () => toDayKey(new Date());
const plusDays = (key, n) => { const d = toLocalDate(key); d.setDate(d.getDate() + n); return toDayKey(d); };
// One point a line, as people type them; "1." or "-" in front is dropped.
// "A. " is dropped only when the lines run a, b, c: otherwise it is somebody's initial.
const points = text => {
  const lines = String(text || '').split('\n').map(s => s.trim()).filter(Boolean), lettered = lines.map(s => (/^([A-Za-z])\.\s/.exec(s) || [])[1]).filter(Boolean);
  const listed = lettered.length > 1 && lettered.every((c, i) => c.toLowerCase().charCodeAt(0) === 97 + i);
  return lines.map(s => (listed ? s.replace(/^[A-Za-z]\.\s+/, '') : s).replace(/^(?:[-–•▪*\uF0B7§]|o(?=\t)|\(?[0-9]{1,2}[.)]|\([A-Za-z]\)|[a-z]\))\s+/, '').trim()).filter(Boolean);
};
const isNil = text => /^(nil|none|n\/a)\.?$/i.test(String(text || '').trim());
const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const conferenceNumber = year => Number(year) - 1990; // the 34th was for 2024, the 35th for 2025
const conferenceName = conf => `${ordinal(conf.number)} Congregational Conference`;

// ---- What last year's conference looked like ------------------------------------
const PROGRAMME = [
  ['07:00', '', 'Arrival and Registration of Delegates', 'Officials'],
  ['07:30', 'Official Opening', 'Opening Devotion', 'District Minister'],
  ['', '', 'Constitution of Conference', 'District Minister'],
  ['', '', 'Welcome Address', 'Senior Presbyter'],
  ['', '', 'Approval of Order of Proceedings', 'Session Clerk'],
  ['', '', 'Roll of Delegates', 'Session Clerk'],
  ['', '', 'Review of the minutes of the last Conference', 'Session Clerk'],
  ['', '', 'Conference Photograph', 'All Present'],
  ['08:30', '', 'Breakfast', 'Officials'],
  ['09:00', '', 'Matters Arising out of the last Conference (Session Decisions Review)', 'Session Clerk'],
  ['', '', 'Sessional Address', 'District Minister'],
  ['', '', 'Prayer 1', ''],
  ['', '', 'Session Clerk’s Annual Report', 'Session Clerk'],
  ['10:00', '', 'Break', ''],
  ['10:10', '', 'Workshop Reports', 'Workshop Committees'],
  ['', '', 'Good of the Church', 'All to Discuss'],
  ['', '', 'Remission to District Session', 'District Minister'],
  ['', '', 'Any other Business', 'District Minister'],
  ['12:30', '', 'Lunch', 'Officials'],
  ['13:30', '', 'Prayer 2', ''],
  ['14:20', '', 'Conference Recommendations to Session', 'Session Clerk'],
  ['', '', 'Evaluation', 'District Minister'],
  ['14:40', '', 'Service for the Roll of the Faithful Departed', 'District Minister'],
  ['', '', 'Communion Service', 'District Minister'],
  ['', '', 'Closing', 'District Minister'],
];
// The headings of the minutes. `auto`: the app writes the rest of it.
// `motion`: accepted on somebody's motion.
const SECTIONS = [
  ['arrival', 'Arrival and Registration', {}],
  ['devotion', 'Opening Devotion', {}],
  ['constitution', 'Constitution of Conference', {}],
  ['welcome', 'Welcome Address', {}],
  ['programme', 'Approval of Order of Proceedings', { motion: true }],
  ['roll', 'Roll of Delegates', { auto: 'roll' }],
  ['lastminutes', 'Review of the Minutes of the Last Conference', { motion: true }],
  ['breakfast', 'Breakfast', {}],
  ['reconstituted', 'Reconstitution of Conference', {}],
  ['matters', 'Matters Arising out of the Last Conference', { auto: 'matters' }],
  ['sessional', 'District Minister’s Sessional Address', { motion: true }],
  ['prayer1', 'Prayer 1', {}],
  ['clerkreport', 'Session Clerk’s Annual Report', { motion: true }],
  ['break', 'Mobility Break', {}],
  ['workshops', 'Presentation of Reports from Workshop Groups', { auto: 'workshops' }],
  ['motions', 'Other Motions from the Floor', { auto: 'motions' }],
  ['lunch', 'Lunch Break', {}],
  ['reconstituted2', 'Reconstitution of Conference after Lunch', {}],
  ['good', 'Good of the Church', {}],
  ['aob', 'Any Other Business', {}],
  ['remission', 'Remission to District Session', { auto: 'remission' }],
  ['briefing', 'District Minister’s Briefing', {}],
  ['prayer2', 'Prayer 2', {}],
  ['recommendations', 'Conference Recommendations to Session', { auto: 'recommendations', motion: true }],
  ['evaluation', 'Evaluation', {}],
  ['departed', 'Service for the Roll of the Faithful Departed', { auto: 'departed' }],
  ['communion', 'Communion Service', {}],
  ['closing', 'Closing', { motion: true }],
];
const QUESTIONS = {
  report: [
    ['commend', 'What was commendable about the committee or group and its activities, as captured in the report?', 'Commendable'],
    ['objectives', 'Review and update on the objectives set by the group for the year.', 'Objectives'],
    ['comments', 'Any area of the report you may want to comment on for the good of the Church, with your suggestions for dealing with it. Include specific issues you want the Conference to consider.', 'Comments and suggestions'],
    ['missing', 'Issues you expected in the report that did not feature, or what you would like the committee or group to improve upon.', 'Missing, or to improve'],
    ['recommend', 'Recommendations for consideration by Session.', 'Recommendations to Session'],
  ],
  accounts: [
    ['commend', 'What was commendable about the financial statement?', 'Commendable'],
    ['comments', 'Any area of the financial statement you may want to comment on for the good of the Church, with your suggestions for dealing with it.', 'Comments and suggestions'],
    ['missing', 'Issues you expected in the financial statement that did not feature.', 'Missing'],
  ],
};
// Addresses and the Clerk's report are reviewed with the same five questions.
const questionsFor = paper => QUESTIONS[paper.kind === 'accounts' ? 'accounts' : 'report'];
const PAPER_KINDS = { minutes: 'Minutes', address: 'Address', clerk: 'Session Clerk’s report', report: 'Annual report', accounts: 'Accounts', other: 'Other paper' };
const GROUP_NAMES = ['Andrew', 'Bartholomew', 'John', 'Matthew', 'Luke', 'Peter', 'James', 'Philip', 'Thomas', 'Simon', 'Jude', 'Matthias'];
const DUTIES = { arrivals: 'Register of arrivals', minutes: 'Minutes and decisions' };
const BODY_TYPES = { agent: 'Agents', presbyter: 'Presbyters', group: '', committee: '', office: '', administration: 'Church Administration', guest: 'In attendance' };
const DESIGNATIONS = ['Delegate', 'Official', 'In attendance'];
const OUTCOMES = { pending: 'Not taken yet', carried: 'Accepted', amended: 'Accepted as amended', lost: 'Not accepted', withdrawn: 'Withdrawn' };
const ANSWERS = { upheld: 'Upheld', amended: 'Upheld and amended', declined: 'Not upheld', deferred: 'Deferred' };

// ---- Finding things --------------------------------------------------------------
const byOrder = (a, b) => (a.order || 0) - (b.order || 0) || a.id - b.id;
const ofYear = (coll, year) => db.findAll(coll, r => Number(r.year) === Number(year)).sort(byOrder);
const conference = year => db.findOne(C.conf, c => Number(c.year) === Number(year));
const one = (coll, year, id) => { const r = db.findById(coll, Number(id)); return r && Number(r.year) === Number(year) ? r : null; };
const nextOrder = rows => rows.reduce((m, r) => Math.max(m, r.order || 0), 0) + 1;
function bodies() {
  return [
    ...sortGroups(db.findAll('groups', g => g.active !== false)).map(g => ({ type: 'group', id: Number(g.id), code: g.code, name: g.name })),
    ...db.findAll('committees', c => c.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name))).map(c => ({ type: 'committee', id: Number(c.id), code: c.code, name: c.name })),
  ];
}
const bodyOf = (type, id) => bodies().find(b => b.type === type && b.id === Number(id)) || null;
const reviewOf = (workshopId, paperId) => db.findOne(C.rev, r => Number(r.workshopId) === Number(workshopId) && Number(r.paperId) === Number(paperId));
const hasWords = rev => !!rev && Object.values(rev.answers || {}).some(t => String(t || '').trim());

// ---- Who is asking ---------------------------------------------------------------
const manager = user => !!user && (['admin', 'localadmin'].includes(user.role) || (user.permissions || []).includes('approvals.manage'));
function whoIs(year, user) {
  const conf = conference(year);
  const mine = personGroup(user).filter(u => !isDisabled(u));
  const ids = new Set(mine.map(u => Number(u.id)));
  const isManager = manager(user);
  const duties = new Set(isManager ? Object.keys(DUTIES) : ((conf && conf.staff) || []).filter(s => ids.has(Number(s.userId))).flatMap(s => s.duties || []));
  const delegate = ofYear(C.del, year).find(d => d.userId && ids.has(Number(d.userId))) || null;
  const all = isManager || mine.some(u => (u.permissions || []).includes('congregation.manage'));
  const own = all ? bodies() : bodies().filter(b => mine.some(u => u.entity && u.entity.type === b.type && Number(u.entity.id) === b.id && (u.permissions || []).includes('entry.manage')));
  return {
    manager: isManager, arrivals: duties.has('arrivals'), minutes: duties.has('minutes'), helper: duties.size > 0,
    delegate, workshopId: delegate && delegate.workshopId && conf && conf.groupsShared ? Number(delegate.workshopId) : null,
    bodies: own, everyBody: all, overseer: isManager || (user && user.role === 'minister'),
    actsFor: (type, id) => own.some(b => b.type === type && b.id === Number(id)),
  };
}
const sat = conf => !!conf && !!conf.date && today() >= conf.date;
// Workshop reports are the group's own until the day, unless the Clerk shares them.
const reportsOpen = conf => sat(conf) || !!(conf && conf.reportsShared);
function canReadWorkshop(who, conf, ws) {
  if (who.manager || who.workshopId === Number(ws.id)) return true;
  return ws.status === 'submitted' && (who.minutes || who.overseer || (reportsOpen(conf) && !!who.delegate));
}
function canWriteWorkshop(who, ws) { return ws.status !== 'submitted' && (who.manager || who.workshopId === Number(ws.id)); }
function canReadPaper(who, conf, paper) {
  if (who.manager || who.overseer) return true;
  if (paper.workshopId && who.workshopId === Number(paper.workshopId)) return true;
  if (paper.bodyType && who.actsFor(paper.bodyType, paper.bodyId)) return true;
  return !!conf.brochureShared && (!!who.delegate || who.helper || who.bodies.length > 0);
}

// ---- Setting one up ----------------------------------------------------------------
function create(year, body, by) {
  const date = isDay(body.date) ? body.date : '';
  const conf = db.insert(C.conf, {
    year: Number(year), number: Number(body.number) || conferenceNumber(year), date,
    startTime: isTime(body.startTime) ? body.startTime : '07:00', venue: clean(body.venue, 160) || 'AOTC Chapel',
    theme: clean(body.theme, 300), scripture: clean(body.scripture, 120),
    delegatesDue: date ? plusDays(date, -14) : '', reviewsDue: date ? plusDays(date, -3) : '', perBody: 3, perCommittee: 3, staff: [],
    programme: PROGRAMME.map(([time, section, item, who], i) => ({ id: i + 1, time, section, item, who })),
    groupsShared: false, reportsShared: false, brochureShared: false, minutesStatus: 'draft', minutesShared: false,
    recordedBy: '', confirmedBy: '', createdBy: by,
  });
  SECTIONS.forEach(([key, title, more], i) => db.insert(C.sec, { year: conf.year, key, title, order: i + 1, auto: more.auto || '', motion: !!more.motion, time: '', body: '', movedBy: '', secondedBy: '', rev: 0 }));
  carryMatters(conf.year);
  fillPapers(conf.year);
  return conf;
}
const allowed = (conf, type) => (type === 'committee' && conf.perCommittee) || conf.perBody || 3;
// Last year's recommendations come back as this year's Matters Arising, with
// what the Session has said and done on each.
function answerText(d) {
  const first = d.answer ? ANSWERS[d.answer] : '';
  return [first && first !== 'Upheld' ? `${first}.` : '', clean(d.response, LONG), !d.response && d.progress === 'done' ? 'Done' : ''].filter(Boolean).join(' ');
}
function carryMatters(year) {
  const have = new Set(ofYear(C.mat, year).map(m => Number(m.decisionId)).filter(Boolean));
  let order = nextOrder(ofYear(C.mat, year)), n = 0;
  // The 35th was held before the app kept conferences.
  const same = new Set(ofYear(C.mat, year).map(m => String(m.issue).trim().toLowerCase()));
  if (Number(year) === 2026 && !recommendations(2025).length) {
    const typed = new Set(ofYear(C.mat, year).map(m => m.from).filter(Boolean));
    require('./conference35').forEach((issue, i) => {
      const from = `35:${i + 1}`; if (typed.has(from)) return;
      db.insert(C.mat, { year: 2026, order: order++, issue, response: '', discussion: '', agreed: '', decisionId: null, from }); n++;
    });
  }
  recommendations(Number(year) - 1).forEach(d => {
    // The Session's answer came after this year was set up: it fills an empty response.
    const old = have.has(Number(d.id)) && ofYear(C.mat, year).find(m => Number(m.decisionId) === Number(d.id));
    if (old && !old.response && answerText(d)) { db.update(C.mat, old.id, { response: answerText(d), issue: finalText(d), rev: Number(old.rev || 0) + 1 }); n++; }
    if (have.has(Number(d.id)) || same.has(finalText(d).trim().toLowerCase())) return;
    db.insert(C.mat, { year: Number(year), order: order++, issue: finalText(d), response: answerText(d), discussion: '', agreed: '', decisionId: d.id });
    n++;
  });
  return n;
}
// The words that stand: as the Session amended it, else as the Conference did.
const finalText = d => (d.answer === 'amended' && d.sessionText) || (d.outcome === 'amended' && d.amendment) || d.text;
const recommendations = year => ofYear(C.dec, year).filter(d => d.forSession && ['carried', 'amended'].includes(d.outcome));

// What the Conference sends on to the District Session, as the 35th did on the Constitution.
const remissions = year => ofYear(C.dec, year).filter(d => d.forDistrict && ['carried', 'amended'].includes(d.outcome));
// The 35th's recommendations, as they now stand under this year's Matters Arising.
const lastTyped = year => (recommendations(Number(year) - 1).length ? [] : ofYear(C.mat, year).filter(m => m.from));

// The brochure's papers, in its order. Adds only what is not there yet.
function fillPapers(year) {
  const have = ofYear(C.pap, year); let order = nextOrder(have), n = 0;
  const key = p => [p.kind, p.slot || '', p.bodyType || '', p.bodyId || ''].join(':');
  const seen = new Set(have.map(key));
  const last = ordinal(((conference(year) || {}).number || conferenceNumber(year)) - 1);
  const add = p => { if (seen.has(key(p))) return; seen.add(key(p)); db.insert(C.pap, { year: Number(year), order: order++, workshopId: null, source: '', inBrochure: true, ...p }); n++; };
  add({ kind: 'minutes', slot: 'last-minutes', title: `Minutes of the ${last} Congregational Conference` });
  add({ kind: 'minutes', slot: 'last-recommendations', title: `Recommendations of the ${last} Congregational Conference` });
  add({ kind: 'address', slot: 'senior-presbyter', title: 'Senior Presbyter’s Welcome Address' });
  add({ kind: 'address', slot: 'district-minister', title: 'District Minister’s Address' });
  add({ kind: 'clerk', slot: 'clerk', title: 'Session Clerk’s Annual Report' });
  bodies().forEach(b => add({ kind: 'report', bodyType: b.type, bodyId: b.id, title: b.name }));
  add({ kind: 'accounts', slot: 'congregation', title: 'AOT Congregation: accounts and budget' });
  bodies().filter(b => b.type === 'group').forEach(b => add({ kind: 'accounts', bodyType: b.type, bodyId: b.id, title: `${b.name}: accounts` }));
  return n;
}
// Is the paper in? An annual report counts once its committee or group submits it.
function paperState(year, p) {
  if (p.source === 'file' || p.source === 'text') return 'in';
  if (p.kind === 'report' && p.bodyType) return conferenceStatus(conferenceRow(year, p.bodyType, p.bodyId)) === 'submitted' ? 'in' : 'waiting';
  if (p.kind === 'clerk') return 'page';       // made on its own page
  if (p.slot === 'last-recommendations' && lastTyped(year).length) return 'page';
  // Last year's minutes are a paper here only once they are final.
  if (p.kind === 'minutes' && (conference(Number(year) - 1) || {}).minutesStatus === 'final' && (p.slot !== 'last-recommendations' || recommendations(Number(year) - 1).length)) return 'page';
  return 'waiting';
}

// ---- Delegates ------------------------------------------------------------------------
const TITLES = /^(rev|revd|dr|mr|mrs|ms|miss|mad|madam|ing|prof|cat|catechist|nana|elder|presby|presbyter|lt|capt|c\/inspr)$/;
const nameTokens = n => String(n || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[–—-]/g, ' ').replace(/[^a-zɛɔŋ/ ]+/g, ' ').split(/\s+/).filter(t => t.length > 1 && !TITLES.test(t));
// "Mr. Emmanuel Yaw Adjei-Twum" and "Emmanuel Adjei Twum" are one person: every
// word of the shorter name is in the longer, and there are at least two.
function sameName(a, b) {
  const x = nameTokens(a), y = nameTokens(b);
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 2 && s.every(t => l.includes(t));
}
// The account to go with a name from a roster: same phone or email, and the
// names agree (phones are shared in families). Fixed here, once, by whoever
// adds the delegate; the person cannot change it by editing their own phone.
function accountFor(person, users) {
  const ph = phoneKey(person.phone), em = String(person.email || '').trim().toLowerCase();
  const hit = users.find(u => ((ph && phoneKey(u.phone) === ph) || (em && String(u.email || '').trim().toLowerCase() === em)) && sameName(u.name, person.name));
  return hit ? Number(hit.linkedTo || hit.id) : null;
}
function addDelegate(year, d) {
  const rows = ofYear(C.del, year);
  const name = clean(d.name, 100);
  if (!name) return { error: 'Type the person’s name.' };
  const twin = rows.find(r => (d.memberId && Number(r.memberId) === Number(d.memberId)) || sameName(r.name, name) || String(r.name).trim().toLowerCase() === name.toLowerCase());
  if (twin && !(d.force && !(d.memberId && Number(twin.memberId) === Number(d.memberId)) && twin.name.trim().toLowerCase() !== name.toLowerCase())) return { error: `${twin.name} is already on the list, for ${twin.bodyName}.`, twin, similar: twin.name.trim().toLowerCase() !== name.toLowerCase() && !(d.memberId && Number(twin.memberId) === Number(d.memberId)) };
  const taken = d.userId && rows.some(r => Number(r.userId) === Number(d.userId)); // one login, one person
  return { rec: db.insert(C.del, {
    year: Number(year), order: nextOrder(rows), name, position: clean(d.position, 80), bodyType: d.bodyType, bodyId: d.bodyId ? Number(d.bodyId) : null, bodyName: clean(d.bodyName, 120),
    memberId: d.memberId ? Number(d.memberId) : null, userId: d.userId && !taken ? Number(d.userId) : null, phone: clean(d.phone, 30),
    designation: DESIGNATIONS.includes(d.designation) ? d.designation : 'Delegate', present: false, arrivedAt: '', workshopId: null, workshopRole: '', addedBy: clean(d.addedBy, 100),
  }) };
}
// The ministers, catechists, presbyters, and the heads and secretaries of every
// body, from the rosters. Somebody serving in several places comes once.
function fillDelegates(year, by) {
  const SM = require('./sessionMinutes');
  const conf = conference(year), users = activeUsers();
  let added = 0, already = 0; const similar = [];
  const put = d => { const r = addDelegate(year, { ...d, userId: accountFor(d, users), addedBy: by }); if (r.rec) added++; else if (r.twin) { already++; if (r.similar) similar.push(`${d.name} (${d.bodyName}), because ${r.twin.name} is there for ${r.twin.bodyName}`); } return r; };
  db.findAll('session_members', m => m.active !== false).sort(SM.byRank).forEach(m => {
    const agent = SM.memberKind(m) === 'agent';
    put({ name: SM.displayName(m), phone: m.phone, email: m.email, position: m.position && m.position !== 'Member' ? m.position : agent ? 'Agent' : 'Presbyter', bodyType: agent ? 'agent' : 'presbyter', bodyName: agent ? 'Agents' : 'Presbyters' });
  });
  const RANK = ['chairs', 'secretaries', 'coordinators', 'finsecs', 'assistants', 'vicechairs'];
  bodies().forEach(b => {
    let room = allowed(conf, b.type) - ofYear(C.del, year).filter(d => d.bodyType === b.type && Number(d.bodyId) === b.id).length;
    const heads = db.findAll('members', m => m.entityType === b.type && Number(m.entityId) === b.id && m.active !== false && m.status !== 'archived')
      .map(m => ({ m, r: Math.min(...classify(m.position, null).map(k => RANK.indexOf(k)).filter(i => i >= 0), 99) })).filter(x => x.r < 99).sort((a, c) => a.r - c.r);
    heads.forEach(({ m }) => { if (room > 0 && put({ name: m.name, phone: m.phone, email: m.email, memberId: m.id, position: m.position, bodyType: b.type, bodyId: b.id, bodyName: b.name }).rec) room--; });
  });
  return { added, already, similar };
}
// The roll as it is read out. `called` is the number somebody typed when the
// roll was called, at conf.rollCall.time; `present` is how many of the body are
// on the register of arrivals by now. The two differ when people come later,
// which the 35th Conference asked the minutes to make plain.
const OFFICES = ['Choir Master', 'Internal Auditor', 'Legal Adviser'];
function roll(year) {
  // Final minutes keep the roll as it stood, whatever committees come later.
  const held = conference(year) || {}; if (held.minutesStatus === 'final' && held.frozen && held.frozen.roll) return held.frozen.roll;
  const counts = (held.rollCall || {}).counts || {};
  const del = ofYear(C.del, year), rows = [];
  const add = (key, label, list, always) => { if (list.length || always || counts[key] != null) rows.push({ key, name: label, expected: list.length, present: list.filter(d => d.present).length, called: counts[key] == null ? null : counts[key] }); };
  const of = (...t) => del.filter(d => t.includes(d.bodyType));
  add('agent', 'Agents', of('agent'), true); add('presbyter', 'Presbyters', of('presbyter'), true);
  bodies().forEach(b => add(`${b.type}:${b.id}`, b.name, del.filter(d => d.bodyType === b.type && Number(d.bodyId) === b.id), true));
  const office = d => String(d.bodyName || d.position).trim(), low = s => s.toLowerCase();
  const names = new Map(OFFICES.map(n => [low(n), n])); of('office').forEach(d => { if (!names.has(low(office(d)))) names.set(low(office(d)), office(d)); });
  names.forEach((n, k) => add(`office:${k}`, n, of('office').filter(d => low(office(d)) === k), true));
  // A body archived since: its people, and the number typed for it, still count.
  const live = new Set(bodies().map(b => `${b.type}:${b.id}`)), goneNames = new Map();
  del.filter(d => ['group', 'committee'].includes(d.bodyType)).forEach(d => { const k = `${d.bodyType}:${d.bodyId}`; if (!live.has(k)) goneNames.set(k, d.bodyName); });
  Object.keys(counts).forEach(k => { const m = /^(group|committee):(\d+)$/.exec(k); if (m && !live.has(k) && !goneNames.has(k)) goneNames.set(k, (db.findById(`${m[1]}s`, Number(m[2])) || {}).name || 'A body no longer in the app'); });
  goneNames.forEach((n, k) => add(k, n, del.filter(d => `${d.bodyType}:${d.bodyId}` === k)));
  add('administration', 'Church Administration', of('administration'), true); add('guest', 'In attendance', of('guest'));
  return rows;
}
// Appendix A's order: agents, presbyters, groups, committees, offices, staff, guests.
function delegatesInOrder(year) {
  const pos = new Map(bodies().map((b, i) => [`${b.type}:${b.id}`, i]));
  const k = d => ({ agent: 0, presbyter: 1000, group: 2000, committee: 2000, office: 4000, administration: 5000, guest: 6000 }[d.bodyType] ?? 4000) + (pos.has(`${d.bodyType}:${d.bodyId}`) ? pos.get(`${d.bodyType}:${d.bodyId}`) : 500);
  return ofYear(C.del, year).sort((a, b) => k(a) - k(b) || byOrder(a, b));
}

// ---- Workshop groups ----------------------------------------------------------------
// Ministers, catechists and the Session Clerk are not put in groups: they preside
// and their own papers are reviewed. Officials and guests are not delegates.
const inWorkshops = d => d.designation === 'Delegate' && d.bodyType !== 'agent' && !/session clerk/i.test(d.position || '');
const toReview = p => ['report', 'accounts', 'clerk'].includes(p.kind) || p.slot === 'district-minister';
const ownPaper = (d, p) => !!p.bodyType && p.bodyType === d.bodyType && Number(p.bodyId) === Number(d.bodyId);
// A person may also sit on a body other than the one they represent here. Read
// once for a whole list: 90 people against every roster is slow one by one.
function interestsOf() {
  const roster = db.findAll('members').map(m => ({ m, body: `${m.entityType}:${Number(m.entityId)}` }));
  return d => {
    const list = new Set(d.bodyId ? [`${d.bodyType}:${Number(d.bodyId)}`] : []);
    roster.forEach(({ m, body }) => { if ((d.memberId && Number(m.id) === Number(d.memberId)) || sameName(m.name, d.name)) list.add(body); });
    return list;
  };
}
function suggestGroups(year, { count, restart }, by) {
  let groups = ofYear(C.ws, year);
  if (groups.some(w => w.status === 'submitted' || w.general || w.decisions || spokenOf(year, w)) || ofYear(C.rev, year).some(hasWords)) {
    if (restart) return { error: 'The groups have started writing, so they cannot be shared out again from the beginning. Move people one at a time instead.' };
  }
  // Never more groups than can have three people each.
  const most = Math.max(2, Math.floor(ofYear(C.del, year).filter(inWorkshops).length / 3));
  const want = Math.min(GROUP_NAMES.length, Math.max(2, Math.min(Number(count) || groups.length || 6, most)));
  const unused = GROUP_NAMES.filter(n => !groups.some(w => w.name === n));
  while (groups.length < want) { db.insert(C.ws, newGroup(year, unused.shift() || `Group ${groups.length + 1}`, nextOrder(groups))); groups = ofYear(C.ws, year); }
  if (restart) {
    groups.slice(want).forEach(w => db.remove(C.ws, w.id)); groups = groups.slice(0, want);
    ofYear(C.del, year).filter(d => d.workshopId).forEach(d => db.update(C.del, d.id, { workshopId: null, workshopRole: '' }));
    ofYear(C.pap, year).filter(p => p.workshopId).forEach(p => db.update(C.pap, p.id, { workshopId: null }));
  }
  const open = groups.filter(w => w.status !== 'submitted');
  if (!open.length) return { error: 'Every group has already sent in its report.' };
  const papers = ofYear(C.pap, year).filter(toReview);
  const load = new Map(groups.map(w => [w.id, papers.filter(p => Number(p.workshopId) === w.id).length]));
  const least = (list, map) => list.slice().sort((a, b) => map.get(a.id) - map.get(b.id) || byOrder(a, b))[0];
  const give = (p, w) => { db.update(C.pap, p.id, { workshopId: w.id }); p.workshopId = w.id; load.set(w.id, load.get(w.id) + 1); };
  // One group takes all the accounts, as last year, so they are read by the same eyes.
  const accounts = papers.filter(p => p.kind === 'accounts' && !p.workshopId);
  if (accounts.length) {
    const holder = papers.find(p => p.kind === 'accounts' && p.workshopId && open.some(w => w.id === Number(p.workshopId)));
    const w = holder ? open.find(x => x.id === Number(holder.workshopId)) : open[0];
    accounts.forEach(p => give(p, w));
  }
  // A statement is short beside a report, so the accounts group starts level.
  groups.forEach(w => { const a = papers.filter(p => p.kind === 'accounts' && Number(p.workshopId) === w.id).length; if (a) load.set(w.id, load.get(w.id) - Math.floor(a / 2)); });
  papers.filter(p => !p.workshopId).forEach(p => give(p, least(open, load)));

  const people = ofYear(C.del, year).filter(inWorkshops);
  const heads = new Map(groups.map(w => [w.id, people.filter(d => Number(d.workshopId) === w.id).length]));
  const presbyters = new Map(groups.map(w => [w.id, people.filter(d => Number(d.workshopId) === w.id && d.bodyType === 'presbyter').length]));
  const interests = interestsOf();
  const conflict = (ints, w) => papers.some(p => Number(p.workshopId) === w.id && p.bodyType && ints.has(`${p.bodyType}:${Number(p.bodyId)}`));
  // Those with the fewest groups open to them are placed first.
  const waiting = people.filter(d => !d.workshopId).map(d => { const i = interests(d); return { d, i, free: open.filter(w => !conflict(i, w)) }; }).sort((a, b) => a.free.length - b.free.length || byOrder(a.d, b.d));
  const mates = new Map(groups.map(w => [w.id, people.filter(d => Number(d.workshopId) === w.id).map(d => `${d.bodyType}:${d.bodyId}`)]));
  waiting.forEach(({ d, free }) => {
    const pool = free.length ? free : open, me = `${d.bodyType}:${d.bodyId}`;
    const score = w => heads.get(w.id) * 2 + (d.bodyType === 'presbyter' ? presbyters.get(w.id) * 2 : mates.get(w.id).includes(me) ? 2 : 0);
    const w = pool.slice().sort((a, b) => score(a) - score(b) || byOrder(a, b))[0];
    db.update(C.del, d.id, { workshopId: w.id });
    heads.set(w.id, heads.get(w.id) + 1); mates.get(w.id).push(me);
    if (d.bodyType === 'presbyter') presbyters.set(w.id, presbyters.get(w.id) + 1);
  });
  // A group everybody has an interest in (all the accounts, say) still needs people:
  // those with the least to do with its papers move in, and the clash is shown.
  const size = w => people.filter(d => Number(d.workshopId) === w.id), fair = Math.floor(people.length / groups.length);
  open.filter(w => load.get(w.id) > 0 || papers.some(p => Number(p.workshopId) === w.id)).forEach(w => {
    people.forEach(d => { const c = one(C.del, year, d.id); if (c) d.workshopId = c.workshopId; });
    while (size(w).length < Math.min(3, fair)) {
      const from = open.slice().sort((a, b) => size(b).length - size(a).length)[0], moving = size(from).filter(d => !d.workshopRole), d = moving.find(x => x.bodyType === 'presbyter') || moving.pop();
      if (!d || from.id === w.id) break;
      db.update(C.del, d.id, { workshopId: w.id }); d.workshopId = w.id;
    }
  });
  return { placed: waiting.length, groups: groups.length, placedIds: waiting.map(x => x.d.id), by };
}
// Something in the minutes hangs on this group: a motion, or its presentation.
const spokenOf = (year, w) => ofYear(C.dec, year).some(d => Number(d.workshopId) === Number(w.id)) || ['presenter', 'movedBy', 'secondedBy', 'comments'].some(k => (w.presentation || {})[k]);
const newGroup = (year, name, order) => ({ year: Number(year), name: clean(name, 60), order, status: 'draft', general: '', decisions: '', rev: 0, presentation: {} });
// Anybody reviewing their own body's paper, by name, for the Clerk to settle.
function clashes(year) {
  const papers = ofYear(C.pap, year).filter(p => p.workshopId && p.bodyType), interests = interestsOf(), out = [];
  ofYear(C.del, year).filter(d => d.workshopId).forEach(d => {
    const ints = interests(d);
    papers.filter(p => Number(p.workshopId) === Number(d.workshopId) && ints.has(`${p.bodyType}:${Number(p.bodyId)}`)).forEach(p => out.push({ delegateId: d.id, workshopId: Number(d.workshopId), name: d.name, paper: p.title, own: ownPaper(d, p) }));
  });
  return out;
}
// What stands between a group and sending its report.
function unfinished(year, ws) {
  return ofYear(C.pap, year).filter(p => Number(p.workshopId) === Number(ws.id) && !hasWords(reviewOf(ws.id, p.id)) && paperState(year, p) !== 'waiting').map(p => p.title);
}
// Every recommendation the groups have made, to be taken to the Conference.
function groupRecommendations(year) {
  const taken = new Set(ofYear(C.dec, year).map(d => d.from).filter(Boolean)), out = [];
  const papers = ofYear(C.pap, year);
  ofYear(C.ws, year).filter(w => w.status === 'submitted').forEach(w => {
    const push = (text, about, paperId) => points(text).filter(t => !isNil(t)).forEach(t => { const from = `${w.id}:${paperId || 0}:${t.toLowerCase().slice(0, 200)}`; out.push({ from, workshopId: w.id, paperId: paperId || null, group: w.name, about, text: t, taken: taken.has(from) }); });
    push(w.decisions, 'Recommended decisions', null);
    papers.filter(p => Number(p.workshopId) === Number(w.id)).forEach(p => push(((reviewOf(w.id, p.id) || {}).answers || {}).recommend, p.title, p.id));
  });
  return out;
}

module.exports = {
  C, LONG, PROGRAMME, SECTIONS, QUESTIONS, questionsFor, PAPER_KINDS, GROUP_NAMES, DUTIES, BODY_TYPES, DESIGNATIONS, OUTCOMES, ANSWERS,
  clean, isDay, isTime, today, plusDays, points, isNil, ordinal, conferenceNumber, conferenceName, ofYear, conference, one, nextOrder, bodies, bodyOf, reviewOf, hasWords,
  manager, whoIs, sat, reportsOpen, canReadWorkshop, canWriteWorkshop, canReadPaper,
  create, carryMatters, recommendations, remissions, lastTyped, finalText, answerText, fillPapers, paperState, sameName, accountFor, addDelegate, fillDelegates, roll, allowed, delegatesInOrder,
  inWorkshops, toReview, newGroup, spokenOf, suggestGroups, clashes, unfinished, groupRecommendations,
};
