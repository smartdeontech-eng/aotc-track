// AOTC Track — Report generation (Phase 4).
// One click -> quarterly report as Word (.docx), in the existing formats.
// Every generated file is archived under generated/ with an audit record.
const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const db = require('../utils/db');
const { requireAuth, requirePermission, canManageAllEntities } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLog');
const { assemble } = require('../utils/reportData');
const { buildReport } = require('../utils/reportDocx');
const { buildPdfReport, buildCongregationPdf, buildConferencePdf } = require('../utils/reportPdf');
const { buildCongregationDocx } = require('../utils/reportDocx');
const { assembleCongregation } = require('../utils/congregationData');
const { assembleConference } = require('../utils/conferenceData');
const { fillDistrictExcel } = require('../utils/districtExcel');
const { notifyUser } = require('../utils/approvalNotify');
const { activeUsers } = require('../utils/accountStatus');
const { congregationWords, saveCongregationWords, gatherWords, districtReadiness } = require('../utils/congregationWords');
const { periodFrom, yearError, isIn, conferenceRow, conferenceStatus } = require('../utils/reportPeriod');

// The annual reports need only a year.
function yearFrom(src) {
  const { year } = periodFrom({ year: src.year });
  return { year, error: yearError(year) };
}

function isClerkOrAdmin(req, dbRef) {
  if (['admin','localadmin'].includes(req.user.role)) return true;
  const u = dbRef.findById('users', req.user.id) || {};
  return (u.permissions || []).includes('approvals.manage');
}

const GENERATED_DIR = path.join(__dirname, '..', 'generated');
if (!fs.existsSync(GENERATED_DIR)) fs.mkdirSync(GENERATED_DIR, { recursive: true });

const { actor, userEntity, isAdmin, canViewAll } = require('../utils/scope');
function resolveEntity(req) {
  if (canViewAll(req)) {
    const type = req.query.entityType, id = req.query.entityId;
    if (type && id !== undefined) return { type, id: Number(id) };
  }
  const ent = userEntity(req);
  return ent && ent.type !== 'congregation' ? { type: ent.type, id: Number(ent.id) } : null;
}

// JSON data for print view / preview
router.get('/data', requireAuth, (req, res) => {
  const ent = resolveEntity(req);
  if (!ent) return res.status(403).json({ error: 'Your account is not attached to a committee or group.' });
  const { year, quarter, error } = periodFrom(req.query);
  if (error) return res.status(400).json({ error });
  const data = assemble({ year, quarter, entityType: ent.type, entityId: ent.id });
  if (!data) return res.status(404).json({ error: 'Entity not found.' });
  res.json(data);
});

// Generate + download the Word report (archived with version number)
router.get('/docx', requireAuth, requirePermission('reports.generate'), async (req, res) => {
  const ent = resolveEntity(req);
  if (!ent) return res.status(403).json({ error: 'Your account is not attached to a committee or group.' });
  const { year, quarter, error } = periodFrom(req.query);
  if (error) return res.status(400).json({ error });
  const data = assemble({ year, quarter, entityType: ent.type, entityId: ent.id });
  if (!data) return res.status(404).json({ error: 'Entity not found.' });

  const buf = await buildReport(data, 'quarterly');
  const priors = db.findAll('generated_reports', r => r.year === year && r.quarter === quarter && r.entityType === ent.type && Number(r.entityId) === Number(ent.id));
  const version = priors.length + 1;
  const safeName = data.entity.name.replace(/[^A-Za-z0-9]+/g, '_');
  const filename = `${safeName}_Q${quarter}_${year}_Report_v${version}.docx`;
  fs.writeFileSync(path.join(GENERATED_DIR, filename), buf);
  const rec = db.insert('generated_reports', {
    year, quarter, entityType: ent.type, entityId: Number(ent.id),
    entityName: data.entity.name, filename, version,
    generatedBy: actor(req).userName, generatedAt: new Date().toISOString(),
    submittedAtGeneration: isIn(data.submission),
  });
  logActivity({ ...actor(req), action: `Generated Q${quarter} ${year} report (v${version})`, entityType: 'report', entityId: rec.id, entityLabel: data.entity.name });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buf);
});


