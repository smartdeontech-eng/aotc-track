// One-time migration, Dec 2026: 0.4.43 shipped a tickable 'messages.sms' right
// (and gave it to the Session Clerk's account). The user then ruled that only
// the admin, Session Clerk, Assistant Session Clerk and Reporting Coordinator
// may send by SMS — a fixed rule (utils/smsSenders.js), not a right — so 0.4.44
// removed the right. This takes the now-meaningless 'messages.sms' off every
// account that has it, so nothing stale is left on User Accounts. Records
// before/after in `migrations`, logs an activity line per account, runs once.
const db = require('../db');
const { logActivity } = require('../activityLog');

const KEY = 'messages-sms-removed-2026-12';

function run() {
  if (db.findOne('migrations', m => m.key === KEY)) return null;
  const changes = db.findAll('users').filter(u => (u.permissions || []).includes('messages.sms'))
    .map(u => ({ id: u.id, name: u.name, before: u.permissions.slice(), after: u.permissions.filter(p => p !== 'messages.sms') }));
  changes.forEach(c => {
    db.update('users', c.id, { permissions: c.after });
    logActivity({ userId: null, userName: 'System (SMS senders, Dec 2026)', action: 'Permissions changed: messages.sms removed (who may send by SMS is now fixed: admin, Session Clerk, Assistant Session Clerk, Reporting Coordinator)', entityType: 'user', entityId: c.id, entityLabel: c.name });
  });
  db.insert('migrations', { key: KEY, ranAt: new Date().toISOString(), changed: changes.length, changes });
  return changes;
}

module.exports = { run, KEY };
