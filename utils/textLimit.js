// Texting a whole roster: each number once (one person can be on two rolls, and
// families share a phone), and never more than MAX_TEXTS for one notice, because
// every text is paid for. The people beyond that were left out in silence; now it
// is written in the activity log and under Notifications.
const MAX_TEXTS = 60;
const keyOf = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : d; };
function oncePerNumber(phones) {
  const seen = new Set();
  return (phones || []).filter(p => { const k = keyOf(p); if (!k || seen.has(k)) return false; seen.add(k); return true; });
}
function toText(phones, what) {
  const all = oncePerNumber(phones);
  if (all.length > MAX_TEXTS) {
    const message = `"${what}" was texted to the first ${MAX_TEXTS} of ${all.length} numbers; the other ${all.length - MAX_TEXTS} got no text.`;
    try { require('./notifications').logNotification({ level: 'warning', source: 'sms', message }); } catch (e) {}
    try { require('./activityLog').logActivity({ userId: 0, userName: 'System', action: message, entityType: 'sms', entityId: 0, entityLabel: what }); } catch (e) {}
  }
  return all.slice(0, MAX_TEXTS);
}
module.exports = { MAX_TEXTS, oncePerNumber, toText };
