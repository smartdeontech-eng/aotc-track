// AOTC Track — Service & group attendance (Phase 6, sectioned in Phase 12a).
// Sunday/special services: headcounts per service (1st/2nd/joint) for
// Children's Service, JY and Adult — male/female/online. Groups log their
// weekly meetings (members/leaders). Feeds reports and the District Excel.
//
// Sectioned Sunday model:
//   1. Day setup   — Session Clerk/admin fixes the day's shape (joint | dual).
//   2. Section drafts — CS / JY / Main recorders each save + submit ONLY their
//      own section (merge-writes: nobody can wipe another section's figures).
//   3. Confirm & lock — once all three sections are submitted the Clerk/admin
//      confirms; the day locks and everyone is notified.
// Day metadata lives in `service_days`; the per-service headcounts stay in
// `service_attendance` exactly as before, so reports/District Excel read unchanged.
const express = require('express');
const router = express.Router();
const db = require('../utils/db');
const { requireAuth, requirePermission } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLog');
const push = require('../utils/push');
const { attendanceCoordinatorIds } = require('../utils/attendanceCoordinators');
const { toLocalDate, toDayKey, yearOfDay, quarterOfDay, isSunday } = require('../utils/dates');
const { sortGroups } = require('../utils/groupOrder');
const serviceDays = require('../utils/serviceDays');
const { attendanceTitle } = serviceDays;

const SECTIONS = ['cs', 'jy', 'adult'];
const SECTION_PERM = { cs: 'attendance.cs', jy: 'attendance.jy', adult: 'attendance.main' };
const SECTION_LABEL = { cs: "Children's Service", jy: 'JY', adult: 'Main Church' };

