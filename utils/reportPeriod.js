// Which year and quarter a request is about, and the submission row for it.
const db = require('./db');
const RF = require('../public/js/report-figures');

const given = v => v !== undefined && v !== null && v !== '';
const activeYear = () => (db.findOne('years', y => y.active) || {}).year;

// Plain words for what is wrong, or null. A year that is not on record would
// store figures nobody can ever open again.
function yearError(year) {
  const list = db.findAll('years').map(y => Number(y.year));
  return Number.isInteger(Number(year)) && Number(year) > 0 && (!list.length || list.includes(Number(year)))
    ? null : `The year ${year} is not on record. An administrator adds years in Settings.`;
}
function periodError(year, quarter) {
  if (![1, 2, 3, 4].includes(Number(quarter))) return 'Choose a quarter from 1 to 4.';
  return yearError(year);
}

// { year, quarter, error } from what was sent. Nothing sent: the quarter being
// reported on today. A quarter alone means that quarter of the active year.
function periodFrom(src) {
  const def = RF.reportPeriod(new Date(), db.findAll('years').map(y => y.year), activeYear());
  const year = given(src.year) ? Number(src.year) : given(src.quarter) ? activeYear() || def.year : def.year;
  const quarter = given(src.quarter) ? Number(src.quarter) : year === def.year ? def.quarter : year < def.year ? 4 : 1;
  return { year, quarter, error: periodError(year, quarter) };
}

// One quarter of one body can have two rows on older records: an admin unlock
// left the first as 'unlocked' and submitting again added a second. The
// submitted one is the truth; otherwise the latest.
function pickSubmission(rows) {
  return rows.find(s => s.status === 'submitted') || rows[rows.length - 1] || null;
}
function submissionRow(year, quarter, type, id) {
  return pickSubmission(db.findAll('submissions', s => Number(s.year) === Number(year) && Number(s.quarter) === Number(quarter)
    && s.entityType === type && Number(s.entityId) === Number(id)));
}
// Submitted and not open for changes just now.
const isIn = s => !!s && s.status === 'submitted' && !(s.reopenedUntil && new Date(s.reopenedUntil) > new Date());


// The annual report for the Congregational Conference goes in with the fourth
// quarter's, by the same date, but is handed in on its own. One row for each
// body and year; status 'submitted', or 'reopened' until it is handed in again.
const conferenceRow = (year, type, id) => db.findOne('conference_submissions', s => Number(s.year) === Number(year)
  && s.entityType === type && Number(s.entityId) === Number(id));
const conferenceStatus = row => (!row ? 'outstanding' : row.status === 'submitted' ? 'submitted' : 'reopened');

module.exports = { activeYear, yearError, periodError, periodFrom, pickSubmission, submissionRow, isIn, conferenceRow, conferenceStatus };
