'use strict';
// Changes of chair during a meeting. The person who constitutes the meeting is
// not always the one who chairs it to the end: the Chairman may not be ready, so
// someone else opens and constitutes and hands over when he arrives; or the
// Chairman steps aside for one item and takes the chair back after. Each change
// is recorded where it happened — before a section, or before one item in it —
// and the minutes say so at that point:
//   "At this point, Rev A handed over the chair to Rev Dr B, as the Chairman had arrived."
//   "At 8:10 pm, Rev Dr B handed the chair back to Rev A."      (A chaired earlier)
// Whoever is in the chair at the close signs the minutes as Chairman, unless the
// Clerk names someone else (an emergency: the chair had to leave early).
//
// A change:  { at: 'main', sub: 'Roof repairs', i: 1, from, to, time, reason }
//   at   the section key;  sub/i  the item within it (sub matched first, i if the
//        subject has since changed); both empty → before the section itself.

const clean = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const same = (a, b) => !!clean(a, 200) && clean(a, 200).toLowerCase() === clean(b, 200).toLowerCase();

function sanitize(list, resolve) {
  const r = resolve || (x => x);
  return (Array.isArray(list) ? list : []).slice(0, 12).map(c => {
    c = c || {};
    const n = c.i === null || c.i === undefined || c.i === '' ? null : Number(c.i);
    return {
      at: clean(c.at, 40),
      sub: clean(c.sub, 200),
      i: Number.isInteger(n) && n >= 0 ? n : null,
      from: r(clean(c.from, 120)),
      to: r(clean(c.to, 120)),
      time: clean(c.time, 20),
      reason: clean(c.reason, 200).replace(/[.\s]+$/, ''),
    };
  }).filter(c => c.at && c.to);
}

// Where each change falls in the printed rows, in the order of the minutes.
function locate(rows, sections, changes) {
  const keys = (sections || []).filter(s => s.enabled).map(s => s.key);
  const bySection = {};
  let k = -1;
  (rows || []).forEach((r, idx) => {
    if (r.level === 0) { k += 1; bySection[keys[k]] = { head: idx, kids: [] }; }
    else if (k >= 0 && bySection[keys[k]]) bySection[keys[k]].kids.push(idx);
  });
  const out = [];
  (changes || []).forEach((c, order) => {
    const s = bySection[c.at];
    if (!s) return;                       // that section isn't in these minutes
    let row = s.head;
    if (c.sub || c.i != null) {
      const want = clean(c.sub, 200).toLowerCase();
      const hit = want ? s.kids.find(idx => {
        const subj = clean(rows[idx].subject, 300).toLowerCase();
        return subj === want || subj.endsWith(': ' + want) || subj.includes(want);
      }) : undefined;
      if (hit != null) row = hit;
      else if (c.i != null && s.kids[c.i] != null) row = s.kids[c.i];
    }
    out.push({ row, order, change: c });
  });
  return out.sort((a, b) => a.row - b.row || a.order - b.order);
}

function sentence(c, chairs, clock) {
  const t = clean(c.time, 20);
  const at = t ? `At ${clock ? clock(t) : t}` : 'At this point';
  const current = chairs[chairs.length - 1] || '';
  const from = c.from || current || 'the Chairman';
  const back = chairs.some(x => same(x, c.to)) && !same(from, c.to);
  const why = c.reason ? `, ${c.reason}` : '';
  return back
    ? `${at}, ${from} handed the chair back to ${c.to}${why}.`
    : `${at}, ${from} handed over the chair to ${c.to}${why}.`;
}

// Put the sentences in the rows: each opens the body of the row it falls before.
function apply(rows, sections, changes, { constitutedBy, clock } = {}) {
  const placed = locate(rows, sections, changes);
  const chairs = constitutedBy ? [constitutedBy] : [];
  placed.forEach(({ row, change }) => {
    // Handed to the one already in the chair: nothing happened worth a sentence.
    if (chairs.length && same(chairs[chairs.length - 1], change.to) && (!change.from || same(change.from, change.to))) return;
    const r = rows[row];
    r.body = [sentence(change, chairs, clock), String(r.body || '').trim()].filter(Boolean).join('\n\n');
    chairs.push(change.to);
  });
  return rows;
}

// Who held the chair when the meeting closed: the last change (in the order of
// the minutes, when the rows are given), or whoever constituted the meeting.
function chairAtClose(p, rows, sections) {
  p = p || {};
  const changes = Array.isArray(p.chairChanges) ? p.chairChanges.filter(c => c && c.to) : [];
  if (!changes.length) return clean(p.constitutedBy, 120);
  if (rows && sections) {
    const placed = locate(rows, sections, changes);
    if (placed.length) return placed[placed.length - 1].change.to;
  }
  return changes[changes.length - 1].to;
}

// "In the absence of the Chairman, Rev A duly constituted …"
function absencePrefix(p, title = 'Chairman') { return p && p.constitutedInAbsence ? `In the absence of the ${title}, ` : ''; }

module.exports = { sanitize, locate, sentence, apply, chairAtClose, absencePrefix };
