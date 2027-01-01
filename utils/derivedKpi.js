// Attendance-derived KPI values, computed on the SERVER.
//
// THE BUG THIS FIXES. Three KPIs are worked out from the Attendance page
// rather than typed: CLN-01 (Sunday service average), CLN-02 (generational
// group meeting average) and SO-1.2 (Bible studies in Sunday worship). The
// entry page computed them live and showed them, but only WROTE them into
// kpi_entries while the quarter was still editable. So a quarter that was
// submitted and locked - or one nobody happened to open at the right moment -
// kept whatever was stored before, usually nothing. The clerk saw 46 on
// screen and the report printed 0, which is exactly what Women's Fellowship
// hit for Q3 2026.
//
// Deriving in the browser and persisting as a side-effect was the mistake. A
// reported figure must not depend on someone having had a page open. The
// derivation lives here now, and the report and the roll-up both read it, so
// the number is the same wherever it is asked for, locked or not.
//
// The stats block below is lifted verbatim from routes/entry.js, which now
// calls this instead of computing its own - one definition, so the figure on
// screen and the figure in the report cannot drift apart.
const db = require('./db');
const { sortGroups } = require('./groupOrder');
const { averageFilter } = require('./serviceDays');
const { sundaySection, sundayRows } = require('./fellowships');

// A KPI literally called "Average Attendance" - CLN-01 and CLN-02 both have
// one, so the goal CODE is what tells them apart. "Bible Study LEADERS" must
// not match the Bible-studies KPI, hence the tight pattern.
const isBibleWorship = k => /studies?\s+in\s+sunday\s+worship/i.test((k && k.description) || '');
const isAvgAttendance = k => /^\s*average\s+attendance\s*$/i.test((k && k.description) || '');

function entityCodeFor(entityType, entityId) {
  if (entityType === 'congregation') return 'OG';
  const rec = db.findById(entityType === 'committee' ? 'committees' : 'groups', Number(entityId));
  return rec ? rec.code : null;
}

