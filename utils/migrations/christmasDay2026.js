// One-time, Dec 2026: Christmas Day is on the list of special service days
// from the start, every year, not counted in the average Sunday attendance.
// Runs once at server start (server.js) and records itself in `migrations`, so
// removing or changing the day on the Attendance page sticks.
const db = require('../db');
const { fallsOn } = require('../serviceDays');

const KEY = 'christmas-day-2026-12';

function run() {
  if (db.findOne('migrations', m => m.key === KEY)) return null;
  const there = db.findOne('special_days', d => fallsOn(d, '2026-12-25'));
  const added = there ? null : db.insert('special_days', {
    name: 'Christmas Day', date: '2026-12-25', yearly: true, inAverage: false, createdBy: 'AOTC Track',
  });
  db.insert('migrations', { key: KEY, ranAt: new Date().toISOString(), changed: added ? 1 : 0 });
  return added;
}

module.exports = { run, KEY };
