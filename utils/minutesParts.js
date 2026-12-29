// Who changed what in a set of Session minutes, and has it moved on since?
//
// Several parts of the minutes are saved whole: a section with all its items,
// the agenda, the minutes reviewed, the roll, the visitors. Two people with the
// same part open (or one person on a phone and a laptop) would each send their
// own full copy, and the later save silently wiped the earlier one's items.
//
// So each part has a revision: a short fingerprint of what it holds. A page is
// given it with the part, sends it back with the save, and a save made from an
// older copy is refused (409) with the part as it now stands. Being worked out
// from the content, it needs no stored counter: minutes written before this
// existed have one too, and every way of changing a part moves it on.
//
// `doc.edits[part]` keeps who last changed the part, for the message, and marks
// the page that did it — so a save whose answer was lost on the way back is not
// refused as somebody else's when the same page tries again.
const crypto = require('crypto');

const list = v => (Array.isArray(v) ? v : []);
const FIXED = {
  agenda: d => list(d.agenda),
  reviews: d => list(d.reviews),
  appendices: d => list(d.appendices),
  // Not whether it is locked: confirming the attendance changes nobody's ticks.
  roll: d => { const r = d.roll || {}; return { presentIds: list(r.presentIds), apologyIds: list(r.apologyIds), onlineIds: list(r.onlineIds), guests: list(r.guests) }; },
  visitors: d => list((d.proceedings || {}).visitors),
  chairChanges: d => list((d.proceedings || {}).chairChanges),
  prayers: d => (d.proceedings || {}).prayers || null,
};
function valueOf(doc, part) {
  if (FIXED[part]) return FIXED[part](doc);
  return list(doc.sections).find(s => `sec:${s.key}` === part) || null;
}
const print = v => crypto.createHash('sha1').update(JSON.stringify(v == null ? null : v)).digest('hex').slice(0, 16);
const revOf = (doc, part) => print(valueOf(doc, part));
function revsOf(doc) {
  const out = {};
  Object.keys(FIXED).concat(list(doc.sections).map(s => `sec:${s.key}`)).forEach(k => { out[k] = revOf(doc, k); });
  return out;
}

// `who` = { userId, userName, device }; `body` = the request: { revs, page }.
// Returns null when the save may go ahead, else what to tell the page.
function clash(doc, parts, body, who) {
  const b = body || {}, revs = (b.revs && typeof b.revs === 'object') ? b.revs : {};
  for (const part of parts) {
    const now = revOf(doc, part), sent = revs[part], last = (doc.edits || {})[part];
    if (sent === now) continue;
    if (sent) {
      if (b.page && last && last.page === b.page && last.rev === now) continue;   // our own save, answer lost
    } else if (!last || (last.old && last.userId === who.userId && last.device === who.device)) {
      // A page opened before this existed sends no revision. It may go on
      // saving what nobody else has touched, but never over a newer copy.
      continue;
    }
    const known = last && last.rev === now;
    const time = known && last.at ? new Date(last.at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }) : '';
    const by = !known ? 'someone else' : last.userId === who.userId ? 'you on another page or device' : last.by;
    return {
      conflict: true, part, by, at: known ? last.at : null, rev: now, current: valueOf(doc, part),
      error: `Changed by ${by}${time ? ` at ${time}` : ''}, after you opened it. What you typed has not been saved${sent ? '.' : ' — copy it, then reload the page.'}`,
    };
  }
  return null;
}

// After a change: note who changed each part that is now different.
function stamp(before, next, who, body) {
  const b = body || {}, edits = { ...(next.edits || {}) }, now = revsOf(next);
  Object.keys(now).forEach(part => {
    if (before[part] === now[part]) return;
    edits[part] = { userId: who.userId, by: who.userName, at: new Date().toISOString(), rev: now[part],
      ...(b.page ? { page: String(b.page).slice(0, 40) } : {}), ...(b.revs || b.page ? {} : { old: true, device: who.device }) };
  });
  return { ...next, edits };
}

module.exports = { revOf, revsOf, clash, stamp };