function statsFor(entityType, entityId, year, quarter) {
  year = Number(year); quarter = Number(quarter);
  const bsAll = db.findAll('service_attendance', s => s.year === year && s.bibleStudy);

  const n2 = v => (v === '' || v === null || v === undefined ? 0 : Number(v) || 0);
  const serviceTotal = rec => {
    const c = rec.counts || {};
    const g2 = (k, f) => n2((c[k] || {})[f]);
    return g2('cs', 'male') + g2('cs', 'female') + g2('cs', 'online')
      + g2('cs', 'teachersMale') + g2('cs', 'teachersFemale')
      + g2('jy', 'male') + g2('jy', 'female') + g2('jy', 'online')
      + g2('jy', 'leadersMale') + g2('jy', 'leadersFemale')
      + g2('adult', 'male') + g2('adult', 'female') + g2('adult', 'online');
  };
  // Collapse every service record of a day into one Sunday.
  // (Christmas Day and the like stay out, unless marked to count.)
  const inAverage = averageFilter();
  const sundaysIn = list => {
    const byDate = {};
    list.filter(r => inAverage(r.date)).forEach(r => { byDate[r.date] = (byDate[r.date] || 0) + serviceTotal(r); });
    return Object.entries(byDate).map(([date, total]) => ({ date, total }));
  };
  const summarise = rows => {
    const total = rows.reduce((a, r) => a + r.total, 0);
    return { count: rows.length, total, average: rows.length ? Math.round(total / rows.length) : null };
  };

  const svcYear = db.findAll('service_attendance', s => s.year === year);
  const serviceAttendance = {
    year: summarise(sundaysIn(svcYear)),
    quarter: summarise(sundaysIn(svcYear.filter(s => Number(s.quarter) === quarter))),
  };

  const groupTotal = r => n2(r.membersMale ?? r.members) + n2(r.membersFemale)
    + n2(r.onlineMale ?? r.online) + n2(r.onlineFemale);
  let gaRows = db.findAll('group_attendance', r => Number(r.year) === year);
  if (entityType === 'group') gaRows = gaRows.filter(r => Number(r.entityId) === Number(entityId));
  const gaMap = rows => rows.map(r => ({ date: r.date, total: groupTotal(r) }));
  const groupAttendance = {
    scope: entityType === 'group' ? 'own' : 'all groups',
    year: summarise(gaMap(gaRows)),
    quarter: summarise(gaMap(gaRows.filter(r => Number(r.quarter) === quarter))),
  };
  const entCode = entityCodeFor(entityType, entityId);
  // Junior Youth: its attendance is its part of the Sunday attendance.
  if (entityType === 'group' && sundaySection(entCode)) {
    const rows = sundayRows(entCode, year);
    Object.assign(groupAttendance, {
      source: 'sunday',
      year: summarise(rows),
      quarter: summarise(rows.filter(r => r.quarter === quarter)),
    });
  }

  // The congregation-level CLN-02 figure is NOT the one above.
  //
  // summarise() over every group's meetings gives the average SIZE of a group
  // meeting - around 25. CLN-02's target is 100.1, because the figure the
  // District wants is each group's own average ADDED TOGETHER: what the
  // generational groups draw between them in a round of meetings.
  //
  // That is also, exactly, what utils/goalRollup.js totals for CLN's copy of
  // CLN-02 (own + every participant). Computing it the same way here is what
  // keeps the number in the entry field equal to the number in the report.
  // Hence the scope: only the groups that actually hold a CLN-02 copy count,
  // so a group that records meetings but does not share the goal (and so
  // contributes nothing to the roll-up) cannot inflate the field either.
  //
  // Built ONLY for the entity that actually holds a CLN-02 copy - in practice
  // Church Life and Nurture. It was gated on "not a group", which is every
  // committee in the congregation: Development and Social Services opened its
  // quarterly return and found a table of the generational groups' headcounts
  // sitting under its own KPIs. Attendance is nothing to do with DSS, and a
  // figure on a page that does not need it is not neutral - it invites
  // someone to act on it.
  //
  // A group secretary is excluded for the other reason: one group has no
  // business reading another's numbers. Same line as /attendance/days.
  // The route had the entity's goals to hand; here we ask for them.
  const ownsGroupAttendanceKpi = !!db.findOne('goals',
    g => Number(g.year) === year && g.code === 'CLN-02' && g.ownerCode === entCode);
  if (entityType !== 'group' && ownsGroupAttendanceKpi) {
    const shared = db.findAll('goals', g => Number(g.year) === year && g.code === 'CLN-02');
    const shareCodes = new Set(shared.filter(g => g.ownerType === 'group').map(g => g.ownerCode));
    const perGroup = sortGroups(db.findAll('groups'))
      .filter(grp => !shareCodes.size || shareCodes.has(grp.code))
      // Junior Youth's Sundays are already in CLN-01 (see utils/goalRollup.js).
      .filter(grp => !sundaySection(grp.code))
      .map(grp => {
        const mine = gaRows.filter(r => Number(r.entityId) === Number(grp.id));
        return {
          entityId: grp.id, code: grp.code || null, name: grp.name,
          year: summarise(gaMap(mine)),
          quarter: summarise(gaMap(mine.filter(r => Number(r.quarter) === quarter))),
        };
      })
      .filter(g => g.year.count); // a group with nothing recorded all year is noise
    // Sum of the per-group AVERAGES - never total/meetings, which would give
    // the per-meeting figure back again.
    const combine = key => {
      const rows = perGroup.filter(g => g[key].count);
      return {
        groups: rows.length,
        meetings: rows.reduce((a, g) => a + g[key].count, 0),
        total: rows.reduce((a, g) => a + g[key].total, 0),
        average: rows.length ? rows.reduce((a, g) => a + (g[key].average || 0), 0) : null,
      };
    };
    groupAttendance.perGroup = perGroup;
    groupAttendance.combined = { year: combine('year'), quarter: combine('quarter') };
  }

  return {
    bibleStudies: { year: bsAll.length, quarter: bsAll.filter(s => s.quarter === quarter).length },
    serviceAttendance,
    groupAttendance,
  };
}

// A statsFor() call is several disk reads, and a report asks for a value per
// KPI per quarter. Callers pass a cache object (any plain {}) and share it for
// the life of one request.
function statsCached(cache, entityType, entityId, year, quarter) {
  const key = `${entityType}:${entityId}:${year}:${quarter}`;
  if (cache && cache[key]) return cache[key];
  const st = statsFor(entityType, entityId, year, quarter);
  if (cache) cache[key] = st;
  return st;
}