function fmtDay(date) {
  // `date` is a calendar day ('YYYY-MM-DD'), not an instant — see utils/dates.
  return toLocalDate(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
function dayMeta(date) {
  return db.findOne('service_days', d => d.date === date) || null;
}
function sectionsForUser(req) {
  if (isClerkOrAdmin(req)) return [...SECTIONS];
  const u = db.findById('users', req.user.id) || {};
  const perms = u.permissions || [];
  return SECTIONS.filter(s => perms.includes(SECTION_PERM[s]));
}
// The Session Clerk(s) for attendance messages: accounts holding approvals.manage;
// admins only when nobody does. Being an admin is not, by itself, owing anything.
function clerkIds() {
  const ids = push.userIdsHolding('approvals.manage');
  return ids.length ? ids : db.findAll('users', u => u.role === 'admin' || u.role === 'localadmin').map(u => u.id);
}
// Attendance coordinators get every attendance notice too (Dec 2026).
const withCoordinators = ids => [...new Set([...ids, ...attendanceCoordinatorIds()])];
function emptySectionState() {
  const out = {};
  SECTIONS.forEach(s => { out[s] = { status: 'pending', by: null, at: null }; });
  return out;
}
// Merge one section's counts into the (date, service) record without
// touching the other sections — the fix for the old overwrite problem.
function mergeSectionCounts(date, service, section, values) {
  const zero = { male: 0, female: 0, online: 0 };
  const extras = section === 'cs' ? { teachersMale: 0, teachersFemale: 0 }
    : section === 'jy' ? { leadersMale: 0, leadersFemale: 0 } : {};
  const clean = { ...zero, ...extras };
  Object.keys(clean).forEach(k => { clean[k] = n((values || {})[k]); });
  const existing = db.findOne('service_attendance', s => s.date === date && s.service === service);
  if (existing) {
    const counts = { ...existing.counts, [section]: clean };
    return db.update('service_attendance', existing.id, { counts });
  }
  const counts = {};
  SECTIONS.forEach(s => {
    counts[s] = { male: 0, female: 0, online: 0 };
    if (s === 'cs') { counts[s].teachersMale = 0; counts[s].teachersFemale = 0; }
    if (s === 'jy') { counts[s].leadersMale = 0; counts[s].leadersFemale = 0; }
  });
  counts[section] = clean;
  return db.insert('service_attendance', {
    date, service, year: yearOfDay(date), quarter: quarterOf(date), counts, enteredBy: '',
  });
}

const { actor, userEntity, isAdmin, isClerkOrAdmin } = require('../utils/scope');
function quarterOf(d) { return quarterOfDay(d); }
// A headcount is a whole number from 0 up. Said, not quietly turned into 0.
function badCount(...sets) {
  const bad = sets.flatMap(x => Object.values(x && typeof x === 'object' ? x : {}))
    .filter(v => v !== '' && v !== null && v !== undefined)
    .find(v => !['number', 'string'].includes(typeof v) || !Number.isInteger(Number(v)) || Number(v) < 0);
  return bad === undefined ? null : `Attendance figures must be whole numbers, 0 or more ("${String(bad).slice(0, 20)}" is not).`;
}
const NOT_A_DAY = 'That date does not exist. Choose the date again.';
function n(v) { return v === '' || v === null || v === undefined ? 0 : Number(v) || 0; }

// ============ Sectioned Sunday flow ============

// What can I do here? (drives the page)
router.get('/my-access', requireAuth, (req, res) => {
  res.json({
    clerk: isClerkOrAdmin(req),
    sections: sectionsForUser(req),
  });
});

// Day list/detail: meta + this day's entries, for the attendance page.
router.get('/days', requireAuth, (req, res) => {
  const mine = sectionsForUser(req);
  if (!mine.length) return res.status(403).json({ error: 'You have no Sunday attendance access.' });
  if (req.query.date) {
    const date = req.query.date;
    const day = dayMeta(date);
    const entries = {};
    const bible = {}; // per-service "Bible study held" flag (Main service only)
    // Recorders only receive their own section's figures — they should see
    // exactly what applies to them, nothing else.
    db.findAll('service_attendance', s => s.date === date).forEach(s => {
      const filtered = {};
      mine.forEach(sec => { if (s.counts[sec]) filtered[sec] = s.counts[sec]; });
      entries[s.service] = filtered;
      bible[s.service] = !!s.bibleStudy;
    });
    // The Sunday before, for the recorder to check against (Oct 2026): the same
    // sections only, shown faintly beside each box — never filled in.
    // A Sunday is checked against a Sunday, never against Christmas Day.
    const special = serviceDays.lookup();
    const before = db.findAll('service_attendance', s => s.date < date && (special(date) || !special(s.date))).map(s => s.date).sort().pop();
    let prev = null;
    if (before) {
      prev = { date: before, name: (special(before) || {}).name || '', entries: {} };
      db.findAll('service_attendance', s => s.date === before).forEach(s => {
        const filtered = {};
        mine.forEach(sec => { if (s.counts[sec]) filtered[sec] = s.counts[sec]; });
        prev.entries[s.service] = filtered;
      });
    }
    return res.json({ day, entries, bible, prev, sections: mine, clerk: isClerkOrAdmin(req) });
  }
  // The Clerk's list of Sundays goes back to the first one, and needs to know
  // that the old ones are locked too; a recorder's list is the recent ones.
  const clerk = isClerkOrAdmin(req);
  const days = db.findAll('service_days').sort((a, b) => b.date.localeCompare(a.date)).slice(0, clerk ? undefined : 30);
  res.json({ days, sections: mine, clerk });
});

// 1. Day setup — Clerk/admin fixes the shape (joint | dual).
router.post('/days', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can set up the day.' });
  const { date, shape } = req.body;
  if (!date || !['joint', 'dual'].includes(shape)) return res.status(400).json({ error: 'Date and shape (joint/dual) are required.' });
  if (!serviceDays.isDay(date)) return res.status(400).json({ error: NOT_A_DAY });
  const special = serviceDays.specialOn(date);
  const existing = dayMeta(date);
  if (existing && existing.status === 'confirmed') return res.status(400).json({ error: 'This day is confirmed and locked. An admin must unlock it first.' });
  // Figures entered for the other shape cannot be carried over (nobody can say
  // which service a joint figure belongs to). The Clerk may clear them and start
  // the day again; the page asks first and sends `clearFigures`.
  const sameDay = db.findAll('service_attendance', s => s.date === date);
  const wrong = sameDay.filter(s => (s.service === 'joint') !== (shape === 'joint'));
  if (wrong.length && req.body.clearFigures !== true) {
    return res.status(400).json({
      error: `This date already has ${shape === 'joint' ? '1st/2nd' : 'joint-service'} figures. They must be cleared before the day can be changed.`,
      needsClear: true,
    });
  }
  if (wrong.length) {
    wrong.forEach(s => db.remove('service_attendance', s.id));
    logActivity({ ...actor(req), action: `CLEARED the day's figures to change it to ${shape === 'joint' ? 'a joint service' : '1st + 2nd services'}`, entityType: 'service_day', entityId: existing ? existing.id : null, entityLabel: date, snapshot: { day: existing, services: wrong } });
  }
  // With no figures left there is nothing saved or submitted either.
  const keepSections = existing && existing.shape === shape && sameDay.length > wrong.length;
  const payload = {
    date, shape,
    year: yearOfDay(date), quarter: quarterOf(date),
    status: 'open',
    sections: keepSections ? existing.sections : emptySectionState(),
    setBy: actor(req).userName,
    ...(special ? { name: special.name, inAverage: special.inAverage } : {}),
  };
  const day = existing ? db.update('service_days', existing.id, payload) : db.insert('service_days', payload);
  logActivity({ ...actor(req), action: 'Set up service day', entityType: 'service_day', entityId: day.id, entityLabel: `${date} (${shape})` });
  // Tell the section recorders the day is ready for their figures.
  const recorders = push.userIdsHolding(...Object.values(SECTION_PERM))
    .filter(id => id !== req.user.id);
  const shapeTxt = shape === 'dual' ? '1st + 2nd service' : 'joint service';
  const coordsOnly = attendanceCoordinatorIds().filter(id => id !== req.user.id && !recorders.includes(id));
  push.sendPushToUsers(recorders, {
    title: `${attendanceTitle(date)} open`,
    body: `${fmtDay(date)} is set up as a ${shapeTxt} day — you can now enter your section.`,
    url: `/attendance.html?date=${date}`, tag: `day-setup-${date}`,
  }).catch(() => {});
  push.sendPushToUsers(coordsOnly, {
    title: `${attendanceTitle(date)} open`,
    body: `${fmtDay(date)} is set up as a ${shapeTxt} day by ${actor(req).userName} — the recorders can now enter their sections.`,
    url: `/attendance.html?date=${date}`, tag: `day-setup-${date}`,
  }).catch(() => {});
  res.json(day);
});

// ---- Special days: Christmas Day, Good Friday… (utils/serviceDays.js) ----
// Everyone who records sees them; the Clerk or an admin creates and removes them.

// The days this person still has something to do on, oldest first: the latest
// Sunday, and any special or reopened day of the last two weeks. More than one
// and the page asks which before any figure goes in.
function openDaysFor(req) {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const back = n2 => { const d = new Date(today); d.setDate(d.getDate() - n2); return toDayKey(d); };
  const from = back(14), to = back(0), sunday = back(today.getDay());
  const held = new Map(db.findAll('service_days', d => d.date >= from && d.date <= to).map(d => [d.date, d]));
  const special = serviceDays.lookup();
  const dates = new Set([sunday, ...held.keys(), ...serviceDays.specialsBetween(from, to).map(d => d.date)]);
  const mine = sectionsForUser(req), clerk = isClerkOrAdmin(req);
  return [...dates].sort().map(date => {
    const day = held.get(date) || null;
    const submitted = SECTIONS.filter(s => day && ((day.sections || {})[s] || {}).status === 'submitted');
    const done = !!day && (day.status === 'confirmed' || (!clerk && mine.every(s => submitted.includes(s))));
    return { date, name: (special(date) || {}).name || '', setUp: !!day, submitted: clerk ? submitted.length : null, done };
  }).filter(d => !d.done).map(({ done, ...d }) => d);
}

router.get('/special-days', requireAuth, (req, res) => {
  if (!sectionsForUser(req).length) return res.status(403).json({ error: 'You have no Sunday attendance access.' });
  const y = new Date().getFullYear();
  res.json({
    days: serviceDays.specialsBetween(`${y - 2}-01-01`, `${y + 1}-12-31`),
    open: openDaysFor(req),
    list: isClerkOrAdmin(req) ? db.findAll('special_days').sort((a, b) => a.date.localeCompare(b.date)) : [],
  });
});

function specialInput(body) {
  const name = String(body.name || '').replace(/\s+/g, ' ').trim();
  if (!name) return { error: 'Give the day a name, such as Good Friday.' };
  if (name.length > 60) return { error: 'Keep the name under 60 letters.' };
  return { name, yearly: !!body.yearly, inAverage: !!body.inAverage };
}
// The days already set up that take their name from this entry, still open.
function openDaysOf(def) {
  return db.findAll('service_days', d => d.status !== 'confirmed' && serviceDays.fallsOn(def, d.date));
}
function clash(def, exceptId) {
  return db.findAll('special_days', d => d.id !== exceptId)
    .find(d => serviceDays.fallsOn(d, def.date) || serviceDays.fallsOn(def, d.date));
}

router.post('/special-days', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can add a day.' });
  const input = specialInput(req.body);
  if (input.error) return res.status(400).json({ error: input.error });
  const { date } = req.body;
  if (!serviceDays.isDay(date)) return res.status(400).json({ error: 'Choose the date.' });
  const def = { ...input, date };
  const other = clash(def);
  if (other) return res.status(400).json({ error: `${other.name} is already on that date.` });
  const held = dayMeta(date);
  if (held && held.status === 'confirmed') return res.status(400).json({ error: `${fmtDay(date)} is confirmed and locked. An admin must unlock it before it is given a name.` });
  const rec = db.insert('special_days', { ...def, createdBy: actor(req).userName });
  // Already set up through the calendar: it takes the name now.
  openDaysOf(rec).forEach(d => db.update('service_days', d.id, { name: rec.name, inAverage: rec.inAverage }));
  logActivity({ ...actor(req), action: 'Added a service day', entityType: 'special_day', entityId: rec.id, entityLabel: `${rec.name} (${date}${rec.yearly ? ', every year' : ''})` });
  res.json(rec);
});

