// The Session Clerk's annual report of the whole congregation (/clerk-report.html).
// The Session Clerk and administrators only.
const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const db = require('../utils/db');
const { requireAuth } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLog');
const { actor, isClerkOrAdmin } = require('../utils/scope');
const C = require('../utils/clerkReport');
const { buildClerkDocx, buildClerkPdf } = require('../utils/clerkDocument');
const GENERATED_DIR = path.join(__dirname, '..', 'generated');

router.use(requireAuth, (req, res, next) => (isClerkOrAdmin(req, db) ? next() : res.status(403).json({ error: 'This report is made by the Session Clerk or an administrator.' })));
const yearOf = (req, res) => {
  const y = Number(req.query.year || (req.body || {}).year);
  if (Number.isInteger(y) && y >= 2022 && y <= 2100) return y;
  res.status(400).json({ error: 'Choose the year of the report.' });
  return null;
};
// Anything the app could not read must be said on the page, not left hanging.
const tell = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error('[clerk-report]', e); if (!res.headersSent) res.status(500).json({ error: 'The report could not be made. Please try again.' }); } };

router.get('/', tell(async (req, res) => { const y = yearOf(req, res); if (y) res.json({ ...(await C.draft(y)), editions: C.EDITIONS, cats: C.CATS }); }));

router.put('/', tell(async (req, res) => {
  const y = yearOf(req, res); if (!y) return;
  const r = C.save(y, req.body || {});
  if (r.error) return res.status(r.status).json({ error: r.error });
  logActivity({ ...actor(req), action: `Saved the Session Clerk's ${y} annual report`, entityType: 'clerk_report', entityId: r.rec.id, entityLabel: String(y) });
  res.json({ ...(await C.draft(y)), clash: r.clash, editions: C.EDITIONS, cats: C.CATS });
}));

router.post('/sent', tell(async (req, res) => {
  const y = yearOf(req, res); if (!y) return;
  const by = actor(req), sent = !!(req.body || {}).sent, patch = { sentAt: sent ? new Date().toISOString() : null, sentBy: sent ? by.userName : '' };
  const row = C.rowFor(y);
  if (row) db.update(C.COLLECTION, row.id, patch); else db.insert(C.COLLECTION, { year: y, ...patch });
  logActivity({ ...by, action: `${sent ? 'Marked' : 'Unmarked'} the ${y} annual report as sent to the District`, entityType: 'clerk_report', entityLabel: String(y) });
  res.json({ sentAt: patch.sentAt, sentBy: patch.sentBy });
}));

['pdf', 'docx'].forEach(kind => router.get(`/${kind}`, tell(async (req, res) => {
  const y = yearOf(req, res); if (!y) return;
  const edition = C.EDITIONS[req.query.edition] ? req.query.edition : 'district';
  const d = C.forDocument(await C.draft(y), edition);
  const buf = await (kind === 'pdf' ? buildClerkPdf(d) : buildClerkDocx(d));
  const label = edition === 'district' ? 'District_Annual_Report' : 'Session_Clerk_Conference_Report';
  const priors = db.findAll('generated_reports', r => Number(r.year) === y && r.entityType === 'clerk' && r.edition === edition && r.filename.endsWith(`.${kind}`));
  const version = Math.max(0, ...priors.map(r => Number(r.version) || 0)) + 1, filename = `AOT_${label}_${y}_v${version}.${kind}`;
  fs.writeFileSync(path.join(GENERATED_DIR, filename), buf);
  const by = actor(req);
  const rec = db.insert('generated_reports', { year: y, quarter: 0, entityType: 'clerk', entityId: 0, edition, entityName: C.EDITIONS[edition], filename, version, generatedBy: by.userName, generatedAt: new Date().toISOString() });
  logActivity({ ...by, action: `Made the Session Clerk's ${y} annual report (${C.EDITIONS[edition]})`, entityType: 'report', entityId: rec.id, entityLabel: String(y) });
  res.setHeader('Content-Type', kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `${kind === 'pdf' ? 'inline' : 'attachment'}; filename="${filename}"`);
  res.send(buf);
})));

module.exports = router;
