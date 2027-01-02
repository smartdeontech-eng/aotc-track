// The Congregational Conference (utils/congConference.js says who may do what).
// Every address starts with the year under review: /api/congconf/2026/...
'use strict';
const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const db = require('../utils/db');
const { requireAuth } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLog');
const { actor } = require('../utils/scope');
const { activeUsers } = require('../utils/accountStatus');
const { yearError, activeYear, conferenceRow, conferenceStatus } = require('../utils/reportPeriod');
const push = require('../utils/push');
const K = require('../utils/congConference');
const Docs = require('../utils/congConferenceDocs');
const Print = require('../utils/congConferencePrint');
const { C, clean, LONG, ofYear } = K;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024, files: 1 } });
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const no = (res, status, error, more) => res.status(status).json({ error, ...(more || {}) });
const log = (req, action, label, id) => logActivity({ ...actor(req), action, entityType: 'conference', entityId: id || req.conf.id, entityLabel: label || `${req.conf.year}` });

router.use(requireAuth);
router.param('year', (req, res, next, year) => {
  req.year = Number(year);
  if (!Number.isInteger(req.year)) return no(res, 400, 'That is not a year.');
  req.conf = K.conference(req.year) || null;
  req.me = db.findById('users', req.user.id);
  req.who = K.whoIs(req.year, req.me);
  next();
});
const ready = (req, res, next) => (req.conf ? next() : no(res, 404, `The ${req.year} Conference has not been set up yet.`));
const managers = (req, res, next) => (req.who.manager ? next() : no(res, 403, 'Only the Session Clerk or an administrator can do this.'));
const scribes = (req, res, next) => (req.who.minutes ? next() : no(res, 403, 'Only the Session Clerk, an administrator or somebody named to take the minutes can do this.'));
// Everything the minutes print is closed once they are final: appendices too.
const notFinal = (req, res, next) => (req.conf.minutesStatus === 'final' ? no(res, 423, 'The minutes are marked final. The Session Clerk can open them again.') : next());
const row = (coll, what) => (req, res, next) => { req.row = K.one(coll, req.year, req.params.id); return req.row ? next() : no(res, 404, `That ${what} is no longer there. Refresh the page.`); };
// A newer save elsewhere is never written over.
const stale = (req, res, rec) => (Number(req.body.rev) === Number(rec.rev || 0) ? false : (no(res, 409, 'Somebody else has changed this since you opened it. Copy what you typed, then refresh the page.', { current: rec }), true));
const tooLong = (res, ...texts) => (texts.some(t => String(t || '').length > LONG) ? (no(res, 400, `That is too long. Keep it under ${LONG.toLocaleString('en-GB')} characters.`), true) : false);

// ---- Reading -----------------------------------------------------------------------
router.get('/', (req, res) => {
  const list = db.readAll(C.conf).map(c => ({ year: Number(c.year), number: c.number, date: c.date })).sort((a, b) => b.year - a.year);
  const years = db.readAll('years').map(y => Number(y.year)).sort((a, b) => b - a);
  // The one being prepared: from October the year that is ending, then until it is
  // December the year before (the Conference sits in January or February).
  const now = new Date(), due = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
  res.json({ list, years, suggested: years.includes(due) || !years.length ? due : activeYear() || due, manager: K.manager(db.findById('users', req.user.id)) });
});

function delegateOut(who, d) {
  const out = { id: d.id, name: d.name, position: d.position, bodyType: d.bodyType, bodyId: d.bodyId, bodyName: d.bodyName, designation: d.designation, present: !!d.present, arrivedAt: d.arrivedAt || '' };
  if (who.manager || who.groupsShared) { out.workshopId = d.workshopId; out.workshopRole = d.workshopRole || ''; }
  if (who.manager) { out.userId = d.userId; out.phone = d.phone || ''; out.login = !!d.userId; }
  return out;
}
function paperOut(req, p) {
  const open = K.canReadPaper(req.who, req.conf, p), state = K.paperState(req.year, p);
  return { id: p.id, kind: p.kind, slot: p.slot || '', title: p.title, bodyType: p.bodyType || '', bodyId: p.bodyId || null, order: p.order, source: p.source || '', inBrochure: p.inBrochure !== false, state, canOpen: open && state !== 'waiting',
    workshopId: req.who.manager || req.who.groupsShared ? p.workshopId || null : null, mine: !!p.bodyType && req.who.actsFor(p.bodyType, p.bodyId),
    ...(p.source === 'file' ? { fileName: p.originalName, size: p.size } : {}), ...(req.who.manager ? { text: p.source === 'text' ? p.text : '', author: p.author || '' } : {}) };
}
function workshopOut(req, w, papers, full) {
  const all = papers.filter(p => Number(p.workshopId) === Number(w.id));
  const out = { id: w.id, name: w.name, order: w.order, status: w.status, submittedAt: w.submittedAt || '', submittedBy: w.submittedBy || '', papers: all.length,
    reviewed: all.filter(p => K.hasWords(K.reviewOf(w.id, p.id))).length, canRead: K.canReadWorkshop(req.who, req.conf, w), canWrite: req.conf.minutesStatus !== 'final' && K.canWriteWorkshop(req.who, w) };
  if (req.who.minutes) out.presentation = w.presentation || {};
  if (full && out.canRead) {
    out.rev = w.rev || 0; out.general = w.general || ''; out.decisions = w.decisions || '';
    out.reviews = all.map(p => { const r = K.reviewOf(w.id, p.id); return { paperId: p.id, title: p.title, kind: p.kind, state: K.paperState(req.year, p), canOpen: K.canReadPaper(req.who, req.conf, p) && K.paperState(req.year, p) !== 'waiting', questions: K.questionsFor(p), answers: (r && r.answers) || {}, rev: (r && r.rev) || 0, savedBy: (r && r.savedBy) || '' }; });
  }
  return out;
}
const publicConf = (conf, who) => { const { staff, createdBy, frozen, ...c } = conf; return who.manager ? { ...c, staff: staff || [] } : c; };