router.put('/special-days/:id', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can change a day.' });
  const def = db.findById('special_days', Number(req.params.id));
  if (!def) return res.status(404).json({ error: 'That day is no longer on the list.' });
  const input = specialInput(req.body);
  if (input.error) return res.status(400).json({ error: input.error });
  const other = clash({ ...def, ...input }, def.id);
  if (other) return res.status(400).json({ error: `${other.name} is already on that date.` });
  const open = openDaysOf(def);
  const rec = db.update('special_days', def.id, input);
  open.forEach(d => db.update('service_days', d.id, { name: rec.name, inAverage: rec.inAverage }));
  logActivity({ ...actor(req), action: 'Changed a service day', entityType: 'special_day', entityId: rec.id, entityLabel: `${rec.name} (${rec.date}${rec.yearly ? ', every year' : ''})` });
  res.json(rec);
});

// Taking a day off the list. A day already held keeps its name and figures;
// one set up but still empty goes too, or it would be chased for ever.
router.delete('/special-days/:id', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can remove a day.' });
  const def = db.findById('special_days', Number(req.params.id));
  if (!def) return res.status(404).json({ error: 'That day is no longer on the list.' });
  const empty = openDaysOf(def).filter(d => !isSunday(d.date) && !db.findOne('service_attendance', s => s.date === d.date));
  empty.forEach(d => db.remove('service_days', d.id));
  db.remove('special_days', def.id);
  logActivity({ ...actor(req), action: 'Removed a service day', entityType: 'special_day', entityId: def.id, entityLabel: `${def.name} (${def.date})`, snapshot: def });
  res.json({ ok: true });
});

