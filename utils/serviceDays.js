// Service days that are not ordinary Sundays: Christmas Day, Good Friday, a
// watch night (Dec 2026).
//
// Sundays come up on the Attendance page by themselves. These do too, once the
// Session Clerk or an admin has created them: `special_days` holds
//   { name, date, yearly, inAverage, createdBy }
// where `yearly` brings the day back on the same date every year from `date`
// on, and `inAverage` says whether its figures count in the average Sunday
// attendance (the page's quarter average and CLN-01).
//
// When the day is set up, its name and `inAverage` are copied onto its
// `service_days` record, so taking a day off the list later never renames or
// recounts one that was already held.
const db = require('./db');
const { toLocalDate, toDayKey, isSunday, DATE_ONLY_RE } = require('./dates');

// A real calendar day written YYYY-MM-DD (31 February is not one).
function isDay(v) {
  return typeof v === 'string' && DATE_ONLY_RE.test(v) && toDayKey(toLocalDate(v)) === v;
}
function fallsOn(def, date) {
  return def.date === date || (!!def.yearly && date > def.date && date.slice(5) === def.date.slice(5));
}
function pack(date, name, inAverage, def) {
  return { date, name, inAverage: isSunday(date) || !!inAverage, id: def ? def.id : null, yearly: !!(def && def.yearly) };
}

// A lookup over many dates that reads the store once: date -> special day or null.
function lookup() {
  const defs = db.findAll('special_days');
  const held = new Map(db.findAll('service_days', d => d.name).map(d => [d.date, d]));
  return date => {
    const def = defs.find(d => fallsOn(d, date)) || null;
    const day = held.get(date);
    if (day) return pack(date, day.name, day.inAverage, def);
    return def ? pack(date, def.name, def.inAverage, def) : null;
  };
}
const specialOn = date => lookup()(date);

// Every special day from `from` to `to` (both included), oldest first.
function specialsBetween(from, to) {
  const at = lookup();
  const dates = new Set(db.findAll('service_days', d => d.name).map(d => d.date));
  db.findAll('special_days').forEach(def => {
    dates.add(def.date);
    if (!def.yearly) return;
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y += 1) {
      const date = `${y}${def.date.slice(4)}`;
      if (date > def.date && isDay(date)) dates.add(date); // 29 February: leap years only
    }
  });
  return [...dates].filter(d => d >= from && d <= to).sort().map(at);
}

// Does this date count in the average Sunday attendance? Everything does,
// except a created day marked as not counting.
function averageFilter() {
  const at = lookup();
  return date => { const s = at(date); return !s || s.inAverage; };
}

// "Sunday attendance" or "Christmas Day attendance" — how notices name it.
function attendanceTitle(date) {
  const s = specialOn(date);
  return s ? `${s.name} attendance` : 'Sunday attendance';
}

module.exports = { isDay, fallsOn, lookup, specialOn, specialsBetween, averageFilter, attendanceTitle };