router.get('/:year', (req, res) => {
  const { who, conf, year } = req;
  const error = yearError(year); if (error) return no(res, 404, error);
  const me = { manager: who.manager, arrivals: who.arrivals, minutes: who.minutes, overseer: who.overseer, helper: who.helper, everyBody: who.everyBody };
  if (!conf) return res.json({ year, conf: null, me, suggest: { number: K.conferenceNumber(year), date: year === 2026 ? '2027-01-23' : '' } });
  who.groupsShared = !!conf.groupsShared || who.minutes;
  const delegates = K.delegatesInOrder(year), papers = ofYear(C.pap, year), groups = ofYear(C.ws, year);
  const bodies = who.bodies.map(b => ({ ...b, delegates: delegates.filter(d => d.bodyType === b.type && Number(d.bodyId) === b.id).length, annual: conferenceStatus(conferenceRow(year, b.type, b.id)),
    members: who.everyBody && !who.manager ? undefined : db.findAll('members', m => m.entityType === b.type && Number(m.entityId) === b.id).map(m => ({ id: m.id, name: m.name, position: m.position || '' })) }));
  const out = {
    year, conf: publicConf(conf, who), me: { ...me, delegate: who.delegate ? delegateOut(who, who.delegate) : null, workshopId: who.workshopId, bodies },
    sat: K.sat(conf), today: K.today(), name: K.conferenceName(conf), number: K.ordinal(conf.number),
    delegates: delegates.map(d => delegateOut(who, d)), roll: K.roll(year), papers: papers.map(p => paperOut(req, p)),
    workshops: who.groupsShared || who.manager ? groups.map(w => workshopOut(req, w, papers, false)) : [],
    decisions: [], // What was said and agreed on the day is part of the minutes, so it waits for them.
    matters: who.minutes || (conf.minutesShared && (who.delegate || who.overseer)) ? ofYear(C.mat, year) : who.delegate || who.overseer ? ofYear(C.mat, year).map(m => ({ id: m.id, issue: m.issue, response: m.response })) : [],
    kinds: { papers: K.PAPER_KINDS, outcomes: K.OUTCOMES, answers: K.ANSWERS, duties: K.DUTIES, designations: K.DESIGNATIONS },
  };
  const mayDecide = who.minutes || (conf.minutesShared && (who.delegate || who.overseer));
  if (mayDecide) out.decisions = ofYear(C.dec, year);
  if (who.minutes) { out.sections = ofYear(C.sec, year); out.fromGroups = K.groupRecommendations(year); out.departed = Docs.departed(year).length; }
  if (who.manager) { out.clashes = K.clashes(year); out.accounts = activeUsers(u => !u.linkedTo).map(u => ({ id: u.id, name: u.name })).sort((a, b) => String(a.name).localeCompare(String(b.name))); out.lastConference = !!K.conference(year - 1); }
  out.canReadMinutes = who.minutes || (!!conf.minutesShared && (!!who.delegate || who.overseer || who.bodies.length > 0));
  out.canReadBrochure = who.manager || (!!conf.brochureShared && (!!who.delegate || who.helper || who.overseer || who.bodies.length > 0));
  res.json(out);
});

// ---- Setting up --------------------------------------------------------------------
router.post('/:year', managers, (req, res) => {
  const error = yearError(req.year); if (error) return no(res, 400, error);
  if (req.conf) return no(res, 409, 'This Conference is already set up.');
  if (!K.isDay(req.body.date)) return no(res, 400, 'Choose the date of the Conference.');
  req.conf = K.create(req.year, req.body, actor(req).userName);
  log(req, `Set up the ${K.conferenceName(req.conf)}`);
  res.status(201).json({ ok: true });
});
router.put('/:year', managers, ready, (req, res) => {
  const b = req.body, p = {};
  if (req.conf.minutesStatus === 'final' && ['date', 'number', 'venue', 'theme', 'scripture'].some(k => has(b, k) && String(b[k]) !== String(req.conf[k]))) return no(res, 423, 'The minutes are marked final, and these are printed in them. Open the minutes again first.');
  for (const k of ['date', 'delegatesDue', 'reviewsDue']) if (has(b, k)) { if (b[k] && !K.isDay(b[k])) return no(res, 400, 'One of the dates is not a real day.'); if (k === 'date' && !b[k]) return no(res, 400, 'Choose the date of the Conference.'); p[k] = b[k] || ''; }
  if (has(b, 'number')) { if (!(Number.isInteger(Number(b.number)) && Number(b.number) > 0)) return no(res, 400, 'The Conference number must be a whole number.'); p.number = Number(b.number); }
  if (has(b, 'perBody')) { const n = Number(b.perBody); if (!(Number.isInteger(n) && n >= 1 && n <= 10)) return no(res, 400, 'Choose from 1 to 10 delegates for each body.'); p.perBody = n; }
  if (has(b, 'perCommittee')) { const n = Number(b.perCommittee); if (!(Number.isInteger(n) && n >= 1 && n <= 10)) return no(res, 400, 'Choose from 1 to 10 delegates for each committee.'); p.perCommittee = n; }
  if (has(b, 'startTime')) { if (!K.isTime(b.startTime)) return no(res, 400, 'Choose the starting time.'); p.startTime = b.startTime; }
  [['venue', 160], ['theme', 300], ['scripture', 120]].forEach(([k, n]) => { if (has(b, k)) p[k] = clean(b[k], n); });
  const next = { ...req.conf, ...p };
  for (const [k, what] of [['delegatesDue', 'Delegates'], ['reviewsDue', 'Workshop reports']]) if (next[k] && next[k] > next.date) return no(res, 400, `${what} must be due on or before the day of the Conference.`);
  if (has(b, 'staff')) {
    if (!Array.isArray(b.staff)) return no(res, 400, 'The list of helpers could not be read.');
    const live = new Set(activeUsers().map(u => Number(u.id))), seen = new Set();
    p.staff = b.staff.filter(s => s && typeof s === 'object').map(s => ({ userId: Number(s.userId), duties: [].concat(s.duties || []).filter(d => K.DUTIES[d]) })).filter(s => live.has(s.userId) && s.duties.length && !seen.has(s.userId) && seen.add(s.userId));
  }
  if (b.helper && typeof b.helper === 'object') { // one person, so two managers do not undo each other
    const id = Number(b.helper.userId), duties = [].concat(b.helper.duties || []).filter(d => K.DUTIES[d]);
    if (!activeUsers().some(u => Number(u.id) === id)) return no(res, 404, 'That login was not found.');
    p.staff = [...(req.conf.staff || []).filter(s => Number(s.userId) !== id), ...(duties.length ? [{ userId: id, duties }] : [])];
  }
  if (has(b, 'programme')) {
    if (has(b, 'rev') && Number(b.rev) !== Number(req.conf.programmeRev || 0)) return no(res, 409, 'Somebody else has changed the order of proceedings since you opened it. Copy what you typed, then refresh the page.');
    p.programmeRev = Number(req.conf.programmeRev || 0) + 1;
    if (!Array.isArray(b.programme) || b.programme.length > 80) return no(res, 400, 'The order of proceedings could not be read.');
    p.programme = b.programme.filter(r => r && typeof r === 'object').map((r, i) => ({ id: i + 1, time: K.isTime(r.time) ? r.time : '', section: clean(r.section, 80), item: clean(r.item, 200), who: clean(r.who, 160) })).filter(r => r.item);
  }
  db.update(C.conf, req.conf.id, p);
  log(req, `Changed the Conference’s ${Object.keys(p).filter(k => k !== 'programmeRev').join(', ')}`);
  res.json({ ok: true, rev: p.programmeRev });
});
// What people other than the Clerk may now see. Sharing the groups tells each
// member who has a login; nothing goes out by text or email.
router.post('/:year/share', managers, ready, (req, res) => {
  const what = { groups: 'groupsShared', reports: 'reportsShared', brochure: 'brochureShared', minutes: 'minutesShared' }[req.body.what];
  if (!what) return no(res, 400, 'Nothing to share was named.');
  const on = req.body.on !== false;
  if (what === 'minutesShared' && on && req.conf.minutesStatus !== 'final') return no(res, 400, 'Mark the minutes final before sharing them.');
  const groups = ofYear(C.ws, req.year), del = ofYear(C.del, req.year);
  if (what === 'groupsShared' && on && !del.some(d => d.workshopId)) return no(res, 400, 'Nobody is in a workshop group yet.');
  db.update(C.conf, req.conf.id, { [what]: on });
  let told = 0;
  if (on && !req.conf[what]) {
    const send = (ids, title, body) => { if (!ids.length) return; told += ids.length; Promise.resolve(push.sendPushToUsers(ids, { title, body, url: '/conference.html' })).catch(() => {}); };
    if (what === 'groupsShared') groups.forEach(w => { const mine = del.filter(d => Number(d.workshopId) === w.id); send([...new Set(mine.map(d => d.userId).filter(Boolean))], `Workshop group ${w.name}`, `You are in the ${w.name} workshop group for the Conference on ${Docs.longDay(req.conf.date)}. Your papers are ready to read${req.conf.reviewsDue ? `, and the group’s report is due by ${Docs.longDay(req.conf.reviewsDue)}` : ''}.`); });
    else send([...new Set(del.map(d => d.userId).filter(Boolean))], K.conferenceName(req.conf), { reportsShared: 'The workshop reports are ready to read.', brochureShared: 'The Conference brochure is ready to read.', minutesShared: 'The minutes of the Conference are ready to read.' }[what]);
  }
  log(req, `${on ? 'Shared' : 'Stopped sharing'} the Conference’s ${req.body.what}`);
  res.json({ ok: true, told });
});