// A section recorder asking the Clerk to set the day up.
router.post('/days/request-setup', requireAuth, (req, res) => {
  const mine = sectionsForUser(req);
  if (!mine.length) return res.status(403).json({ error: 'You have no Sunday attendance access.' });
  const { date } = req.body;
  if (!date) return res.status(400).json({ error: 'Date is required.' });
  if (!serviceDays.isDay(date)) return res.status(400).json({ error: NOT_A_DAY });
  if (dayMeta(date)) return res.status(400).json({ error: 'This day is already set up.' });
  const clerks = withCoordinators(clerkIds()).filter(id => id !== req.user.id);
  push.sendPushToUsers(clerks, {
    title: 'Day setup requested',
    body: `${actor(req).userName} is ready to enter ${fmtDay(date)} attendance — please set the day as joint or 1st + 2nd.`,
    url: `/attendance.html?date=${date}`, tag: `day-request-${date}`,
  }).catch(() => {});
  res.json({ ok: true });
});

// 2. Section save (draft) — merge-writes ONLY the caller's section.
// Record whether a Bible study was held at a given MAIN service (1st/2nd/joint).
// Feeds the CLN KPI "Number of Bible Studies in Sunday worship per year".
// Recorded by the Main Church (adult) recorder or a clerk/admin — bible studies
// are captured for the main service only.
router.post('/bible-study', requireAuth, (req, res) => {
  const { date, service, held } = req.body;
  if (!date || !service) return res.status(400).json({ error: 'Date and service are required.' });
  if (!sectionsForUser(req).includes('adult')) {
    return res.status(403).json({ error: 'Only the Main Church recorder can record Bible studies.' });
  }
  const day = dayMeta(date);
  if (!day) return res.status(400).json({ error: 'Set the day up first.' });
  if (day.status === 'confirmed' && !isClerkOrAdmin(req)) {
    return res.status(400).json({ error: 'This day is confirmed and locked.' });
  }
  // Ticking a service the day did not have would leave it joint AND 1st/2nd.
  if (!(day.shape === 'dual' ? ['1st', '2nd'] : ['joint']).includes(service)) {
    return res.status(400).json({ error: 'That service was not held on this day.' });
  }
  let rec = db.findOne('service_attendance', s => s.date === date && s.service === service);
  if (rec) {
    rec = db.update('service_attendance', rec.id, { bibleStudy: !!held });
  } else {
    const counts = {};
    SECTIONS.forEach(s => {
      counts[s] = { male: 0, female: 0, online: 0 };
      if (s === 'cs') { counts[s].teachersMale = 0; counts[s].teachersFemale = 0; }
      if (s === 'jy') { counts[s].leadersMale = 0; counts[s].leadersFemale = 0; }
    });
    rec = db.insert('service_attendance', {
      date, service, year: yearOfDay(date), quarter: quarterOf(date),
      counts, bibleStudy: !!held, enteredBy: actor(req).userName,
    });
  }
  logActivity({ ...actor(req), action: `Bible study ${held ? 'recorded' : 'unmarked'} — ${service} service`, entityType: 'service_attendance', entityId: rec.id, entityLabel: `${date} (${service})` });
  res.json({ ok: true });
});

router.put('/sections', requireAuth, (req, res) => {
  const { date, section, entries } = req.body;
  if (!date || !SECTIONS.includes(section)) return res.status(400).json({ error: 'Date and section (cs/jy/adult) are required.' });
  if (!sectionsForUser(req).includes(section)) {
    return res.status(403).json({ error: `You are not a ${SECTION_LABEL[section]} recorder.` });
  }
  const day = dayMeta(date);
  if (!day) return res.status(400).json({ error: 'This day has not been set up yet. Ask the Session Clerk to set it as joint or 1st + 2nd first.' });
  if (day.status === 'confirmed') return res.status(400).json({ error: 'This day is confirmed and locked.' });
  const secState = (day.sections || {})[section] || {};
  if (secState.status === 'submitted' && !isClerkOrAdmin(req)) {
    return res.status(400).json({ error: 'Your section is already submitted. Ask the Session Clerk if something needs correcting.' });
  }
  const wanted = day.shape === 'dual' ? ['1st', '2nd'] : ['joint'];
  const given = Object.keys(entries || {});
  if (!given.length || given.some(s => !wanted.includes(s))) {
    return res.status(400).json({ error: `This day is ${day.shape === 'dual' ? '1st + 2nd services' : 'a joint service'} — figures must match.` });
  }
  const bad = badCount(...Object.values(entries));
  if (bad) return res.status(400).json({ error: bad });
  wanted.forEach(svc => mergeSectionCounts(date, svc, section, (entries || {})[svc] || {}));
  const sections = { ...(day.sections || emptySectionState()) };
  sections[section] = { status: 'draft', by: actor(req).userName, at: new Date().toISOString() };
  db.update('service_days', day.id, { sections });
  logActivity({ ...actor(req), action: `Saved ${SECTION_LABEL[section]} attendance`, entityType: 'service_day', entityId: day.id, entityLabel: `${date} ${section}` });
  res.json({ ok: true, sections });
});