// Generate the PDF report — served INLINE so it opens in the browser's
// PDF viewer (framed page view), same as the mainframe's invoice PDFs.
router.get('/pdf', requireAuth, requirePermission('reports.generate'), async (req, res) => {
  const ent = resolveEntity(req);
  if (!ent) return res.status(403).json({ error: 'Your account is not attached to a committee or group.' });
  const { year, quarter, error } = periodFrom(req.query);
  if (error) return res.status(400).json({ error });
  const data = assemble({ year, quarter, entityType: ent.type, entityId: ent.id });
  if (!data) return res.status(404).json({ error: 'Entity not found.' });

  const buf = await buildPdfReport(data);
  const priors = db.findAll('generated_reports', r => r.year === year && r.quarter === quarter && r.entityType === ent.type && Number(r.entityId) === Number(ent.id));
  const version = priors.length + 1;
  const safeName = data.entity.name.replace(/[^A-Za-z0-9]+/g, '_');
  const filename = `${safeName}_Q${quarter}_${year}_Report_v${version}.pdf`;
  fs.writeFileSync(path.join(GENERATED_DIR, filename), buf);
  const rec = db.insert('generated_reports', {
    year, quarter, entityType: ent.type, entityId: Number(ent.id),
    entityName: data.entity.name, filename, version, format: 'pdf',
    generatedBy: actor(req).userName, generatedAt: new Date().toISOString(),
    submittedAtGeneration: isIn(data.submission),
  });
  logActivity({ ...actor(req), action: `Generated Q${quarter} ${year} PDF report (v${version})`, entityType: 'report', entityId: rec.id, entityLabel: data.entity.name });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.send(buf);
});


// ---- Congregational consolidated report + District Excel (Session Clerk/admin) ----
function archiveCongregation(req, res, buf, ext, label, year, quarter) {
  const priors = db.findAll('generated_reports', r => r.year === year && r.quarter === quarter && r.entityType === 'congregation');
  const version = priors.filter(r => r.filename.endsWith(ext)).length + 1;
  const filename = `AOT_Congregation_Q${quarter}_${year}_${label}_v${version}${ext}`;
  fs.writeFileSync(path.join(GENERATED_DIR, filename), buf);
  const rec = db.insert('generated_reports', {
    year, quarter, entityType: 'congregation', entityId: 0,
    entityName: 'AOT Congregation', filename, version,
    generatedBy: actor(req).userName, generatedAt: new Date().toISOString(),
  });
  logActivity({ ...actor(req), action: `Generated congregational Q${quarter} ${year} ${label}`, entityType: 'report', entityId: rec.id, entityLabel: 'AOT Congregation' });
  return filename;
}