// Told once the groups are shared, whoever is put in one later.
function tellPlaced(conf, d) {
  const w = d && d.workshopId && d.userId && conf.groupsShared ? K.one(C.ws, conf.year, d.workshopId) : null; if (!w) return;
  Promise.resolve(push.sendPushToUsers([d.userId], { title: `Workshop group ${w.name}`, body: `You are in the ${w.name} workshop group for the Conference on ${Docs.longDay(conf.date)}. Your papers are ready to read.`, url: '/conference.html' })).catch(() => {});
}

// ---- Delegates ---------------------------------------------------------------------
const OTHER = { agent: 'Agents', presbyter: 'Presbyters', administration: 'Church Administration', guest: 'In attendance' };
// Which body a delegate is for, and whether this person may add to it.
function placeFor(req, res) {
  const { bodyType, bodyId } = req.body;
  if (['group', 'committee'].includes(bodyType)) {
    const b = K.bodyOf(bodyType, bodyId); if (!b) { no(res, 404, 'That committee or group was not found.'); return null; }
    if (req.who.manager) return { bodyType, bodyId: b.id, bodyName: b.name };
    if (!req.who.actsFor(bodyType, bodyId)) { if (req.who.arrivals && K.sat(req.conf)) return { bodyType, bodyId: b.id, bodyName: b.name }; no(res, 403, 'You can only name delegates for your own committee or group.'); return null; }
    if (req.conf.groupsShared || K.sat(req.conf) || (req.conf.delegatesDue && K.today() > req.conf.delegatesDue)) { if (req.who.arrivals && K.sat(req.conf)) return { bodyType, bodyId: b.id, bodyName: b.name }; no(res, 423, 'The list of delegates is closed. Ask the Session Clerk to change it.'); return null; }
    return { bodyType, bodyId: b.id, bodyName: b.name, limited: true };
  }
  if (!req.who.manager && !(req.who.arrivals && K.sat(req.conf))) { no(res, 403, 'Only the Session Clerk can add this person.'); return null; }
  if (bodyType === 'office') return { bodyType, bodyId: null, bodyName: clean(req.body.bodyName, 120) || clean(req.body.position, 80) || 'Office' };
  if (!OTHER[bodyType]) { no(res, 400, 'Choose who this person is there for.'); return null; }
  return { bodyType, bodyId: null, bodyName: OTHER[bodyType] };
}
router.post('/:year/delegates', ready, notFinal, (req, res) => {
  const place = placeFor(req, res); if (!place) return;
  if (place.limited) { const max = K.allowed(req.conf, place.bodyType), n = ofYear(C.del, req.year).filter(d => d.bodyType === place.bodyType && Number(d.bodyId) === place.bodyId).length; if (n >= max) return no(res, 400, `Each ${place.bodyType} sends ${max}. Remove one first, or ask the Session Clerk.`); }
  const b = req.body; let from = { name: b.name, position: b.position, phone: b.phone };
  if (b.memberId) {
    const m = db.findById('members', Number(b.memberId));
    if (!m || m.entityType !== place.bodyType || Number(m.entityId) !== Number(place.bodyId)) return no(res, 400, 'That person is not on this committee’s or group’s list.');
    from = { name: m.name, position: clean(b.position) || m.position, phone: m.phone, email: m.email, memberId: m.id };
  }
  const designation = place.bodyType === 'guest' ? 'In attendance' : place.bodyType === 'administration' ? 'Official' : req.who.manager ? b.designation : 'Delegate';
  const r = K.addDelegate(req.year, { ...from, ...place, designation, userId: K.accountFor(from, activeUsers()), addedBy: actor(req).userName, force: b.force === true });
  if (r.error) return no(res, r.twin ? 409 : 400, r.error, r.twin ? { similar: !!r.similar } : {});
  if (b.present && req.who.arrivals && K.sat(req.conf)) db.update(C.del, r.rec.id, { present: true, arrivedAt: new Date().toISOString() });
  log(req, `Added ${r.rec.name} to the Conference, for ${r.rec.bodyName}`, r.rec.name, r.rec.id);
  res.status(201).json({ id: r.rec.id });
});
router.post('/:year/delegates/fill', managers, ready, notFinal, (req, res) => { const r = K.fillDelegates(req.year, actor(req).userName); log(req, `Brought ${r.added} people onto the list of delegates`); res.json(r); });
router.put('/:year/delegates/:id', managers, ready, notFinal, row(C.del, 'person'), (req, res) => {
  const b = req.body, p = {};
  if (has(b, 'name')) { p.name = clean(b.name, 100); if (!p.name) return no(res, 400, 'Type the person’s name.'); }
  if (has(b, 'position')) p.position = clean(b.position, 80);
  if (has(b, 'phone')) p.phone = clean(b.phone, 30);
  if (has(b, 'designation')) { if (!K.DESIGNATIONS.includes(b.designation)) return no(res, 400, 'Choose delegate, official or in attendance.'); p.designation = b.designation; }
  if (has(b, 'userId')) {
    const u = b.userId ? db.findById('users', Number(b.userId)) : null;
    if (b.userId && !u) return no(res, 404, 'That login was not found.');
    const uid = u ? Number(u.linkedTo || u.id) : null, other = uid && ofYear(C.del, req.year).find(d => Number(d.userId) === uid && d.id !== req.row.id);
    if (other) return no(res, 409, `That login already belongs to ${other.name}.`);
    p.userId = uid;
  }
  const moving = has(b, 'workshopId') && Number(b.workshopId || 0) !== Number(req.row.workshopId || 0);
  if (moving) { const w = b.workshopId ? K.one(C.ws, req.year, b.workshopId) : null; if (b.workshopId && !w) return no(res, 404, 'That workshop group was not found.'); p.workshopId = w ? w.id : null; p.workshopRole = ''; }
  if (has(b, 'workshopRole')) {
    const ws = moving ? p.workshopId : req.row.workshopId;
    if (b.workshopRole && !['chair', 'secretary'].includes(b.workshopRole)) return no(res, 400, 'Choose chairperson or secretary.');
    if (b.workshopRole && !moving && req.row.workshopRole && req.row.workshopRole !== b.workshopRole) return no(res, 409, `${req.row.name} is already the ${req.row.workshopRole === 'chair' ? 'chairperson' : 'secretary'} of this group. Choose somebody else, or change that first.`);
    if (b.workshopRole && !ws) return no(res, 400, 'Put this person in a workshop group first.');
    if (b.workshopRole) ofYear(C.del, req.year).filter(d => d.id !== req.row.id && Number(d.workshopId) === Number(ws) && d.workshopRole === b.workshopRole).forEach(d => db.update(C.del, d.id, { workshopRole: '' }));
    p.workshopRole = b.workshopRole || '';
  }
  const now = db.update(C.del, req.row.id, p); if (moving) tellPlaced(req.conf, now || K.one(C.del, req.year, req.row.id));
  log(req, `Changed ${req.row.name} on the list of delegates`, req.row.name, req.row.id);
  res.json({ ok: true });
});
router.delete('/:year/delegates/:id', ready, notFinal, row(C.del, 'person'), (req, res) => {
  const d = req.row;
  if (!req.who.manager) {
    if (!['group', 'committee'].includes(d.bodyType) || !req.who.actsFor(d.bodyType, d.bodyId)) return no(res, 403, 'You can only change the delegates of your own committee or group.');
    if (req.conf.groupsShared || K.sat(req.conf) || (req.conf.delegatesDue && K.today() > req.conf.delegatesDue)) return no(res, 423, 'The list of delegates is closed. Ask the Session Clerk to change it.');
  }
  if (d.present) return no(res, 400, `${d.name} is marked as present. Undo that first.`);
  db.remove(C.del, d.id);
  logActivity({ ...actor(req), action: `Removed ${d.name} from the list of delegates`, entityType: 'conference', entityId: d.id, entityLabel: d.name, snapshot: d });
  res.json({ ok: true });
});
router.post('/:year/delegates/:id/arrive', ready, notFinal, row(C.del, 'person'), (req, res) => {
  if (!req.who.arrivals) return no(res, 403, 'Only the Session Clerk or somebody named to take the register can do this.');
  const on = req.body.present !== false;
  if (on && !K.sat(req.conf)) return no(res, 400, `The register opens on the day, ${Docs.longDay(req.conf.date)}.`);
  // Two people at the door may tap the same name; the first time stands.
  const d = db.mutate(C.del, req.row.id, cur => ({ ...cur, present: on, arrivedAt: on ? cur.arrivedAt || new Date().toISOString() : '' }));
  log(req, `Marked ${d.name} ${on ? 'present' : 'not present'} at the Conference`, d.name, d.id);
  res.json({ id: d.id, present: d.present, arrivedAt: d.arrivedAt });
});

