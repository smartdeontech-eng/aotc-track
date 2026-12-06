// One-time migration, Dec 2026: give every existing Coordinator account the new
// 'attendance.notify' right (Attendance coordinator — every Sunday attendance
// notification). New Coordinator accounts get it from the role defaults; this
// covers the ones created before it existed. Runs once at server start
// (server.js), records itself in `migrations` with each account's permissions
// before and after, logs an activity line per account, and never runs again —
// so unticking it later on User Accounts sticks.
const db = require('../db');
const { logActivity } = require('../activityLog');

const KEY = 'attendance-notify-2026-12';
const PERM = 'attendance.notify';

function plan(users) {
  return users
    .filter(u => u.role === 'coordinator' && !(u.permissions || []).includes(PERM))
    .map(u => ({ id: u.id, name: u.name, role: u.role, before: (u.permissions || []).slice(), after: [...(u.permissions || []), PERM] }));
}

function run() {
  if (db.findOne('migrations', m => m.key === KEY)) return null;
  const changes = plan(db.findAll('users'));
  changes.forEach(c => {
    db.update('users', c.id, { permissions: c.after });
    logActivity({ userId: null, userName: 'System (attendance coordinator, Dec 2026)', action: 'Permissions changed: attendance.notify added (Coordinator — every Sunday attendance notification)', entityType: 'user', entityId: c.id, entityLabel: c.name });
  });
  db.insert('migrations', { key: KEY, ranAt: new Date().toISOString(), changed: changes.length, changes });
  return changes;
}

module.exports = { run, plan, KEY, PERM };