router.get('/congregation/pdf', requireAuth, async (req, res) => {
  if (!isClerkOrAdmin(req, db)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can generate the congregational report.' });
  const { year, quarter, error } = periodFrom(req.query);
  if (error) return res.status(400).json({ error });
  const data = assembleCongregation({ year, quarter });
  const buf = await buildCongregationPdf(data);
  const filename = archiveCongregation(req, res, buf, '.pdf', 'Report', year, quarter);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.send(buf);
});

router.get('/congregation/docx', requireAuth, async (req, res) => {
  if (!isClerkOrAdmin(req, db)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can generate the congregational report.' });
  const { year, quarter, error } = periodFrom(req.query);
  if (error) return res.status(400).json({ error });
  const data = assembleCongregation({ year, quarter });
  const buf = await buildCongregationDocx(data);
  const filename = archiveCongregation(req, res, buf, '.docx', 'Report', year, quarter);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buf);
});

router.get('/district-excel', requireAuth, async (req, res) => {
  if (!isClerkOrAdmin(req, db)) return res.status(403).json({ error: 'Only the Session Clerk or an admin can generate the District Excel.' });
  const { year, quarter, error } = periodFrom(req.query);
  if (error) return res.status(400).json({ error });
  try {
    const buf = Buffer.from(await fillDistrictExcel({ year, quarter }));
    const filename = archiveCongregation(req, res, buf, '.xlsx', 'District_Excel', year, quarter);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  } catch (e) {
    if (e.status === 400) return res.status(400).json({ error: e.message });
    console.error('[district-excel]', e);
    res.status(500).json({ error: 'Could not fill the District template: ' + e.message });
  }
});

// ---- Conference notes (annual narratives, entered by the entity) ----
router.get('/conference-notes', requireAuth, (req, res) => {
  const ent = resolveEntity(req);
  if (!ent) return res.status(403).json({ error: 'Your account is not attached to a committee or group.' });
  const { year, error } = yearFrom(req.query);
  if (error) return res.status(400).json({ error });
  const notes = db.findOne('conference_notes', n => n.year === year && n.entityType === ent.type && Number(n.entityId) === Number(ent.id)) || {};
  // Before 0.4.57 notes saved by a Session account lost the committee they were
  // for and share one record. Shown to the clerk, who may know whose they are.
  const lost = isClerkOrAdmin(req, db) && db.findOne('conference_notes', n => n.year === year && n.entityType === 'session');
  const submission = conferenceRow(year, ent.type, ent.id) || null;
  res.json({ ...notes, submission, ...(lost ? { unplaced: lost } : {}) });
});
// Whose notes are being SAVED: the committee or group chosen on the page (sent
// in the body), else the person's own. Seeing every report is not a right to
// write them: another body's notes need the right to work on any entity (as
// Quarterly Entry). A choice that is refused must say so - quietly falling back
// to the person's own would overwrite their own notes with someone else's.
function notesTarget(req) {
  const own = userEntity(req);
  const mine = own && ['committee', 'group'].includes(own.type) ? { type: own.type, id: Number(own.id) } : null;
  const src = req.body.entityType !== undefined ? req.body : req.query;
  if (src.entityType === undefined || src.entityId === undefined) {
    return mine || { status: 403, error: 'Your account is not attached to a committee or group.' };
  }
  const type = String(src.entityType), id = Number(src.entityId);
  if (mine && mine.type === type && mine.id === id) return mine;
  if (!isClerkOrAdmin(req, db) && !canManageAllEntities(req)) return { status: 403, error: 'You can only save notes for your own committee or group.' };
  if (!['committee', 'group'].includes(type) || !db.findById(type === 'committee' ? 'committees' : 'groups', id)) return { status: 404, error: 'Committee or group not found.' };
  return { type, id };
}
router.put('/conference-notes', requireAuth, requirePermission('entry.manage'), (req, res) => {
  const ent = notesTarget(req);
  if (ent.error) return res.status(ent.status).json({ error: ent.error });
  const { year, error } = yearFrom(req.body);
  if (error) return res.status(400).json({ error });
  if (conferenceStatus(conferenceRow(year, ent.type, ent.id)) === 'submitted') {
    return res.status(423).json({ error: 'This annual report has been submitted and is locked. Ask for it to be reopened.', canRequestUnlock: true, kind: 'conference', target: { year, entityType: ent.type, entityId: ent.id } });
  }
  const patch = {};
  ['preamble', 'achievements', 'challenges', 'emergingFocus'].forEach(k => {
    if (req.body[k] !== undefined) patch[k] = String(req.body[k]).trim();
  });
  if (req.body.goalNotes !== undefined) patch.goalNotes = req.body.goalNotes;
  const existing = db.findOne('conference_notes', n => n.year === year && n.entityType === ent.type && Number(n.entityId) === Number(ent.id));
  const rec = existing ? db.update('conference_notes', existing.id, patch)
    : db.insert('conference_notes', { year, entityType: ent.type, entityId: Number(ent.id), ...patch });
  logActivity({ ...actor(req), action: 'Saved conference notes', entityType: 'conference_notes', entityId: rec.id, entityLabel: `${year}` });
  res.json(rec);
});

// ---- Handing the annual report in, and reopening it ----
const bodyCode = ent => (db.findById(ent.type === 'committee' ? 'committees' : 'groups', ent.id) || {}).code || null;
router.post('/conference/submit', requireAuth, requirePermission('entry.manage'), (req, res) => {
  const ent = notesTarget(req);
  if (ent.error) return res.status(ent.status).json({ error: ent.error });
  const { year, error } = yearFrom(req.body);
  if (error) return res.status(400).json({ error });
  if (new Date() < new Date(year, 9, 1)) return res.status(400).json({ error: `The ${year} annual report goes in with the fourth quarter's, from 1 October ${year}.` });
  const notes = db.findOne('conference_notes', n => n.year === year && n.entityType === ent.type && Number(n.entityId) === ent.id) || {};
  const written = [notes.achievements, notes.challenges, notes.emergingFocus,
    ...Object.values(notes.goalNotes || {}).flatMap(g => [g && g.performance, g && g.wayForward])];
  if (!written.some(t => String(t || '').trim())) return res.status(400).json({ error: 'Nothing has been written for the annual report yet. Fill in the year\'s achievements and challenges first.' });
  const now = new Date().toISOString(), by = actor(req).userName;
  const row = conferenceRow(year, ent.type, ent.id);
  if (conferenceStatus(row) === 'submitted') return res.status(400).json({ error: 'Already submitted.' });
  const rec = row ? db.update('conference_submissions', row.id, { status: 'submitted', resubmittedBy: by, resubmittedAt: now })
    : db.insert('conference_submissions', { year, entityType: ent.type, entityId: ent.id, ownerCode: bodyCode(ent), status: 'submitted', submittedBy: by, submittedAt: now });
  logActivity({ ...actor(req), action: `${row ? 'Resubmitted' : 'Submitted'} the ${year} annual report`, entityType: 'conference_submission', entityId: rec.id, entityLabel: rec.ownerCode });
  res.json(rec);
});
router.post('/conference/reopen', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req, db)) return res.status(403).json({ error: 'Only the Session Clerk or an administrator can reopen an annual report.' });
  const { year, entityType, entityId } = req.body;
  const row = conferenceRow(year, entityType, entityId);
  if (conferenceStatus(row) !== 'submitted') return res.status(404).json({ error: 'That annual report is not submitted, so there is nothing to reopen.' });
  const reason = String(req.body.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Say why it is being reopened.' });
  const by = actor(req).userName;
  const rec = db.update('conference_submissions', row.id, { status: 'reopened', reopenedBy: by, reopenedAt: new Date().toISOString() });
  logActivity({ ...actor(req), action: `REOPENED the ${row.year} annual report — ${reason}`, entityType: 'conference_submission', entityId: row.id, entityLabel: row.ownerCode });
  activeUsers(u => u.entity && u.entity.type === row.entityType && Number(u.entity.id) === Number(row.entityId))
    .forEach(u => notifyUser(u, 'Your annual report has been reopened', `${by} reopened the ${row.year} annual report for ${row.ownerCode}: ${reason}. Submit it again when it is corrected.`, { url: '/annual-reports.html' }));
  res.json(rec);
});