// Section submit — freezes the section for its recorder, notifies the Clerk.
router.post('/sections/submit', requireAuth, (req, res) => {
  const { date, section } = req.body;
  if (!date || !SECTIONS.includes(section)) return res.status(400).json({ error: 'Date and section are required.' });
  if (!sectionsForUser(req).includes(section)) return res.status(403).json({ error: `You are not a ${SECTION_LABEL[section]} recorder.` });
  const day = dayMeta(date);
  if (!day) return res.status(400).json({ error: 'This day has not been set up yet.' });
  if (day.status === 'confirmed') return res.status(400).json({ error: 'This day is already confirmed.' });
  const sections = { ...(day.sections || emptySectionState()) };
  if ((sections[section] || {}).status === 'pending') {
    return res.status(400).json({ error: 'Save your figures first, then submit.' });
  }
  sections[section] = { ...sections[section], status: 'submitted', by: actor(req).userName, at: new Date().toISOString() };
  db.update('service_days', day.id, { sections });
  logActivity({ ...actor(req), action: `Submitted ${SECTION_LABEL[section]} attendance`, entityType: 'service_day', entityId: day.id, entityLabel: `${date} ${section}` });
  const allIn = SECTIONS.every(s => (sections[s] || {}).status === 'submitted');
  const clerks = withCoordinators(clerkIds()).filter(id => id !== req.user.id);
  push.sendPushToUsers(clerks, {
    title: allIn ? `${attendanceTitle(date)} — all sections in` : 'Attendance section submitted',
    body: allIn
      ? `All three sections for ${fmtDay(date)} are submitted — ready to confirm and lock.`
      : `${SECTION_LABEL[section]} submitted for ${fmtDay(date)} by ${actor(req).userName}.`,
    url: `/attendance.html?date=${date}`, tag: `submit-${date}-${section}`,
  }).catch(() => {});
  res.json({ ok: true, sections, allIn });
});

// Clerk sending a section back for correction (before the day is confirmed).
router.post('/sections/reopen', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can reopen a section.' });
  const { date, section } = req.body;
  const day = dayMeta(date);
  if (!day || !SECTIONS.includes(section)) return res.status(400).json({ error: 'Day/section not found.' });
  if (day.status === 'confirmed') return res.status(400).json({ error: 'Unlock the day first (admin), then reopen the section.' });
  const sections = { ...(day.sections || emptySectionState()) };
  sections[section] = { ...sections[section], status: 'draft' };
  db.update('service_days', day.id, { sections });
  const ids = push.userIdsHolding(SECTION_PERM[section]).filter(id => id !== req.user.id);
  push.sendPushToUsers(ids, {
    title: 'Attendance section reopened',
    body: `${SECTION_LABEL[section]} for ${fmtDay(date)} was reopened for correction — please review and resubmit.`,
    url: `/attendance.html?date=${date}`, tag: `reopen-${date}-${section}`,
  }).catch(() => {});
  const coordsOnly = attendanceCoordinatorIds().filter(id => id !== req.user.id && !ids.includes(id));
  push.sendPushToUsers(coordsOnly, {
    title: 'Attendance section reopened',
    body: `${SECTION_LABEL[section]} for ${fmtDay(date)} was reopened for correction by ${actor(req).userName}.`,
    url: `/attendance.html?date=${date}`, tag: `reopen-${date}-${section}`,
  }).catch(() => {});
  res.json({ ok: true, sections });
});

// 3. Confirm & lock — Clerk/admin, all sections must be submitted.
router.post('/days/confirm', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can confirm the day.' });
  const { date } = req.body;
  const day = dayMeta(date);
  if (!day) return res.status(400).json({ error: 'This day has not been set up yet.' });
  if (day.status === 'confirmed') return res.status(400).json({ error: 'Already confirmed.' });
  const missing = SECTIONS.filter(s => ((day.sections || {})[s] || {}).status !== 'submitted');
  if (missing.length && !req.body.force) {
    return res.status(400).json({
      error: `Not all sections are submitted yet: ${missing.map(s => SECTION_LABEL[s]).join(', ')}.`,
      missing,
    });
  }
  const updated = db.update('service_days', day.id, {
    status: 'confirmed', confirmedBy: actor(req).userName, confirmedAt: new Date().toISOString(),
  });
  logActivity({ ...actor(req), action: 'Confirmed & locked service day', entityType: 'service_day', entityId: day.id, entityLabel: date });
  // 4. Notification after approval — recorders + clerks.
  const ids = withCoordinators([...push.userIdsHolding(...Object.values(SECTION_PERM)), ...clerkIds()])
    .filter(id => id !== req.user.id);
  push.sendPushToUsers(ids, {
    title: `${attendanceTitle(date)} confirmed`,
    body: `${fmtDay(date)} attendance has been confirmed and locked by ${actor(req).userName}. Thank you!`,
    url: `/attendance.html?date=${date}`, tag: `confirm-${date}`,
  }).catch(() => {});
  res.json(updated);
});

