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

// Does this account's phone or email belong to the listed person `m`? An email is
// on one account only. A phone can be typed on any account, so it counts only
// while no other person's (working) login holds it too.
function matchesListed(m, user, main) {
  if (m.email && [user.email, main.email].some(e => norm(e) === norm(m.email))) return true;
  const key = phoneKey(m.phone);
  if (!key || ![user.phone, main.phone].some(p => phoneKey(p) === key)) return false;
  return !db.findAll('users').some(u => phoneKey(u.phone) === key && !isDisabled(u) && Number(u.linkedTo || u.id) !== Number(main.id));
}

// Rights follow the Session Composition list, so nobody may put on an account the
// phone or email of someone ELSE who holds an office there. `patch` is what is being
// set, `account` the account as it stands (its name as it was, not a new one).
// Only a changed value is looked at. Returns the message to show, or null.
function officeHolderClash(patch, account) {
  let SM; try { SM = require('./sessionMinutes'); } catch (e) { return null; }
  const phone = phoneKey(patch.phone) === phoneKey(account.phone) ? '' : phoneKey(patch.phone);
  const email = norm(patch.email) === norm(account.email) ? '' : norm(patch.email);
  if (!phone && !email) return null;
  const same = m => (account.email && norm(m.email) === norm(account.email))
    || (!account.nameSetByOwner && SM.isSameMember(m.name, account.name));
  const other = db.findAll('session_members').find(m => m.active !== false && SM.officeOf(m) && !same(m)
    && ((phone && phoneKey(m.phone) === phone) || (email && norm(m.email) === email)));
  if (!other) return null;
  return `That ${phone && phoneKey(other.phone) === phone ? 'phone number' : 'email address'} is listed for an office holder on Session Composition. Use your own, or ask an administrator to set it.`;
}

function canSendSms(user) {
  if (!user || isDisabled(user)) return false;
  // A linked workspace speaks for its main account.
  const main = user.linkedTo ? (db.findById('users', Number(user.linkedTo)) || user) : user;
  for (const u of [user, main]) {
    if (['admin', 'localadmin', 'clerk', 'coordinator'].includes(u.role)) return true;
    if (/(assistant|asst\.?)\s*session\s*clerk|^session\s*clerk$/.test(norm(u.position))) return true;
  }
  return officeHolders().some(m => matchesListed(m, user, main));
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
  return db.findAll('session_members').some(m => m.active !== false && SM.officeOf(m) === 'session_clerk' && matchesListed(m, user, main));
}
function messageApproverIds() {
  const { activeUsers } = require('./accountStatus');
  return activeUsers(u => !u.linkedTo && isMessageApprover(u)).map(u => u.id);
}

module.exports = { officeHolderClash, canSendSms, isMessageApprover, messageApproverIds, SMS_OFFICES };