// ---- The congregational and District report: its words, and what feeds it ----
const CONG_ONLY = 'Only the Session Clerk or an administrator can work on the congregational report.';
router.get('/congregation/words', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req, db)) return res.status(403).json({ error: CONG_ONLY });
  const { year, quarter, error } = periodFrom(req.query);
  if (error) return res.status(400).json({ error });
  res.json({ year, quarter, words: congregationWords(year, quarter), gathered: gatherWords(year, quarter), feeds: districtReadiness(year, quarter) });
});
router.put('/congregation/words', requireAuth, (req, res) => {
  if (!isClerkOrAdmin(req, db)) return res.status(403).json({ error: CONG_ONLY });
  const { year, quarter, error } = periodFrom(req.body);
  if (error) return res.status(400).json({ error });
  const r = saveCongregationWords(year, quarter, req.body.words || {}, req.body.was || {});
  if (r.error) return res.status(r.status).json({ error: r.error, words: r.words });
  logActivity({ ...actor(req), action: `Saved the written parts of the congregational Q${quarter} ${year} report`, entityType: 'narrative', entityId: r.rec.id, entityLabel: 'OG' });
  res.json({ words: congregationWords(year, quarter) });
});

// ---- Congregational Conference report (annual, committee/group) ----
router.get('/conference/pdf', requireAuth, requirePermission('reports.generate'), async (req, res) => {
  const ent = resolveEntity(req);
  if (!ent) return res.status(403).json({ error: 'Your account is not attached to a committee or group.' });
  const { year, error } = yearFrom(req.query);
  if (error) return res.status(400).json({ error });
  const data = assembleConference({ year, entityType: ent.type, entityId: ent.id });
  if (!data) return res.status(404).json({ error: 'Entity not found.' });
  const buf = await buildConferencePdf(data);
  const safeName = data.entity.name.replace(/[^A-Za-z0-9]+/g, '_');
  const priors = db.findAll('generated_reports', r => r.year === year && r.quarter === 0 && r.entityType === ent.type && Number(r.entityId) === Number(ent.id));
  const version = priors.length + 1;
  const filename = `${safeName}_Conference_Report_${year}_v${version}.pdf`;
  fs.writeFileSync(path.join(GENERATED_DIR, filename), buf);
  const rec = db.insert('generated_reports', {
    year, quarter: 0, entityType: ent.type, entityId: Number(ent.id),
    entityName: data.entity.name, filename, version,
    generatedBy: actor(req).userName, generatedAt: new Date().toISOString(),
    submittedAtGeneration: conferenceStatus(conferenceRow(year, ent.type, ent.id)) === 'submitted',
  });
  logActivity({ ...actor(req), action: `Generated ${year} Conference report (v${version})`, entityType: 'report', entityId: rec.id, entityLabel: data.entity.name });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.send(buf);
});