// Admin-only unlock (logged, like quarter unlocks).
router.post('/days/unlock', requireAuth, (req, res) => {
  if (!isAdmin(req)) return res.status(403).json({ error: 'Only an admin can unlock a confirmed day.' });
  const { date } = req.body;
  const day = dayMeta(date);
  if (!day || day.status !== 'confirmed') return res.status(400).json({ error: 'This day is not confirmed.' });
  const updated = db.update('service_days', day.id, { status: 'open', confirmedBy: null, confirmedAt: null });
  logActivity({ ...actor(req), action: 'UNLOCKED confirmed service day', entityType: 'service_day', entityId: day.id, entityLabel: date });
  res.json(updated);
});

// ---- Church services (admin / Session Clerk) ----
// The whole congregation's figures: the Clerk, the admin tier and accounts with
// the congregation view. A section recorder gets their own section only, as on
// /days; nobody else has business here.
router.get('/services', requireAuth, (req, res) => {
  let list = db.findAll('service_attendance');
  const wide = isClerkOrAdmin(req) || ((db.findById('users', req.user.id) || {}).permissions || []).includes('congregation.view');
  if (!wide) {
    const mine = sectionsForUser(req);
    if (!mine.length) return res.status(403).json({ error: 'You have no Sunday attendance access.' });
    list = list.map(s => ({ ...s, counts: Object.fromEntries(mine.filter(k => (s.counts || {})[k]).map(k => [k, s.counts[k]])) }));
  }
  const year = Number(req.query.year); const quarter = Number(req.query.quarter);
  if (year) list = list.filter(s => s.year === year);
  if (quarter) list = list.filter(s => s.quarter === quarter);
  res.json(list.sort((a, b) => b.date.localeCompare(a.date)));
});

router.put('/services', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can record service attendance.' });
  const { date, service } = req.body;
  if (!date || !['1st', '2nd', 'joint'].includes(service)) return res.status(400).json({ error: 'Date and service (1st/2nd/joint) are required.' });
  if (!serviceDays.isDay(date)) return res.status(400).json({ error: NOT_A_DAY });
  const bad = badCount(...Object.values(req.body.counts || {}));
  if (bad) return res.status(400).json({ error: bad });
  const meta = dayMeta(date);
  if (meta && meta.status === 'confirmed') return res.status(400).json({ error: 'This day is confirmed and locked. An admin must unlock it first.' });
  const c = req.body.counts || {};
  const counts = {};
  ['cs', 'jy', 'adult'].forEach(k => {
    const x = c[k] || {};
    counts[k] = { male: n(x.male), female: n(x.female), online: n(x.online) };
    if (k === 'cs') { counts[k].teachersMale = n(x.teachersMale); counts[k].teachersFemale = n(x.teachersFemale); } // CS teachers (adults)
    if (k === 'jy') { counts[k].leadersMale = n(x.leadersMale); counts[k].leadersFemale = n(x.leadersFemale); }     // JY leaders (adults)
  });
  // A day is EITHER joint OR dual (1st+2nd) — never both.
  const sameDay = db.findAll('service_attendance', s => s.date === date);
  if (service === 'joint' && sameDay.some(s => s.service !== 'joint')) {
    return res.status(400).json({ error: 'This date already has 1st/2nd service entries. Delete them first if the day was actually a joint service.' });
  }
  if (service !== 'joint' && sameDay.some(s => s.service === 'joint')) {
    return res.status(400).json({ error: 'This date already has a joint-service entry. Delete it first if the day actually had two services.' });
  }
  const existing = db.findOne('service_attendance', s => s.date === date && s.service === service);
  const payload = { date, service, year: yearOfDay(date), quarter: quarterOf(date), counts, enteredBy: actor(req).userName };
  const rec = existing ? db.update('service_attendance', existing.id, payload) : db.insert('service_attendance', payload);
  logActivity({ ...actor(req), action: 'Recorded service attendance', entityType: 'service_attendance', entityId: rec.id, entityLabel: `${date} ${service}` });
  res.json(rec);
});

router.delete('/services/:id', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can do this.' });
  const rec = db.findById('service_attendance', Number(req.params.id));
  if (!rec) return res.status(404).json({ error: 'Entry not found.' });
  const dMeta = dayMeta(rec.date);
  if (dMeta && dMeta.status === 'confirmed') return res.status(400).json({ error: 'This day is confirmed and locked. An admin must unlock it first.' });
  db.remove('service_attendance', rec.id);
  logActivity({ ...actor(req), action: 'Deleted service attendance entry', entityType: 'service_attendance', entityId: rec.id, entityLabel: `${rec.date} ${rec.service}`, snapshot: rec });
  // The last figures of the day are gone: its sections are no longer in.
  if (dMeta && !db.findOne('service_attendance', s => s.date === rec.date)) {
    db.update('service_days', dMeta.id, { sections: emptySectionState() });
  }
  res.json({ ok: true });
});

