// Assembles the Congregational Conference (annual) report for a committee
// or group — CLAN.docx / JY.docx structure: full-year KPI table, per-goal
// narratives (performance + way forward), auto "Meeting Reporting Deadlines"
// from submission timestamps, annual achievements/challenges, emerging focus.
const db = require('./db');
const { figuresFor } = require('./goalRollup');

function assembleConference({ year, entityType, entityId }) {
  year = Number(year); entityId = Number(entityId);
  const isCommittee = entityType === 'committee';
  const entity = db.findById(isCommittee ? 'committees' : 'groups', entityId);
  if (!entity) return null;
  const code = entity.code;

  const goals = db.findAll('goals', g => g.year === year && g.ownerCode === code);
  const members = db.findAll('members', m => m.entityType === entityType && Number(m.entityId) === entityId);
  const notes = db.findOne('conference_notes', n => n.year === year && n.entityType === entityType && Number(n.entityId) === entityId) || {};
  const q4narr = db.findOne('narratives', n => n.year === year && n.quarter === 4 && n.entityType === entityType && Number(n.entityId) === entityId) || {};

  const F = figuresFor(year);
  const kpiTable = [];
  goals.forEach(g => (g.kpis || []).forEach((k, i) => {
    kpiTable.push({
      code: i === 0 ? g.code : '', goal: i === 0 ? g.description : '',
      kpi: k.description, unit: k.unit || '', prevActual: k.prevActual, target: k.target,
      quarters: [1, 2, 3, 4].map(q => F.value(g, i, q)),
    });
  }));

  const HP = require('./harvestPlan');
  const harvest = HP.isHarvestCommittee(entityType, entity) ? HP.yearForReport(year) : null;
  if (harvest) HP.addKpiRow(kpiTable, goals, harvest.kpi);

  // Auto: reporting deadlines met? (submission by 5th of month after quarter)
  // The church began using the app around the third quarter of 2026, so the first
  // two came in afterwards. For those two a report that is here counts as
  // submitted, with nothing said about on time or late (the user, 1 Jan 2027).
  // "Here": sent in at some time, or something of it written or entered.
  const reportIsHere = q => {
    const mine = r => Number(r.year) === year && Number(r.quarter) === q;
    const filled = v => v !== null && v !== undefined && String(v).trim() !== '';
    const ids = new Set(goals.map(g => g.id));
    return !!db.findOne('submissions', s => mine(s) && s.entityType === entityType && Number(s.entityId) === entityId)
      || !!db.findOne('narratives', n => mine(n) && n.entityType === entityType && Number(n.entityId) === entityId && ['preamble', 'financial', 'achievements', 'challenges', 'recommendations'].some(k => filled(n[k])))
      || !!db.findOne('kpi_entries', e => mine(e) && ids.has(e.goalId) && (e.values || []).some(filled));
  };
  const deadlines = [1, 2, 3, 4].map(q => {
    const sub = db.findOne('submissions', s => s.year === year && s.quarter === q && s.entityType === entityType && Number(s.entityId) === entityId && s.status === 'submitted');
    const due = new Date(year, q * 3, 5);
    if (year === 2026 && q <= 2) return { quarter: q, submitted: reportIsHere(q), beforeApp: true, onTime: null, submittedAt: sub ? sub.submittedAt : null };
    return {
      quarter: q,
      submitted: !!sub,
      onTime: sub ? new Date(sub.submittedAt) <= new Date(due.getTime() + 86399000) : false,
      submittedAt: sub ? sub.submittedAt : null,
    };
  });
  const dl = deadlines.filter(d => d.submitted);
  const deadlineText = dl.length
    ? [1, 2, 3, 4].map(q => {
        const d = deadlines[q - 1];
        if (!d.submitted) return `Q${q}: not submitted`;
        if (d.beforeApp) return `Q${q}: submitted`;
        return `Q${q}: submitted ${d.onTime ? 'on time' : 'late'}`;
      }).join('; ') + '.'
    : 'No quarterly submissions were recorded in the system for the year.';

  // Per-goal sections with narratives + activities across the year
  const activities = db.findAll('activities', a => a.year === year && a.entityType === entityType && Number(a.entityId) === entityId);
  const updates = db.findAll('activity_updates', u => u.year === year);
  const goalSections = goals.map(g => ({
    code: g.code, description: g.description,
    kpis: (g.kpis || []).map(k => k.description).join('; '),
    performance: ((notes.goalNotes || {})[g.id] || {}).performance || '',
    wayForward: ((notes.goalNotes || {})[g.id] || {}).wayForward || '',
    activities: activities.filter(a => a.goalId === g.id).map(a => {
      const yearActuals = [1, 2, 3, 4].map(q => {
        const u = updates.find(x => x.activityId === a.id && x.quarter === q);
        return u && u.actual ? `Q${q}: ${u.actual}` : null;
      }).filter(Boolean).join(' · ');
      return { description: a.description, actuals: yearActuals || '—' };
    }),
  }));

  return {
    year, entityType, entityId, isCommittee,
    entity: { code, name: entity.name, signatories: entity.signatories || {} },
    harvest, members, kpiTable, goalSections, deadlineText,
    preamble: notes.preamble || q4narr.preamble || '',
    achievements: notes.achievements || '',
    challenges: notes.challenges || '',
    emergingFocus: notes.emergingFocus || '',
  };
}

module.exports = { assembleConference };
