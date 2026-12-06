// Attendance coordinators (Dec 2026, the user's rule): the people who get EVERY
// Sunday attendance notification, whoever owes the figures — the reminders and
// the attendance page's own notices (day set up, set-up requested, section
// submitted, section reopened, day confirmed). Everyone else hears only about
// what they themselves still owe (utils/reminders.js, serviceAttendanceOwed).
//
// A coordinator is an active account holding 'attendance.notify'. The
// Coordinator role carries it by default; existing Coordinator accounts were
// given it once by utils/migrations/attendanceNotify2026.js. It can be ticked
// or unticked for anyone on User Accounts. Being an admin does not count.
const { activeUsers } = require('./accountStatus');

const PERM = 'attendance.notify';
function attendanceCoordinators() {
  return activeUsers(u => (u.permissions || []).includes(PERM));
}
function attendanceCoordinatorIds() {
  return attendanceCoordinators().map(u => u.id);
}
module.exports = { PERM, attendanceCoordinators, attendanceCoordinatorIds };
