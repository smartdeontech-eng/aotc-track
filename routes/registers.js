// The church registers (/registers.html). Kept by the Session Clerk,
// administrators and whoever is given registers.manage; the Ministers may read.
const express = require('express');
const router = express.Router();
const db = require('../utils/db');
const { requireAuth } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLog');
const { actor, isClerkOrAdmin, personGroup } = require('../utils/scope');
const { isDisabled } = require('../utils/accountStatus');
const R = require('../utils/churchRegister');

const rights = req => (db.findById('users', req.user.id) || {}).permissions || [];
const canKeep = req => isClerkOrAdmin(req) || rights(req).includes('registers.manage');
// A minister working in one of their committees is still a minister.
const canRead = req => canKeep(req) || req.user.role === 'minister' || personGroup(req.user).some(u => u.role === 'minister' && !isDisabled(u));
// Two people with the same entry open: the second is told, not obeyed.
const stamp = r => String(r.updatedAt || '');
const MOVED = 'Somebody else has changed this entry since you opened it. Close it and open it again to see theirs.';
const yearOf = v => { const y = Number(v); return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : new Date().getFullYear(); };
const keepers = (req, res, next) => (canKeep(req) ? next() : res.status(403).json({ error: 'The registers are kept by the Session Clerk and those given the right to.' }));
const answer = (res, fn) => { try { fn(); } catch (e) { if (!e.status) throw e; res.status(e.status).json({ error: e.message }); } };

router.get('/', requireAuth, (req, res) => {
  if (!canRead(req)) return res.status(403).json({ error: 'You do not have access to the church registers.' });
  const year = yearOf(req.query.year);
  const years = new Set([new Date().getFullYear(), new Date().getFullYear() - 1, year, ...db.findAll(R.COLLECTION).map(r => Number(r.year))]);
  res.json({ year, years: [...years].sort((a, b) => b - a), canKeep: canKeep(req), entries: R.entries(year), counts: R.countsFor(year) });
});

// One entry, or several people of one ceremony: { kind, date, …, people: [{ name, sex }] }.
router.post('/', requireAuth, keepers, (req, res) => answer(res, () => {
  const { people, sure, ...shared } = req.body || {};
  const list = Array.isArray(people) && people.length ? people.slice(0, 200) : [{}];
  const recs = list.map(p => R.clean({ ...shared, ...p }));
  if (!sure) {
    const inForm = recs.find((r, i) => !r.countOnly && recs.some((x, j) => j < i && x.name.toLowerCase() === r.name.toLowerCase()));
    if (inForm) return res.status(409).json({ error: `You have entered ${inForm.name} twice.`, twice: true });
    const had = recs.map(r => [r, R.alreadyThere(r)]).find(x => x[1]);
    if (had) return res.status(409).json({ error: `${had[0].name} is already in this register for ${had[1].year}.`, twice: true });
  }
  const by = actor(req);
  const saved = recs.map(r => db.insert(R.COLLECTION, { ...r, addedBy: by.userName }));
  logActivity({ ...by, action: `Added ${saved.length} to the register: ${R.KINDS[saved[0].kind].label}`, entityType: 'church_register', entityId: saved[0].id, entityLabel: saved[0].name || String(saved[0].year) });
  res.json({ added: saved.length, entries: saved });
}));

router.put('/:id', requireAuth, keepers, (req, res) => answer(res, () => {
  const was = db.findById(R.COLLECTION, Number(req.params.id));
  if (!was) return res.status(404).json({ error: 'That entry is no longer there.' });
  const { sure, seen, ...body } = req.body || {};
  if (seen !== undefined && seen !== stamp(was)) return res.status(409).json({ error: MOVED });
  const rec = R.clean(body, was);
  const twice = !sure && R.alreadyThere(rec, was.id);
  if (twice) return res.status(409).json({ error: `${rec.name} is already in this register for ${twice.year}.`, twice: true });
  const by = actor(req);
  const saved = db.update(R.COLLECTION, was.id, { ...rec, changedBy: by.userName });
  logActivity({ ...by, action: `Changed a register entry: ${R.KINDS[was.kind].label}`, entityType: 'church_register', entityId: was.id, entityLabel: rec.name || String(rec.year), snapshot: was });
  res.json(saved);
}));

router.delete('/:id', requireAuth, keepers, (req, res) => {
  const was = db.findById(R.COLLECTION, Number(req.params.id));
  if (!was) return res.status(404).json({ error: 'That entry is no longer there.' });
  if (req.query.seen !== undefined && req.query.seen !== stamp(was)) return res.status(409).json({ error: MOVED });
  db.remove(R.COLLECTION, was.id);
  logActivity({ ...actor(req), action: `Removed a register entry: ${R.KINDS[was.kind].label}`, entityType: 'church_register', entityId: was.id, entityLabel: was.name || String(was.year), snapshot: was });
  res.json({ ok: true });
});

module.exports = router;
