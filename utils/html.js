// Text typed by people, made safe to put inside an email's HTML: it shows as
// what they typed, never as a link or formatting of their own.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => MAP[c]);
module.exports = { esc };