// The derived value for one KPI, or null when this KPI is not derived at all.
//
// CLN-02 for a NON-group owner returns null on purpose. Church Life and
// Nurture holds the parent copy, and its figure is the roll-up of the groups'
// copies (utils/goalRollup.js). Deriving it here as well would count every
// group twice - the same trap the entry page avoids with readOnlyOnly.
function derivedKpiValue(goal, kpiIndex, opts = {}) {
  const a = automaticKpi(goal, kpiIndex, opts);
  return a ? a.value : null;
}

// Is this KPI filled in by the app rather than typed? null when it is typed,
// otherwise { value, displayOnly }. displayOnly is CLN-02's parent copy: the
// page shows the groups' figures added together, but nothing may be stored (or
// read back) against the parent, or every group is counted twice.
function automaticKpi(goal, kpiIndex, { year, quarter, entityType, entityId, cache } = {}) {
  if (!goal) return null;
  const k = (goal.kpis || [])[kpiIndex];
  if (!k) return null;
  // A KPI that special meetings are linked to (Dec 2026 — e.g. "number of
  // leadership trainings") is counted from those meetings once held.
  const linked = require('./specialMeetings').linkedKpiValue(goal.id, kpiIndex, year, quarter);
  if (linked) return { value: linked.quarter, displayOnly: false };
  const isDerivedKind = isBibleWorship(k)
    || ((goal.code === 'CLN-01' || goal.code === 'CLN-02') && isAvgAttendance(k));
  if (!isDerivedKind) return null;

  const isParent = goal.code === 'CLN-02' && !isBibleWorship(k) && entityType !== 'group';
  if (isParent && db.findOne('goals', g => Number(g.year) === Number(goal.year) && g.code === goal.code && g.ownerType === 'group')) {
    return { value: null, displayOnly: true };
  }
  const st = statsCached(cache, entityType, entityId, year, quarter);
  const own = value => ({ value, displayOnly: false });
  if (isBibleWorship(k)) return own(st.bibleStudies ? st.bibleStudies.quarter : null);
  if (goal.code === 'CLN-01') return own(st.serviceAttendance ? st.serviceAttendance.quarter.average : null);
  // No group holds a copy, so there is no roll-up to add to: the combined
  // figure the page shows is this body's own.
  if (isParent) return own(st.groupAttendance && st.groupAttendance.combined ? st.groupAttendance.combined.quarter.average : null);
  return own(st.groupAttendance ? st.groupAttendance.quarter.average : null);
}

// What this copy of the goal reports for one quarter, before any roll-up:
// worked out if it is an automatic KPI, otherwise what was typed.
function ownFigure(goal, kpiIndex, { year, quarter, entries, cache } = {}) {
  const own = ownerOf(goal);
  const a = own ? automaticKpi(goal, kpiIndex, { year, quarter, ...own, cache }) : null;
  if (a && a.displayOnly) return null;
  if (a && a.value !== null && a.value !== undefined) return a.value;
  const e = (entries || []).find(x => x.goalId === goal.id && Number(x.quarter) === Number(quarter));
  const v = e && e.values ? e.values[kpiIndex] : null;
  return v === undefined ? null : v;
}

// Which entity a goal belongs to, for callers that only hold the goal.
function ownerOf(goal) {
  if (!goal) return null;
  if (goal.ownerType === 'congregation') return { entityType: 'congregation', entityId: 0 };
  const coll = goal.ownerType === 'committee' ? 'committees' : 'groups';
  const rec = db.findOne(coll, x => x.code === goal.ownerCode);
  return rec ? { entityType: goal.ownerType, entityId: rec.id } : null;
}

// A Sunday fellowship's "Average Attendance" is its own figure, for its own
// reports. It is not added to the groups' total that Church Life and Nurture
// reports for CLN-02: that goal is YPG, YAF, WF and MF (the District's wording
// and target), and the same young people are already counted in CLN-01.
function keptApart(goal, kpiIndex) {
  return !!goal && goal.ownerType === 'group' && goal.code === 'CLN-02' && !!sundaySection(goal.ownerCode)
    && isAvgAttendance((goal.kpis || [])[kpiIndex]);
}

module.exports = { keptApart, statsFor, statsCached, derivedKpiValue, automaticKpi, ownFigure, ownerOf, isBibleWorship, isAvgAttendance };