// The roll call: the number present for each body, typed as the roll is called.
// Only the numbers that changed are sent, so two people can take it together.
router.put('/:year/roll', ready, (req, res) => {
  if (!req.who.arrivals && !req.who.minutes) return no(res, 403, 'Only the Session Clerk or somebody named to take the register or the minutes can do this.');
  if (!K.sat(req.conf)) return no(res, 400, `The roll is called on the day, ${Docs.longDay(req.conf.date)}.`);
  if (req.conf.minutesStatus === 'final') return no(res, 423, 'The minutes are marked final. The Session Clerk can open them again.');
  const known = new Set(K.roll(req.year).map(r => r.key)), given = req.body.counts && typeof req.body.counts === 'object' ? req.body.counts : {}, fresh = {};
  for (const [k, v] of Object.entries(given)) {
    if (!known.has(k)) return no(res, 404, 'One of the groups on the roll is no longer there. Refresh the page.');
    const t = String(v == null ? '' : v).trim(); if (t && !/^\d{1,4}$/.test(t)) return no(res, 400, 'The number present must be a whole number.');
    fresh[k] = t === '' ? null : Number(t);
  }
  if (req.body.time && !K.isTime(req.body.time)) return no(res, 400, 'That is not a time.');
  const conf = db.mutate(C.conf, req.conf.id, cur => {
    const was = cur.rollCall || {}, counts = { ...(was.counts || {}), ...fresh };
    Object.keys(counts).forEach(k => { if (counts[k] == null) delete counts[k]; });
    // A time the page filled in by itself never replaces one that is there.
    const time = has(req.body, 'time') && !(req.body.autoTime && was.time) ? req.body.time || '' : was.time || '';
    return { ...cur, rollCall: { ...was, counts, time, takenBy: actor(req).userName } };
  });
  log(req, 'Took the roll of delegates'); res.json({ rollCall: conf.rollCall });
});

