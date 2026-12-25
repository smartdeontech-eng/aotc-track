// When the app may text, email or notify people on its own. The scheduled checks
// run every hour, and what is counted in days ("due in 3 days") falls due at
// midnight, so without this the first check after midnight sent it then.
// Reads the computer's own clock (the server's is Accra time).
const DAY = { from: 8, to: 20 };          // deadlines, pledges, banns, follow-ups; "meeting tomorrow"
const SAME_DAY = { from: 6, to: 21 };     // the reminder two hours before a meeting
const within = ({ from, to }, d) => d.getHours() >= from && d.getHours() < to;
const daytime = (d = new Date()) => within(DAY, d);
const sameDayHours = (d = new Date()) => within(SAME_DAY, d);
module.exports = { daytime, sameDayHours, DAY, SAME_DAY };
