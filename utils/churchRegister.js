// The church registers: baptisms, confirmations, naming ceremonies, new
// converts, members who died, and marriages that did not go through Intended
// Marriages (asked by the user, 2 Jan 2027). One collection, `church_register`:
//   { kind, year, date, name, sex, notes, … , countOnly, male, female }
// `year` is the year it is REPORTED in: a death on 29 December can belong to the
// next year's report, as it did in 2025. `countOnly` is for a ceremony whose
// numbers are known and the names are not: male, female and (sex not known) other.
const db = require('./db');
const { isDay } = require('./serviceDays');

const COLLECTION = 'church_register';
const KINDS = {
  baptism: { label: 'Baptisms', one: 'baptism', extra: ['by', 'place', 'born', 'parents'] },
  confirmation: { label: 'Confirmations', one: 'confirmation', extra: ['by', 'group'] },
  naming: { label: 'Naming ceremonies', one: 'naming ceremony', extra: ['born', 'parents', 'by'] },
  convert: { label: 'New converts', one: 'new convert', extra: ['place', 'phone'] },
  departed: { label: 'Faithful departed', one: 'death', extra: ['buriedAt', 'buriedOn', 'presbyter', 'born'] },
  marriage: { label: 'Marriages', one: 'marriage', extra: ['spouse', 'by', 'place'] },
};
const str = (v, max) => String(v === null || v === undefined ? '' : v).trim().slice(0, max);
const whole = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, 5000) : 0; };
const fail = m => { throw Object.assign(new Error(m), { status: 400 }); };

// One entry as the page sends it, checked. `was`: the record being changed.
function clean(body, was) {
  const kind = was ? was.kind : str(body.kind, 20);
  if (!Object.prototype.hasOwnProperty.call(KINDS, kind)) fail('Choose which register this belongs to.');
  const date = str(body.date, 10);
  if (date && !isDay(date)) fail('That date is not a real day.');
  const countOnly = !!body.countOnly;
  if (!date && !countOnly) fail(kind === 'departed' ? 'Enter the date of death.' : 'Enter the date.');
  const year = Number(body.year) || Number(date.slice(0, 4));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('Choose the year it is reported in.');
  // A death at the end of a year may be reported with the next. Nothing else is
  // a whole year out, and a slip there would hide it from both reports.
  if (date && Math.abs(Number(date.slice(0, 4)) - year) > 1) fail('The date and the year it is reported in are more than a year apart.');
  const rec = { kind, year, date, notes: str(body.notes, 500), countOnly };
  if (countOnly) {
    rec.male = whole(body.male); rec.female = whole(body.female); rec.other = whole(body.other);
    if (!(rec.male + rec.female + rec.other)) fail('Enter how many there were.');
    return { ...rec, name: '', sex: '' };
  }
  rec.name = str(body.name, 120);
  if (!rec.name) fail('Enter the name.');
  rec.sex = ['male', 'female'].includes(body.sex) ? body.sex : '';
  KINDS[kind].extra.forEach(k => {
    if (k === 'presbyter') { rec.presbyter = !!body.presbyter; return; }
    rec[k] = str(body[k], k === 'parents' ? 200 : 120);
  });
  ['born', 'buriedOn'].forEach(k => { if (rec[k] && !isDay(rec[k])) fail(k === 'born' ? 'The date of birth is not a real day.' : 'The burial date is not a real day.'); });
  if (rec.buriedOn && rec.buriedOn < rec.date) fail('The burial is before the date of death.');
  if (kind === 'marriage' && !rec.spouse) fail('Enter both names.');
  return rec;
}

const plain = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// The same two people, whichever is named first.
const couple = r => [plain(r.name), plain(r.spouse)].sort().join(' + ');
const byDate = (a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || Number(a.id) - Number(b.id);

// Marriages solemnised under Intended Marriages are already registered there.
function caseMarriages(year) {
  return db.findAll('marriage_cases', k => k.stage === 'married' && String((k.solemnised || {}).date || '').startsWith(String(year)))
    .map(k => {
      const b = (k.form || {}).b || {};
      return { id: `case-${k.id}`, caseId: k.id, fromCase: true, kind: 'marriage', year, date: k.solemnised.date, refNo: k.refNo,
        name: (b.husband || {}).name || '', spouse: (b.wife || {}).name || '', by: k.solemnised.officiant || '', place: k.solemnised.venue || '' };
    });
}

function entries(year, kind) {
  const cases = !kind || kind === 'marriage' ? caseMarriages(year) : [];
  // Typed in here first and solemnised under Intended Marriages since: one marriage.
  const own = db.findAll(COLLECTION, r => Number(r.year) === Number(year) && (!kind || r.kind === kind))
    .filter(r => r.kind !== 'marriage' || r.countOnly || !cases.some(c => couple(c) === couple(r)));
  return [...own, ...cases].sort(byDate);
}

function countsFor(year) {
  const all = entries(year), out = {};
  Object.keys(KINDS).forEach(kind => {
    const list = all.filter(r => r.kind === kind), c = { total: 0, male: 0, female: 0, entries: list.length };
    list.forEach(r => {
      if (r.countOnly) { c.male += r.male || 0; c.female += r.female || 0; c.total += (r.male || 0) + (r.female || 0) + (r.other || 0); return; }
      c.total += 1;
      if (r.sex === 'male') c.male += 1; if (r.sex === 'female') c.female += 1;
    });
    out[kind] = c;
  });
  return out;
}

// The Roll of the Faithful Departed, as it is read out: in order of death.
const departedRoll = year => entries(year, 'departed').filter(r => !r.countOnly)
  .map(r => ({ id: r.id, name: r.name, sex: r.sex, date: r.date, buriedAt: r.buriedAt || '', buriedOn: r.buriedOn || '', presbyter: !!r.presbyter }));

// The same person twice in one register, most likely a second entry by mistake.
// One event put down for two years is looked for too.
function alreadyThere(rec, exceptId) {
  if (rec.countOnly) return null;
  const same = r => r.id !== exceptId && !r.countOnly && (rec.kind === 'marriage' ? couple(r) === couple(rec) : plain(r.name) === plain(rec.name));
  return entries(rec.year, rec.kind).find(same)
    || [rec.year - 1, rec.year + 1].flatMap(y => entries(y, rec.kind)).find(r => same(r) && r.date && r.date === rec.date) || null;
}

module.exports = { alreadyThere, COLLECTION, KINDS, clean, entries, countsFor, departedRoll };
