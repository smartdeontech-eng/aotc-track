// Who may send messages by SMS (Dec 2026, the user's rule): ONLY
//   - an administrator (admin or localadmin),
//   - the Session Clerk (the 'clerk' role, or the holder of the Session Clerk
//     office on Session Composition),
//   - the Reporting Coordinator (the 'coordinator' role),
//   - the Assistant Session Clerk — the holder of that office on Session
//     Composition (session_members), matched to a login by email or phone, or
//     an account whose Position says "Assistant Session Clerk".
// Deliberately a fixed rule, not a tickable right: the user named the offices,
// and texts spend mNotify credits. To change who may, change this file.
const db = require('./db');
const { isDisabled } = require('./accountStatus');

const SMS_OFFICES = ['session_clerk', 'assistant_session_clerk'];
const norm = s => String(s || '').trim().toLowerCase();
const phoneKey = s => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };

function officeHolders() {
  let SM; try { SM = require('./sessionMinutes'); } catch (e) { return []; }
  return db.findAll('session_members').filter(m => m.active !== false && SMS_OFFICES.includes(SM.officeOf(m)));
}

function canSendSms(user) {
  if (!user || isDisabled(user)) return false;
  // A linked workspace speaks for its main account.
  const main = user.linkedTo ? (db.findById('users', Number(user.linkedTo)) || user) : user;
  for (const u of [user, main]) {
    if (['admin', 'localadmin', 'clerk', 'coordinator'].includes(u.role)) return true;
    if (/(assistant|asst\.?)\s*session\s*clerk|^session\s*clerk$/.test(norm(u.position))) return true;
  }
  const emails = new Set([user.email, main.email].map(norm).filter(Boolean));
  const phones = new Set([user.phone, main.phone].map(phoneKey).filter(Boolean));
  return officeHolders().some(m => (m.email && emails.has(norm(m.email))) || (phoneKey(m.phone) && phones.has(phoneKey(m.phone))));
}

// Who approves what goes out (Dec 2026, the user: "anything that goes out
// should go through approval … approved by the Session Clerk or an admin"):
// announcements and messages sent by SMS from anyone else wait for one of
// these. Their own go straight out — they are the approvers.
function isMessageApprover(user) {
  if (!user || isDisabled(user)) return false;
  const main = user.linkedTo ? (db.findById('users', Number(user.linkedTo)) || user) : user;
  for (const u of [user, main]) {
    if (['admin', 'localadmin', 'clerk'].includes(u.role)) return true;
    if (/^session\s*clerk$/.test(norm(u.position))) return true;
  }
  let SM; try { SM = require('./sessionMinutes'); } catch (e) { return false; }
  const emails = new Set([user.email, main.email].map(norm).filter(Boolean));
  const phones = new Set([user.phone, main.phone].map(phoneKey).filter(Boolean));
  return db.findAll('session_members').some(m => m.active !== false && SM.officeOf(m) === 'session_clerk'
    && ((m.email && emails.has(norm(m.email))) || (phoneKey(m.phone) && phones.has(phoneKey(m.phone)))));
}
function messageApproverIds() {
  const { activeUsers } = require('./accountStatus');
  return activeUsers(u => !u.linkedTo && isMessageApprover(u)).map(u => u.id);
}

module.exports = { canSendSms, isMessageApprover, messageApproverIds, SMS_OFFICES };