// Report history (own entity, or all for admins/clerk/viewers)
router.get('/history', requireAuth, (req, res) => {
  let list = db.findAll('generated_reports');
  // The Session Clerk's own annual report is a draft until it is sent (0.5.8).
  if (!isClerkOrAdmin(req, db)) list = list.filter(r => r.entityType !== 'clerk');
  if (!canViewAll(req)) {
    const ent = userEntity(req);
    if (!ent) return res.json([]);
    list = list.filter(r => r.entityType === ent.type && Number(r.entityId) === Number(ent.id));
  }
  res.json(list.sort((a, b) => (b.generatedAt || '').localeCompare(a.generatedAt || '')));
});

// Re-download an archived copy
router.get('/download/:id', requireAuth, (req, res) => {
  const rec = db.findById('generated_reports', Number(req.params.id));
  if (!rec || (rec.entityType === 'clerk' && !isClerkOrAdmin(req, db))) return res.status(404).json({ error: 'Report not found.' });
  if (!canViewAll(req)) {
    const ent = userEntity(req);
    if (!ent || ent.type !== rec.entityType || Number(ent.id) !== Number(rec.entityId)) {
      return res.status(403).json({ error: 'You can only download your own reports.' });
    }
  }
  const fp = path.join(GENERATED_DIR, path.basename(rec.filename));
  if (!fs.existsSync(fp)) return res.status(410).json({ error: 'The archived file is no longer on the server.' });
  const isPdf = rec.filename.endsWith('.pdf');
  const isXlsx = rec.filename.endsWith('.xlsx');
  res.setHeader('Content-Type', isPdf ? 'application/pdf' : isXlsx ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `${isPdf ? 'inline' : 'attachment'}; filename="${rec.filename}"`);
  res.send(fs.readFileSync(fp));
});

module.exports = router;