// ---- Workshop groups ---------------------------------------------------------------
router.post('/:year/workshops', managers, ready, notFinal, (req, res) => {
  const name = clean(req.body.name, 60); if (!name) return no(res, 400, 'Give the group a name.');
  const all = ofYear(C.ws, req.year);
  if (all.some(w => w.name.toLowerCase() === name.toLowerCase())) return no(res, 409, 'There is already a group with that name.');
  const w = db.insert(C.ws, K.newGroup(req.year, name, K.nextOrder(all)));
  log(req, `Added the ${name} workshop group`, name, w.id); res.status(201).json({ id: w.id });
});
router.post('/:year/workshops/suggest', managers, ready, notFinal, (req, res) => {
  const r = K.suggestGroups(req.year, { count: req.body.count, restart: !!req.body.restart }, actor(req).userName);
  if (r.error) return no(res, 409, r.error);
  log(req, `Shared ${r.placed} people out among ${r.groups} workshop groups`); (r.placedIds || []).forEach(id => tellPlaced(req.conf, K.one(C.del, req.year, id))); res.json({ placed: r.placed, groups: r.groups });
});
router.get('/:year/workshops/:id', ready, row(C.ws, 'group'), (req, res) => {
  if (!K.canReadWorkshop(req.who, req.conf, req.row)) return no(res, 403, 'This group’s report is not open to you yet.');
  const papers = ofYear(C.pap, req.year);
  res.json({ ...workshopOut(req, req.row, papers, true), members: Docs.members(req.year, req.row).map(d => ({ id: d.id, name: d.name, role: d.workshopRole || '', bodyName: d.bodyName, present: !!d.present })), unfinished: K.unfinished(req.year, req.row) });
});
router.put('/:year/workshops/:id', managers, ready, notFinal, row(C.ws, 'group'), (req, res) => {
  const name = clean(req.body.name, 60); if (!name) return no(res, 400, 'Give the group a name.');
  if (ofYear(C.ws, req.year).some(w => w.id !== req.row.id && w.name.toLowerCase() === name.toLowerCase())) return no(res, 409, 'There is already a group with that name.');
  db.update(C.ws, req.row.id, { name }); res.json({ ok: true });
});
router.delete('/:year/workshops/:id', managers, ready, notFinal, row(C.ws, 'group'), (req, res) => {
  const w = req.row;
  if (K.spokenOf(req.year, w)) return no(res, 409, `The minutes or a motion mention the ${w.name} group, so it cannot be removed.`);
  if (w.status === 'submitted' || w.general || w.decisions || db.findAll(C.rev, r => Number(r.workshopId) === w.id).some(K.hasWords)) return no(res, 409, `The ${w.name} group has written something, so it cannot be removed.`);
  ofYear(C.del, req.year).filter(d => Number(d.workshopId) === w.id).forEach(d => db.update(C.del, d.id, { workshopId: null, workshopRole: '' }));
  ofYear(C.pap, req.year).filter(p => Number(p.workshopId) === w.id).forEach(p => db.update(C.pap, p.id, { workshopId: null }));
  db.remove(C.ws, w.id); log(req, `Removed the ${w.name} workshop group`, w.name, w.id); res.json({ ok: true });
});
const writable = (req, res, next) => {
  if (K.canWriteWorkshop(req.who, req.row)) return next();
  return req.row.status === 'submitted' ? no(res, 423, 'This report has been sent in. Ask the Session Clerk to open it again.') : no(res, 403, 'Only members of this group can write its report.');
};
router.put('/:year/workshops/:id/words', ready, notFinal, row(C.ws, 'group'), writable, (req, res) => {
  if (tooLong(res, req.body.general, req.body.decisions) || stale(req, res, req.row)) return;
  const p = { rev: Number(req.row.rev || 0) + 1 };
  ['general', 'decisions'].forEach(k => { if (has(req.body, k)) p[k] = clean(req.body[k], LONG); });
  db.update(C.ws, req.row.id, p); res.json({ rev: p.rev });
});
router.put('/:year/workshops/:id/reviews/:paperId', ready, notFinal, row(C.ws, 'group'), writable, (req, res) => {
  const paper = K.one(C.pap, req.year, req.params.paperId);
  if (!paper || Number(paper.workshopId) !== req.row.id) return no(res, 404, 'This paper is no longer with your group. Refresh the page.');
  const given = req.body.answers || {}, answers = {};
  if (tooLong(res, ...Object.values(given))) return;
  K.questionsFor(paper).forEach(([k]) => { answers[k] = clean(given[k], LONG); });
  const rec = K.reviewOf(req.row.id, paper.id);
  if (stale(req, res, rec || { rev: 0 })) return;
  const p = { answers, rev: Number((rec && rec.rev) || 0) + 1, savedBy: actor(req).userName, savedAt: new Date().toISOString() };
  if (rec) db.update(C.rev, rec.id, p); else db.insert(C.rev, { year: req.year, workshopId: req.row.id, paperId: paper.id, ...p });
  res.json({ rev: p.rev, savedBy: p.savedBy });
});
router.post('/:year/workshops/:id/submit', ready, notFinal, row(C.ws, 'group'), writable, (req, res) => {
  const d = req.who.delegate;
  if (!req.who.manager && !(d && d.workshopRole)) return no(res, 403, 'The group’s chairperson or secretary sends the report.');
  const left = K.unfinished(req.year, req.row);
  if (left.length) return no(res, 400, `Nothing is written yet on: ${left.join(', ')}. Where there is nothing to say, write Nil.`, { left });
  if (!ofYear(C.pap, req.year).some(p => Number(p.workshopId) === req.row.id)) return no(res, 400, 'This group has no papers to review yet.');
  db.update(C.ws, req.row.id, { status: 'submitted', submittedAt: new Date().toISOString(), submittedBy: actor(req).userName });
  log(req, `Sent in the ${req.row.name} workshop group’s report`, req.row.name, req.row.id);
  const clerks = activeUsers(u => (u.permissions || []).includes('approvals.manage') && u.id !== req.user.id).map(u => u.id);
  if (clerks.length) Promise.resolve(push.sendPushToUsers(clerks, { title: 'Workshop report received', body: `The ${req.row.name} group has sent in its report for the Conference.`, url: '/conference.html' })).catch(() => {});
  res.json({ ok: true });
});
router.post('/:year/workshops/:id/reopen', managers, ready, notFinal, row(C.ws, 'group'), (req, res) => {
  if (req.row.status !== 'submitted') return no(res, 400, 'This report has not been sent in, so it is open already.');
  db.update(C.ws, req.row.id, { status: 'draft', submittedAt: '', submittedBy: '' });
  log(req, `Opened the ${req.row.name} workshop group’s report again`, req.row.name, req.row.id);
  const ids = [...new Set(ofYear(C.del, req.year).filter(d => Number(d.workshopId) === req.row.id).map(d => d.userId).filter(Boolean))];
  if (ids.length && req.conf.groupsShared) Promise.resolve(push.sendPushToUsers(ids, { title: 'Your workshop report is open again', body: `The Session Clerk has opened the ${req.row.name} group’s report so it can be changed. Send it in again when it is ready.`, url: '/conference.html' })).catch(() => {});
  res.json({ ok: true });
});
router.put('/:year/workshops/:id/presentation', scribes, ready, notFinal, row(C.ws, 'group'), (req, res) => {
  if (tooLong(res, req.body.comments)) return;
  const was = req.row.presentation || {};
  if (stale(req, res, was)) return;
  const p = { presenter: clean(req.body.presenter, 120), movedBy: clean(req.body.movedBy, 120), secondedBy: clean(req.body.secondedBy, 120), comments: clean(req.body.comments, LONG), rev: Number(was.rev || 0) + 1 };
  db.update(C.ws, req.row.id, { presentation: p }); res.json({ rev: p.rev });
});