// A headcount recorded at a group's general meeting (Meetings page) is held on
// the meeting too. It is changed there, which writes both: changed here, the two
// would say different things.
function sourceMeeting(rec) {
  const m = rec && rec.meetingId ? db.findById('meetings', Number(rec.meetingId)) : null;
  return m && m.status !== 'cancelled' && m.attendance && Number(m.attendance.groupAttendanceId) === Number(rec.id) ? m : null;
}
const fromMeeting = m => `These figures were recorded at the general meeting "${m.title}" on ${fmtDay(m.date)}. Change them on the Meetings page.`;

// ---- Group meetings (group accounts; JY-style members/leaders log) ----
router.get('/groups', requireAuth, (req, res) => {
  let list = db.findAll('group_attendance');
  if (!isClerkOrAdmin(req) && !(db.findById('users', req.user.id).permissions || []).includes('congregation.view')) {
    const ent = userEntity(req);
    if (!ent || ent.type !== 'group') return res.json([]);
    list = list.filter(g => Number(g.entityId) === Number(ent.id));
  } else if (req.query.entityId) {
    list = list.filter(g => Number(g.entityId) === Number(req.query.entityId));
  }
  res.json(list.sort((a, b) => b.date.localeCompare(a.date)).map(g => (sourceMeeting(g) ? { ...g, fromMeeting: true } : g)));
});

router.put('/groups', requireAuth, requirePermission('attendance.manage'), (req, res) => {
  let entId = null;
  const ent = userEntity(req);
  if (ent && ent.type === 'group') entId = Number(ent.id);
  else if (isAdmin(req) && req.body.entityId) entId = Number(req.body.entityId);
  if (!entId) return res.status(403).json({ error: 'Only group accounts (or an admin choosing a group) can record group attendance.' });
  const group = db.findById('groups', entId);
  if (!group) return res.status(404).json({ error: 'Group not found.' });
  // JY and Children's Service meet WITHIN Sunday services — their attendance
  // is captured on the Sunday grid, so no separate weekly log (avoids double-counting).
  if (['JY', 'CS'].includes(group.code)) {
    return res.status(400).json({ error: `${group.name} attendance is captured under Sunday services, not here.` });
  }
  const { date } = req.body;
  if (!date) return res.status(400).json({ error: 'Date is required.' });
  if (!serviceDays.isDay(date)) return res.status(400).json({ error: NOT_A_DAY });
  const { membersMale, membersFemale, onlineMale, onlineFemale } = req.body;
  const bad = badCount({ membersMale, membersFemale, onlineMale, onlineFemale });
  if (bad) return res.status(400).json({ error: bad });
  const existing = db.findOne('group_attendance', g => g.date === date && Number(g.entityId) === entId);
  const meeting = sourceMeeting(existing);
  if (meeting) return res.status(400).json({ error: fromMeeting(meeting) });
  const payload = {
    entityType: 'group', entityId: entId, ownerCode: group.code, date,
    year: yearOfDay(date), quarter: quarterOf(date),
    membersMale: n(req.body.membersMale), membersFemale: n(req.body.membersFemale),
    onlineMale: n(req.body.onlineMale), onlineFemale: n(req.body.onlineFemale),
    enteredBy: actor(req).userName,
  };
  const rec = existing ? db.update('group_attendance', existing.id, payload) : db.insert('group_attendance', payload);
  logActivity({ ...actor(req), action: 'Recorded group attendance', entityType: 'group_attendance', entityId: rec.id, entityLabel: `${group.code} ${date}` });
  res.json(rec);
});

router.delete('/groups/:id', requireAuth, requirePermission('attendance.manage'), (req, res) => {
  const rec = db.findById('group_attendance', Number(req.params.id));
  if (!rec) return res.status(404).json({ error: 'Entry not found.' });
  const ent = userEntity(req);
  if (!isAdmin(req) && (!ent || ent.type !== 'group' || Number(ent.id) !== Number(rec.entityId))) {
    return res.status(403).json({ error: 'You can only manage your own group\'s attendance.' });
  }
  const meeting = sourceMeeting(rec);
  if (meeting) return res.status(400).json({ error: fromMeeting(meeting) });
  db.remove('group_attendance', rec.id);
  res.json({ ok: true });
});

// ============ Overview (the page's summary tab) ============
// A read-only roll-up so opening Attendance answers "how are we doing?"
// before anyone drills into a single Sunday or a single group. Scope follows
// the same rules as everything else here: congregation-wide accounts see the
// whole picture, a group account sees only its own.

function serviceTotals(rec) {
  const c = rec.counts || {};
  const g = (k, f) => n((c[k] || {})[f]);
  const cs = g('cs', 'male') + g('cs', 'female');
  const jy = g('jy', 'male') + g('jy', 'female');
  const staff = g('cs', 'teachersMale') + g('cs', 'teachersFemale') + g('jy', 'leadersMale') + g('jy', 'leadersFemale');
  const adults = g('adult', 'male') + g('adult', 'female') + staff;
  const online = g('cs', 'online') + g('jy', 'online') + g('adult', 'online');
  return { cs, jy, adults, online, total: cs + jy + adults + online };
}

