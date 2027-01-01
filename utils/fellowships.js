// Junior Youth is a fellowship that meets WITHIN the Sunday service. It has no
// meetings of its own to record: its attendance is the Junior Youth part of the
// Sunday attendance (`service_attendance`, counts.jy). Asked by the user,
// 1 Jan 2027. Matched on CODE, so renaming it changes nothing.
const db = require('./db');
const { averageFilter } = require('./serviceDays');

const SUNDAY_SECTION = { JY: 'jy' };
const sundaySection = code => SUNDAY_SECTION[code] || null;
const isFellowship = g => !!g && (g.type === 'fellowship' || !!sundaySection(g.code));

const n = v => Number(v) || 0;

// One row per Sunday, oldest first: { date, quarter, total }. A 1st and a 2nd
// service on one day are added together. Its members in person and online are
// counted; its leaders are adults, as on the Attendance page and in the District
// workbook. A day with no one entered is a day not recorded, not an
// attendance of 0. Christmas Day and the like follow the same rule as the
// church's own average.
function sundayRows(code, year) {
  const sec = sundaySection(code);
  if (!sec) return [];
  const counts = averageFilter();
  const byDate = {};
  db.findAll('service_attendance', s => (year === undefined || Number(s.year) === Number(year)) && counts(s.date)).forEach(s => {
    const c = (s.counts || {})[sec] || {};
    const d = (byDate[s.date] = byDate[s.date] || { date: s.date, quarter: Number(s.quarter), total: 0 });
    d.total += n(c.male) + n(c.female) + n(c.online);
  });
  return Object.values(byDate).filter(d => d.total > 0).sort((a, b) => a.date.localeCompare(b.date));
}

// An account's entity, marked when it is a fellowship, so the menu can say so.
function markEntity(entity) {
  if (!entity || entity.type !== 'group') return entity || null;
  return isFellowship(db.findById('groups', Number(entity.id))) ? { ...entity, fellowship: true } : entity;
}

module.exports = { sundaySection, isFellowship, sundayRows, markEntity };