// ---- Papers ------------------------------------------------------------------------
// A paper a workshop group reviewed is part of Appendix B, so it closes with the minutes.
const closed = (req, res, next) => (req.row.workshopId || has(req.body, 'workshopId') ? notFinal(req, res, next) : next());
const isPdf = f => f && f.buffer.length > 4 && f.buffer.slice(0, 1024).includes('%PDF');
const dropFile = p => { if (p.source === 'file' && p.filename) { try { fs.unlinkSync(path.join(Docs.FILES_DIR, path.basename(p.filename))); } catch (e) { /* already gone */ } } };
router.post('/:year/papers', managers, ready, (req, res) => {
  const title = clean(req.body.title, 200), kind = K.PAPER_KINDS[req.body.kind] ? req.body.kind : 'other';
  if (!title) return no(res, 400, 'Give the paper a title.');
  if (['report', 'clerk', 'minutes'].includes(kind)) return no(res, 400, 'Choose an address, accounts or another paper.');
  const p = db.insert(C.pap, { year: req.year, order: K.nextOrder(ofYear(C.pap, req.year)), kind, title, source: '', workshopId: null, inBrochure: true });
  log(req, `Added the paper ${title}`, title, p.id); res.status(201).json({ id: p.id });
});
router.post('/:year/papers/fill', managers, ready, (req, res) => res.json({ added: K.fillPapers(req.year) }));
router.put('/:year/papers/order', managers, ready, (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number) : [], all = ofYear(C.pap, req.year);
  if (ids.length !== all.length || new Set(ids).size !== ids.length || !all.every(p => ids.includes(p.id))) return no(res, 409, 'The list of papers has changed. Refresh the page.');
  ids.forEach((id, i) => db.update(C.pap, id, { order: i + 1 })); res.json({ ok: true });
});
router.put('/:year/papers/:id', managers, ready, row(C.pap, 'paper'), closed, (req, res) => {
  const b = req.body, p = {}; let carry = null;
  if (has(b, 'title')) { p.title = clean(b.title, 200); if (!p.title) return no(res, 400, 'Give the paper a title.'); }
  if (has(b, 'inBrochure')) p.inBrochure = !!b.inBrochure;
  if (has(b, 'workshopId')) {
    const w = b.workshopId ? K.one(C.ws, req.year, b.workshopId) : null;
    if (b.workshopId && !w) return no(res, 404, 'That workshop group was not found.');
    const from = K.one(C.ws, req.year, req.row.workshopId);
    if ((w && w.status === 'submitted') || (from && from.status === 'submitted' && (!w || w.id !== from.id))) return no(res, 423, `The ${(w && w.status === 'submitted' ? w : from).name} group has sent in its report. Open it again first.`);
    p.workshopId = w ? w.id : null;
    // What a group has written on a paper goes with it, and is never left out of sight.
    const rev = from && (!w || w.id !== from.id) ? K.reviewOf(from.id, req.row.id) : null;
    if (K.hasWords(rev)) { if (!w) return no(res, 409, `The ${from.name} group has written on this paper, so it must stay with a group.`); carry = { rev, to: w.id }; }
  }
  if (has(b, 'author')) p.author = clean(b.author, 160);
  if (has(b, 'text')) {
    if (tooLong(res, b.text)) return;
    const text = clean(b.text, LONG);
    if (text) { dropFile(req.row); Object.assign(p, { source: 'text', text, filename: '', originalName: '' }); } else if (req.row.source === 'text') Object.assign(p, { source: '', text: '' });
  }
  if (carry) {
    const there = db.findAll(C.rev, r => Number(r.workshopId) === carry.to && Number(r.paperId) === req.row.id);
    db.update(C.rev, carry.rev.id, { workshopId: carry.to, rev: Math.max(Number(carry.rev.rev || 0), ...there.map(r => Number(r.rev || 0))) + 1 });
    there.forEach(r => db.remove(C.rev, r.id)); // empty: a paper has one group, and its words are the ones carried
  }
  db.update(C.pap, req.row.id, p); log(req, `Changed the paper ${p.title || req.row.title}`, req.row.title, req.row.id); res.json({ ok: true });
});
// The Clerk puts in any paper; a committee's or group's secretary its own accounts.
const mayPut = (req, p) => req.who.manager || (p.kind === 'accounts' && p.bodyType && req.who.actsFor(p.bodyType, p.bodyId) && !req.conf.brochureShared && !K.sat(req.conf));
router.post('/:year/papers/:id/file', ready, row(C.pap, 'paper'), closed, (req, res, next) => {
  if (!mayPut(req, req.row)) return no(res, 403, req.row.kind === 'accounts' ? 'The accounts can no longer be changed here. Ask the Session Clerk.' : 'Only the Session Clerk can put in this paper.');
  upload.single('file')(req, res, async err => {
   try {
    if (err) return no(res, 400, err.code === 'LIMIT_FILE_SIZE' ? 'That file is over 25 MB.' : 'The file could not be read.');
    if (!isPdf(req.file)) return no(res, 400, 'Choose a PDF. In Word or Excel, use Save As or Export and choose PDF.');
    try { await require('pdf-lib').PDFDocument.load(req.file.buffer); } catch (e) { return no(res, 400, /encrypt/i.test(e.message) ? 'This PDF is locked, so its pages cannot go in the brochure. Open it, choose Print, save it as a new PDF, and put that in.' : 'This PDF is damaged. Save it again and put in the new one.'); }
    fs.mkdirSync(Docs.FILES_DIR, { recursive: true });
    const filename = `conference-${req.year}-${req.row.id}-${Date.now()}.pdf`;
    fs.writeFileSync(path.join(Docs.FILES_DIR, filename), req.file.buffer);
    dropFile(req.row);
    db.update(C.pap, req.row.id, { source: 'file', filename, originalName: clean(req.file.originalname, 200), size: req.file.size, text: '', author: '', putInBy: actor(req).userName });
    log(req, `Put in the file for ${req.row.title}`, req.row.title, req.row.id);
    res.json({ ok: true });
   } catch (e) { next(e); }
  });
});
router.delete('/:year/papers/:id/file', ready, row(C.pap, 'paper'), closed, (req, res) => {
  if (!mayPut(req, req.row)) return no(res, 403, 'Only the Session Clerk can take this file out.');
  if (req.row.source !== 'file') return no(res, 400, 'There is no file to take out.');
  dropFile(req.row); db.update(C.pap, req.row.id, { source: '', filename: '', originalName: '', size: 0 });
  log(req, `Took out the file for ${req.row.title}`, req.row.title, req.row.id); res.json({ ok: true });
});
router.delete('/:year/papers/:id', managers, ready, row(C.pap, 'paper'), closed, (req, res) => {
  if (db.findAll(C.rev, r => Number(r.paperId) === req.row.id).some(K.hasWords)) return no(res, 409, 'A workshop group has written on this paper, so it cannot be removed. Leave it out of the brochure instead.');
  dropFile(req.row); db.remove(C.pap, req.row.id); log(req, `Removed the paper ${req.row.title}`, req.row.title, req.row.id); res.json({ ok: true });
});
const send = (res, buf, name, type = 'application/pdf') => { res.setHeader('Content-Type', type); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Content-Disposition', `${type === DOCX ? 'attachment' : 'inline'}; filename="${name}"`); res.send(buf); };
router.get('/:year/papers/:id/file', ready, row(C.pap, 'paper'), wrap(async (req, res) => {
  if (!K.canReadPaper(req.who, req.conf, req.row)) return no(res, 403, 'This paper is not open to you.');
  const buf = await Docs.paperPdf(req.conf, req.row);
  return buf ? send(res, buf, `${Docs.safe(req.row.title)}.pdf`) : no(res, 404, `${req.row.title} is not in yet.`);
}));

// ---- The minutes -------------------------------------------------------------------
router.put('/:year/minutes', scribes, ready, (req, res) => {
  const p = {};
  if (has(req.body, 'status')) {
    if (!['draft', 'final'].includes(req.body.status)) return no(res, 400, 'Choose draft or final.');
    if (!req.who.manager) return no(res, 403, 'Only the Session Clerk or an administrator marks the minutes final.');
    if (req.body.status === 'final' && !K.sat(req.conf)) return no(res, 400, 'The Conference has not been held yet.');
    p.minutesStatus = req.body.status;
    // What the minutes print is held as it stands today; opening them again lets it move.
    p.frozen = p.minutesStatus === 'final' ? { roll: K.roll(req.year), papers: Object.fromEntries(ofYear(C.pap, req.year).map(x => [x.id, K.paperState(req.year, x)])) } : null; if (p.minutesStatus === 'draft') p.minutesShared = false;
  } else if (req.conf.minutesStatus === 'final') return no(res, 423, 'The minutes are marked final. The Session Clerk can open them again.');
  ['recordedBy', 'confirmedBy'].forEach(k => { if (has(req.body, k)) p[k] = clean(req.body[k], 400); });
  db.update(C.conf, req.conf.id, p); if (p.minutesStatus) log(req, `Marked the minutes of the Conference ${p.minutesStatus}`); res.json({ ok: true });
});
router.post('/:year/sections', scribes, ready, notFinal, (req, res) => {
  const title = clean(req.body.title, 160); if (!title) return no(res, 400, 'Give the heading some words.');
  const all = ofYear(C.sec, req.year), after = all.find(s => s.id === Number(req.body.after));
  const at = after ? all.indexOf(after) + 1 : all.length;
  const s = db.insert(C.sec, { year: req.year, key: `own-${Date.now()}`, title, order: at + 1, auto: '', motion: !!req.body.motion, time: '', body: '', movedBy: '', secondedBy: '', rev: 0 });
  all.splice(at, 0, s); all.forEach((x, i) => { if (x.order !== i + 1) db.update(C.sec, x.id, { order: i + 1 }); });
  res.status(201).json({ id: s.id });
});
router.put('/:year/sections/:id', scribes, ready, notFinal, row(C.sec, 'heading'), (req, res) => {
  const b = req.body;
  if (b.move === -1 || b.move === 1) {
    const all = ofYear(C.sec, req.year), i = all.findIndex(s => s.id === req.row.id), j = i + b.move;
    if (j >= 0 && j < all.length) { [all[i], all[j]] = [all[j], all[i]]; all.forEach((x, k) => { if (x.order !== k + 1) db.update(C.sec, x.id, { order: k + 1 }); }); }
    return res.json({ ok: true });
  }
  if (tooLong(res, b.body) || stale(req, res, req.row)) return;
  if (b.time && !K.isTime(b.time)) return no(res, 400, 'That is not a time.');
  const p = { rev: Number(req.row.rev || 0) + 1 };
  if (has(b, 'title')) { p.title = clean(b.title, 160) || req.row.title; }
  if (has(b, 'body')) p.body = clean(b.body, LONG);
  if (has(b, 'time')) p.time = b.time || '';
  ['movedBy', 'secondedBy'].forEach(k => { if (has(b, k)) p[k] = clean(b[k], 120); });
  db.update(C.sec, req.row.id, p); res.json({ rev: p.rev });
});
router.delete('/:year/sections/:id', scribes, ready, notFinal, row(C.sec, 'heading'), (req, res) => {
  if (!String(req.row.key).startsWith('own-')) return no(res, 400, 'This heading stays. If nothing is written under it, it is left out of the minutes.');
  db.remove(C.sec, req.row.id); logActivity({ ...actor(req), action: `Removed the heading ${req.row.title} from the Conference minutes`, entityType: 'conference', entityId: req.row.id, entityLabel: req.row.title, snapshot: req.row }); res.json({ ok: true });
});

// ---- Decisions, and the Session's answers ---------------------------------------------
function whoAndWhen(b, p, res) {
  if (has(b, 'owner')) p.owner = clean(b.owner, 160);
  if (has(b, 'due')) { if (b.due && !K.isDay(b.due)) { no(res, 400, 'That is not a real day.'); return null; } p.due = b.due || ''; }
  return p;
}
function decisionPatch(b, res) {
  if (tooLong(res, b.text, b.amendment)) return null;
  const p = {};
  if (has(b, 'text')) { p.text = clean(b.text, LONG); if (!p.text) { no(res, 400, 'Write what was proposed.'); return null; } }
  if (has(b, 'outcome')) { if (!K.OUTCOMES[b.outcome]) { no(res, 400, 'Choose what the Conference decided.'); return null; } p.outcome = b.outcome; }
  if (has(b, 'amendment')) p.amendment = clean(b.amendment, LONG);
  ['movedBy', 'secondedBy'].forEach(k => { if (has(b, k)) p[k] = clean(b[k], 120); });
  for (const k of ['votesFor', 'votesAgainst']) if (has(b, k)) { const v = String(b[k] == null ? '' : b[k]).trim(); if (v && !/^\d{1,5}$/.test(v)) { no(res, 400, 'Votes must be a whole number.'); return null; } p[k] = v === '' ? '' : Number(v); }
  if (has(b, 'forSession')) p.forSession = !!b.forSession;
  if (has(b, 'forDistrict')) p.forDistrict = !!b.forDistrict;
  return whoAndWhen(b, p, res);
}
router.post('/:year/decisions', scribes, ready, notFinal, (req, res) => {
  const all = ofYear(C.dec, req.year); let order = K.nextOrder(all);
  const blank = { year: req.year, outcome: 'pending', amendment: '', movedBy: '', secondedBy: '', votesFor: '', votesAgainst: '', forSession: true, workshopId: null, from: '', answer: '', sessionText: '', owner: '', due: '', response: '', progress: 'open', rev: 0 };
  if (Array.isArray(req.body.from)) { // ticked from the groups' reports
    const offered = new Map(K.groupRecommendations(req.year).map(r => [r.from, r]));
    const added = req.body.from.map(f => offered.get(String(f))).filter(r => r && !r.taken).map(r => db.insert(C.dec, { ...blank, order: order++, text: r.text, workshopId: r.workshopId, about: r.about, from: r.from }));
    log(req, `Took ${added.length} recommendations from the workshop groups to the Conference`); return res.status(201).json({ added: added.length });
  }
  const p = decisionPatch({ text: '', ...req.body }, res); if (!p) return;
  const w = req.body.workshopId ? K.one(C.ws, req.year, req.body.workshopId) : null;
  const d = db.insert(C.dec, { ...blank, ...p, order, workshopId: w ? w.id : null, about: clean(req.body.about, 200) });
  log(req, 'Recorded a motion of the Conference', d.text.slice(0, 80), d.id); res.status(201).json({ id: d.id });
});
router.put('/:year/decisions/:id', scribes, ready, notFinal, row(C.dec, 'decision'), (req, res) => {
  if (req.body.move === -1 || req.body.move === 1) {
    const all = ofYear(C.dec, req.year), i = all.findIndex(s => s.id === req.row.id), j = i + req.body.move;
    if (j >= 0 && j < all.length) { [all[i], all[j]] = [all[j], all[i]]; all.forEach((x, k) => db.update(C.dec, x.id, { order: k + 1 })); }
    return res.json({ ok: true });
  }
  if (stale(req, res, req.row)) return;
  const p = decisionPatch(req.body, res); if (!p) return;
  db.update(C.dec, req.row.id, { ...p, rev: Number(req.row.rev || 0) + 1 });
  if (p.outcome && p.outcome !== req.row.outcome) log(req, `Recorded a decision of the Conference: ${K.OUTCOMES[p.outcome].toLowerCase()}`, req.row.text.slice(0, 80), req.row.id);
  res.json({ ok: true });
});
router.delete('/:year/decisions/:id', scribes, ready, notFinal, row(C.dec, 'decision'), (req, res) => {
  if (req.row.matterId || req.row.answer) return no(res, 409, 'The Session has already dealt with this one, so it stays.');
  db.remove(C.dec, req.row.id); logActivity({ ...actor(req), action: 'Removed a motion of the Conference', entityType: 'conference', entityId: req.row.id, entityLabel: req.row.text.slice(0, 80), snapshot: req.row }); res.json({ ok: true });
});
// The Session's answer comes after the minutes are final, so they do not lock it.
router.put('/:year/decisions/:id/session', managers, ready, row(C.dec, 'decision'), (req, res) => {
  const b = req.body, p = {};
  if (!['carried', 'amended'].includes(req.row.outcome) || !req.row.forSession) return no(res, 400, 'This did not go to the Session as a recommendation.');
  if (tooLong(res, b.sessionText, b.response) || stale(req, res, req.row)) return;
  if (has(b, 'answer')) { if (b.answer && !K.ANSWERS[b.answer]) return no(res, 400, 'Choose what the Session decided.'); p.answer = b.answer || ''; }
  if (has(b, 'due')) { if (b.due && !K.isDay(b.due)) return no(res, 400, 'That is not a real day.'); p.due = b.due || ''; }
  ['sessionText', 'response'].forEach(k => { if (has(b, k)) p[k] = clean(b[k], LONG); });
  if (has(b, 'owner')) p.owner = clean(b.owner, 160);
  if (has(b, 'progress')) p.progress = b.progress === 'done' ? 'done' : 'open';
  const next = { ...req.row, ...p };
  if (next.answer === 'amended' && !next.sessionText) return no(res, 400, 'Write the recommendation as the Session amended it.');
  if (next.answer !== 'amended') p.sessionText = '';
  p.rev = Number(req.row.rev || 0) + 1;
  db.update(C.dec, req.row.id, p); log(req, 'Recorded the Session’s answer to a Conference recommendation', req.row.text.slice(0, 80), req.row.id); res.json({ ok: true });
});
// Onto the Session's own register of outstanding matters, once.
router.post('/:year/decisions/:id/to-matters', managers, ready, row(C.dec, 'decision'), (req, res) => {
  const d = req.row;
  if (!['carried', 'amended'].includes(d.outcome) || !d.forSession) return no(res, 400, 'Only what the Conference accepted goes to the Session.');
  if (d.matterId && db.findById('session_matters', d.matterId)) return no(res, 409, 'This is already on the Session’s list of outstanding matters.');
  const text = K.finalText(d), SM = require('../utils/sessionMinutes');
  const m = db.insert('session_matters', { heading: `Recommendations of the ${K.conferenceName(req.conf)}`, subject: text.length > 200 ? `${text.slice(0, 197)}...` : text, detail: text, owner: SM.resolveName(db.findAll('session_members'), d.owner || ''), due: d.due || '', raisedAt: req.conf.date, raisedIn: null, status: 'open', decision: '', closedAt: '', updates: [], raisedBy: actor(req).userName });
  db.update(C.dec, d.id, { matterId: m.id }); log(req, 'Put a Conference recommendation on the Session’s outstanding matters', m.subject.slice(0, 80), d.id); res.status(201).json({ id: m.id });
});

// ---- Matters arising out of the last conference ------------------------------------------
router.post('/:year/matters', scribes, ready, notFinal, (req, res) => {
  if (req.body.carry) return res.status(201).json({ added: K.carryMatters(req.year) });
  if (tooLong(res, req.body.text)) return;
  const lines = K.points(req.body.text); if (!lines.length) return no(res, 400, 'Type or paste at least one.');
  let order = K.nextOrder(ofYear(C.mat, req.year)); const have = new Set(ofYear(C.mat, req.year).map(m => m.issue.toLowerCase()));
  const fresh = lines.filter(l => !have.has(l.toLowerCase()) && have.add(l.toLowerCase()));
  fresh.forEach(issue => db.insert(C.mat, { year: req.year, order: order++, issue, response: '', discussion: '', agreed: '', decisionId: null }));
  res.status(201).json({ added: fresh.length });
});
router.put('/:year/matters/:id', scribes, ready, notFinal, row(C.mat, 'matter'), (req, res) => {
  if (tooLong(res, req.body.issue, req.body.response, req.body.discussion, req.body.agreed)) return;
  const p = {}; ['discussion', 'agreed'].forEach(k => { if (has(req.body, k)) p[k] = clean(req.body[k], LONG); });
  if (stale(req, res, req.row)) return;
  p.rev = Number(req.row.rev || 0) + 1;
  if (!whoAndWhen(req.body, p, res)) return; if (has(req.body, 'issue')) p.issue = clean(req.body.issue, LONG) || req.row.issue; if (has(req.body, 'response')) p.response = clean(req.body.response, LONG);
  db.update(C.mat, req.row.id, p); res.json({ ok: true });
});
router.delete('/:year/matters/:id', scribes, ready, notFinal, row(C.mat, 'matter'), (req, res) => { db.remove(C.mat, req.row.id); logActivity({ ...actor(req), action: 'Removed a matter arising from the Conference', entityType: 'conference', entityId: req.row.id, entityLabel: req.row.issue.slice(0, 80), snapshot: req.row }); res.json({ ok: true }); });

// ---- Documents ------------------------------------------------------------------------
const both = (name, blocks, allowed) => wrap(async (req, res) => {
  const word = req.params.format === 'docx';
  if (!['pdf', 'docx'].includes(req.params.format)) return no(res, 404, 'Not found.');
  const error = allowed(req); if (error) return no(res, 403, error);
  const title = name(req), b = blocks(req);
  return send(res, word ? await Print.docx(title, b) : await Print.pdf(title, b), `${Docs.safe(title)}.${word ? 'docx' : 'pdf'}`, word ? DOCX : undefined);
});
const sharedTo = (req, flag) => req.who.minutes || (!!req.conf[flag] && (!!req.who.delegate || req.who.overseer || req.who.bodies.length > 0));
router.get('/:year/programme.:format', ready, both(r => `Order of Proceedings ${r.year}`, r => Docs.programme(r.conf), () => null));
router.get('/:year/minutes.:format', ready, both(r => `Minutes of the ${K.conferenceName(r.conf)}`, r => Docs.minutes(r.conf), r => (sharedTo(r, 'minutesShared') ? null : 'The minutes have not been shared yet.')));
router.get('/:year/remission.:format', ready, both(r => `Remission to the District Session ${r.year}`, r => Docs.remission(r.conf), r => (sharedTo(r, 'minutesShared') ? null : 'This has not been shared yet.')));
router.get('/:year/recommendations.:format', ready, both(r => `Recommendations of the ${K.conferenceName(r.conf)}`, r => Docs.recommendations(r.conf), r => (sharedTo(r, 'minutesShared') ? null : 'The recommendations have not been shared yet.')));
router.get('/:year/workshops/:id/report.:format', ready, row(C.ws, 'group'), both(r => `${r.row.name} Workshop Group Report ${r.year}`, r => Docs.workshop(r.conf, r.row), r => (K.canReadWorkshop(r.who, r.conf, r.row) ? null : 'This group’s report is not open to you yet.')));
router.get('/:year/workshops/:id/pack.pdf', ready, row(C.ws, 'group'), wrap(async (req, res) => {
  if (!req.who.manager && req.who.workshopId !== req.row.id) return no(res, 403, 'These papers are for the members of the group.');
  return send(res, await Docs.pack(req.conf, req.row), `${Docs.safe(req.row.name)}_workshop_papers.pdf`);
}));
router.get('/:year/brochure.pdf', ready, wrap(async (req, res) => {
  const ok = req.who.manager || (req.conf.brochureShared && (req.who.delegate || req.who.helper || req.who.overseer || req.who.bodies.length));
  if (!ok) return no(res, 403, 'The brochure has not been shared yet.');
  const { buf } = await Docs.brochure(req.conf);
  return send(res, buf, `${Docs.safe(K.conferenceName(req.conf))}_Brochure_${req.year}.pdf`);
}));
module.exports = router;