router.get('/overview', requireAuth, (req, res) => {
  const now = new Date();
  const year = Number(req.query.year) || now.getFullYear();
  const quarter = Number(req.query.quarter) || (Math.floor(now.getMonth() / 3) + 1);
  const wide = isClerkOrAdmin(req) ||
    ((db.findById('users', req.user.id) || {}).permissions || []).includes('congregation.view');
  const out = { year, quarter, wide, sunday: null, groups: null };

  // ---- Sunday services ----
  // Congregation-wide accounts only. A section recorder is deliberately shown
  // ONLY their own section's figures everywhere else in this file (see the
  // /days handler), so handing them whole-congregation totals here would
  // quietly undo that decision.
  if (wide) {
    const all = db.findAll('service_attendance');
    const byDate = {};
    all.forEach(r => {
      const t = serviceTotals(r);
      const d = (byDate[r.date] = byDate[r.date] || { date: r.date, total: 0, cs: 0, jy: 0, adults: 0, online: 0, services: 0 });
      d.total += t.total; d.cs += t.cs; d.jy += t.jy; d.adults += t.adults; d.online += t.online; d.services++;
    });
    const dates = Object.keys(byDate).sort();
    const special = serviceDays.lookup();
    const nameOf = d => (special(d) || {}).name || '';
    const inAverage = serviceDays.averageFilter();
    const weeks = dates.slice(-8).map(d => ({ ...byDate[d], name: nameOf(d) }));
    const inQuarter = dates.filter(d => {
      const rec = all.find(r => r.date === d);
      return rec && Number(rec.year) === year && Number(rec.quarter) === quarter && inAverage(d);
    });
    const qTotal = inQuarter.reduce((a, d) => a + byDate[d].total, 0);
    const days = db.findAll('service_days');
    const dayByDate = {};
    days.forEach(d => { dayByDate[d.date] = d; });
    // Sundays that are set up but not yet confirmed, newest first, with the
    // sections still outstanding — this is the "what needs chasing" list.
    const awaiting = days
      .filter(d => d.status !== 'confirmed')
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6)
      .map(d => {
        const missing = SECTIONS.filter(sec => ((d.sections || {})[sec] || {}).status !== 'submitted')
          .map(sec => SECTION_LABEL[sec]);
        // No sections outstanding = every recorder is done and the day is
        // sitting on the Clerk's desk waiting to be confirmed and locked.
        return { date: d.date, name: nameOf(d.date), shape: d.shape, missing, readyToConfirm: missing.length === 0 };
      });
    const bs = db.findAll('service_attendance', r => Number(r.year) === year && r.bibleStudy);
    const latestDate = dates[dates.length - 1] || null;
    out.sunday = {
      latest: latestDate ? { ...byDate[latestDate], name: nameOf(latestDate), status: (dayByDate[latestDate] || {}).status || null } : null,
      weeks,
      quarterSundays: inQuarter.length,
      quarterTotal: qTotal,
      quarterAvg: inQuarter.length ? Math.round(qTotal / inQuarter.length) : null,
      confirmed: days.filter(d => d.status === 'confirmed').length,
      awaiting,
      bibleStudies: { year: bs.length, quarter: bs.filter(r => Number(r.quarter) === quarter).length },
    };
  }

  // ---- Group meeting attendance ----
  let groups = db.findAll('groups', g => g.active !== false && !['JY', 'CS'].includes(g.code));
  let records = db.findAll('group_attendance');
  if (!wide) {
    const ent = userEntity(req);
    if (!ent || ent.type !== 'group') { res.json(out); return; }
    groups = groups.filter(g => Number(g.id) === Number(ent.id));
    records = records.filter(r => Number(r.entityId) === Number(ent.id));
  }
  const today = toDayKey(new Date());
  const perGroupUnsorted = groups.map(g => {
    const mine = records.filter(r => Number(r.entityId) === Number(g.id));
    const inQ = mine.filter(r => Number(r.year) === year && Number(r.quarter) === quarter);
    const sum = list => list.reduce((a, r) =>
      a + n(r.membersMale ?? r.members) + n(r.membersFemale) + n(r.onlineMale ?? r.online) + n(r.onlineFemale), 0);
    const last = mine.map(r => r.date).sort().pop() || null;
    const total = sum(inQ);
    return {
      id: g.id, code: g.code, name: g.name,
      meetings: inQ.length, total, avg: inQ.length ? Math.round(total / inQ.length) : null,
      lastDate: last,
      daysSince: last ? Math.round((new Date(today) - new Date(last)) / 864e5) : null,
    };
  });
  // Congregation order, not a ranking: this is a table people scan for one
  // particular group, so it must be in the same order as every other group
  // list in the app.
  const perGroup = sortGroups(perGroupUnsorted);
  out.groups = {
    groupCount: groups.length,
    meetings: perGroup.reduce((a, g) => a + g.meetings, 0),
    total: perGroup.reduce((a, g) => a + g.total, 0),
    reporting: perGroup.filter(g => g.meetings > 0).length,
    perGroup,
    // "Nothing logged in five weeks" — the groups worth a nudge.
    stale: perGroup.filter(g => g.daysSince === null || g.daysSince > 35),
  };
  res.json(out);
});

module.exports = router;
module.exports.badCount = badCount;
