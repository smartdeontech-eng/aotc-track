// One-time migration, Dec 2026: give the Session Clerk's existing account(s) —
// every active, non-admin account holding approvals.manage — the new
// 'messages.sms' right (send messages by SMS too). New Session Clerk accounts
// get it from the role defaults; admins have every right anyway. Runs once at
// server start (server.js), records before/after in `migrations`, logs an
// activity line per account, and never runs again — so removing it later sticks.
const db = require('../db');
const { logActivity } = require('../activityLog');

const KEY = 'messages-sms-2026-12';
const PERM = 'messages.sms';

function plan(users) {
  return users
    .filter(u => !['admin', 'localadmin'].includes(u.role) && !u.disabled
      && (u.permissions || []).includes('approvals.manage') && !(u.permissions || []).includes(PERM))
    .map(u => ({ id: u.id, name: u.name, role: u.role, before: (u.permissions || []).slice(), after: [...(u.permissions || []), PERM] }));
}

function run() {
  if (db.findOne('migrations', m => m.key === KEY)) return null;
  const changes = plan(db.findAll('users'));
  changes.forEach(c => {
    db.update('users', c.id, { permissions: c.after });
    logActivity({ userId: null, userName: 'System (messages by SMS, Dec 2026)', action: 'Permissions changed: messages.sms added (Session Clerk — send messages by SMS too)', entityType: 'user', entityId: c.id, entityLabel: c.name });
  });
  db.insert('migrations', { key: KEY, ranAt: new Date().toISOString(), changed: changes.length, changes });
  return changes;
}

module.exports = { run, plan, KEY, PERM };
