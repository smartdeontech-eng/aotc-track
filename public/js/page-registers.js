// Church Registers (0.5.8): baptisms, confirmations, marriages, naming
// ceremonies, new converts and members who died (routes/registers.js). Several
// people of one ceremony are entered at once; a ceremony whose names are not at
// hand can be entered as numbers.
const $ = id => document.getElementById(id);
const KINDS = {
  baptism: { tab: 'Baptisms', one: 'baptism', date: 'Date of baptism', many: true, cols: ['parents', 'by'], extra: ['by', 'place', 'born', 'parents'] },
  confirmation: { tab: 'Confirmations', one: 'confirmation', date: 'Date of confirmation', many: true, cols: ['group', 'by'], extra: ['group', 'by'] },
  marriage: { tab: 'Marriages', one: 'marriage', date: 'Date of marriage', cols: ['place', 'by'], extra: ['place', 'by'] },
  naming: { tab: 'Naming', one: 'naming ceremony', date: 'Date of the ceremony', cols: ['parents', 'by'], extra: ['parents', 'born', 'by'] },
  convert: { tab: 'New converts', one: 'new convert', date: 'Date', many: true, cols: ['place', 'phone'], extra: ['place', 'phone'] },
  departed: { tab: 'Faithful departed', one: 'member who died', date: 'Date of death', cols: ['buriedAt', 'buriedOn'], extra: ['buriedAt', 'buriedOn', 'presbyter'] },
};
const FIELDS = {
  by: { label: 'Officiating minister' }, place: { label: 'Where' }, born: { label: 'Date of birth', date: true }, parents: { label: 'Parents' },
  group: { label: 'Group or class' }, phone: { label: 'Phone' }, buriedAt: { label: 'Place of burial' }, buriedOn: { label: 'Date buried', date: true }, presbyter: { label: 'Was a Presbyter', tick: true },
};
const SINGLE = ['born', 'parents', 'phone']; // each person's own; the rest is one answer for the ceremony
// January and February are spent on the year just ended: its report is being written.
let data = null, kind = 'baptism', year = new Date().getFullYear() - (new Date().getMonth() < 2 ? 1 : 0), editing = null, how = 'names', seq = 0, busy = false, chosen = false, touched = false;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function load() {
  const mine = ++seq;
  try {
    const d = await api(`/registers?year=${year}`);
    if (mine !== seq) return;
    data = d; paint();
  } catch (e) { if (mine === seq) { data = null; $('rows').innerHTML = `<tr><td class="sub">${esc(e.message)}</td></tr>`; } }
}
function paint() {
  const k = KINDS[kind], list = data.entries.filter(r => r.kind === kind), c = data.counts[kind];
  $('yearFilter').innerHTML = data.years.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('');
  $('addBtn').style.display = data.canKeep ? '' : 'none';
  $('kinds').innerHTML = Object.entries(KINDS).map(([key, x]) => `<button type="button" class="chip ${key === kind ? 'active' : ''}" data-kind="${key}" aria-pressed="${key === kind}">${x.tab} ${data.counts[key].total}</button>`).join('');
  $('kindTitle').textContent = `${k.tab}, ${year}`;
  const bits = [c.male && plural(c.male, 'male', 'males'), c.female && plural(c.female, 'female', 'females')].filter(Boolean);
  const unsaid = kind === 'marriage' ? 0 : c.total - c.male - c.female, numbers = list.some(r => r.countOnly), names = list.some(r => !r.countOnly);
  $('kindLine').textContent = [c.total ? `${c.total} in all${bits.length ? `: ${bits.join(', ')}` : ''}${unsaid && bits.length ? `, ${unsaid} not marked male or female` : ''}.` : `None entered for ${year}.`,
    numbers && names ? 'Names and numbers-only entries are added together, so do not enter the same people both ways.' : '',
    kind === 'marriage' ? 'Marriages solemnised under Intended Marriages come in by themselves.' : ''].filter(Boolean).join(' ');
  $('heads').innerHTML = [kind === 'marriage' ? 'Names' : 'Name', 'Date', ...k.cols.map(f => FIELDS[f].label), ''].map(h => `<th>${h}</th>`).join('');
  const show = (r, f) => (FIELDS[f].date ? (r[f] ? fmtDate(r[f]) : '') : esc(r[f] || '')) || '<span class="sub">–</span>';
  $('rows').innerHTML = list.map(r => `<tr>
    <td><b>${r.countOnly ? esc([r.male && plural(r.male, 'male', 'males'), r.female && plural(r.female, 'female', 'females'), r.other && plural(r.other, 'person', 'persons')].filter(Boolean).join(', ')) : esc(kind === 'marriage' ? [r.name, r.spouse].filter(Boolean).join(' and ') : r.name)}</b>${r.countOnly ? ' <span class="sub">numbers only</span>' : r.sex ? ` <span class="sub">${r.sex}</span>` : ''}${r.presbyter ? ' <span class="badge">Presbyter</span>' : ''}</td>
    <td>${r.date ? fmtDate(r.date) : `<span class="sub">${r.year}</span>`}</td>
    ${k.cols.map(f => `<td>${show(r, f)}</td>`).join('')}
    <td style="text-align:right;">${r.fromCase ? '<span class="sub">Intended Marriages</span>' : data.canKeep ? `<button class="btn btn-secondary btn-sm" data-edit="${r.id}">Edit</button>` : ''}</td></tr>`).join('')
    || `<tr><td colspan="${k.cols.length + 3}" class="sub">Nothing entered yet.</td></tr>`;
}

const box = (attr, label, v, type = 'text') => `<div class="field" style="flex:1 1 180px;"><label>${label}<input type="${type}" ${attr} value="${esc(v === 0 || v ? v : '')}" ${type === 'number' ? 'min="0" inputmode="numeric"' : type === 'text' ? 'maxlength="120"' : ''}></label></div>`;
function personRow(p = {}, more) {
  const own = KINDS[kind].extra.filter(f => SINGLE.includes(f));
  return `<div class="rg-person" ${more ? 'style="border-top:1px solid var(--line); padding-top:12px;"' : ''}><div class="field-row">
    ${kind === 'marriage' ? box('data-p="name"', 'Husband', p.name) + box('data-p="spouse"', 'Wife', p.spouse)
    : `${box('data-p="name"', 'Name', p.name)}<div class="field" style="flex:1 1 150px;"><label>Male or female<select data-p="sex"><option value="">Choose</option><option value="male" ${p.sex === 'male' ? 'selected' : ''}>Male</option><option value="female" ${p.sex === 'female' ? 'selected' : ''}>Female</option></select></label></div>`}</div>
    ${own.length ? `<div class="field-row">${own.map(f => box(`data-p="${f}"`, `${FIELDS[f].label} (optional)`, p[f], FIELDS[f].date ? 'date' : 'text')).join('')}</div>` : ''}
    ${more ? '<button type="button" class="btn btn-secondary btn-sm" data-less style="margin-bottom:12px;">Take this person off</button>' : ''}</div>`;
}
function buildForm(r) {
  editing = r || null; how = r && r.countOnly ? 'numbers' : 'names'; touched = false;
  const v = r || {};
  // The year goes with the date, unless it was set apart from it on purpose.
  chosen = !!(v.year && v.date && Number(v.date.slice(0, 4)) !== v.year);
  $('formTitle').textContent = r ? (r.countOnly ? 'Change this entry' : `Change: ${r.name}`) : kind === 'departed' ? 'Add a member who died' : `Add a ${KINDS[kind].one}`;
  $('howRow').style.display = r || kind === 'marriage' ? 'none' : '';
  $('removeBtn').style.display = r ? '' : 'none';
  fillForm(v); $('regOverlay').style.display = 'flex'; $('fDate').focus();
}
function fillForm(v) {
  const k = KINDS[kind], numbers = how === 'numbers', y = v.year || year;
  $('dateRow').innerHTML = `<div class="field"><label>${numbers ? `${k.date} (if there was one)` : k.date}<input type="date" id="fDate" value="${esc(v.date || '')}"></label></div>
    <div class="field"><label>Counted in the report for<select id="fYear">${[...new Set([y - 1, y, y + 1, new Date().getFullYear()])].sort().map(x => `<option ${x === y ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>`;
  const people = v.people && v.people.length ? v.people : [v];
  $('peopleRows').innerHTML = numbers ? `<div class="field-row">${[['male', 'Males'], ['female', 'Females'], ['other', 'Not known which']].map(([f, l]) => box(`data-n="${f}"`, l, v[f] || '', 'number')).join('')}</div>` : people.map((p, i) => personRow(p, i > 0)).join('');
  $('extraRows').innerHTML = (numbers ? '' : k.extra.filter(f => !SINGLE.includes(f)).map(f => {
    const F = FIELDS[f];
    return F.tick ? `<label style="display:flex; gap:8px; align-items:center; margin-bottom:14px;"><input type="checkbox" data-x="${f}" style="width:auto;" ${v[f] ? 'checked' : ''}> ${F.label}</label>` : box(`data-x="${f}"`, `${F.label} (optional)`, v[f], F.date ? 'date' : 'text');
  }).join('')) + box('data-x="notes"', 'Notes (optional)', v.notes);
  $('fYear').onchange = () => { chosen = true; };
  $('fDate').onchange = () => { const d = Number($('fDate').value.slice(0, 4)); if (!chosen && d > 1999) { if (![...$('fYear').options].some(o => Number(o.value) === d)) $('fYear').add(new Option(d, d)); $('fYear').value = String(d); } };
  document.querySelectorAll('#how button').forEach(b => { b.classList.toggle('active', b.dataset.how === how); b.setAttribute('aria-pressed', b.dataset.how === how); });
  $('morePeople').style.display = k.many && !editing && !numbers ? '' : 'none';
}
// Everything in the form now, so nothing typed is lost when it is drawn again.
let kept = {};
function typedNow() {
  kept = { ...kept, date: $('fDate').value, year: Number($('fYear').value) };
  $('extraRows').querySelectorAll('[data-x]').forEach(el => { kept[el.dataset.x] = el.type === 'checkbox' ? el.checked : el.value; });
  document.querySelectorAll('[data-n]').forEach(el => { kept[el.dataset.n] = el.value; });
  const rows = [...document.querySelectorAll('.rg-person')];
  if (rows.length) kept.people = rows.map(r => Object.fromEntries([...r.querySelectorAll('[data-p]')].map(el => [el.dataset.p, el.value.trim()])));
  return kept;
}
$('regForm').addEventListener('input', () => { touched = true; });
const formOpen = () => $('regOverlay').style.display !== 'none';
window.pageUnsaved = () => formOpen() && touched;
window.addEventListener('beforeunload', e => { if (window.pageUnsaved() && !window.leaveAsked) { e.preventDefault(); e.returnValue = ''; } });
window.pageCameBack = () => (formOpen() ? null : load());
const close = () => { $('regOverlay').style.display = 'none'; editing = null; kept = {}; touched = false; };
const cancel = async () => { if (!touched || await confirmDialog('What you typed here is not saved and will be lost.', { title: 'Not saved yet', okText: 'Lose it', cancelText: 'Stay here', danger: true })) close(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && formOpen() && !document.querySelector('.app-dialog')) cancel(); });

$('how').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.how !== how) { typedNow(); how = b.dataset.how; fillForm(kept); } };
$('morePeople').onclick = () => { $('peopleRows').insertAdjacentHTML('beforeend', personRow({}, true)); [...document.querySelectorAll('.rg-person [data-p="name"]')].pop().focus(); };
$('peopleRows').onclick = e => { const b = e.target.closest('[data-less]'); if (b) b.closest('.rg-person').remove(); };
$('addBtn').onclick = () => buildForm(null);
$('cancelBtn').onclick = cancel;
$('kinds').onclick = e => { const b = e.target.closest('[data-kind]'); if (b) { kind = b.dataset.kind; paint(); } };
$('yearFilter').onchange = e => { year = Number(e.target.value); load(); };
$('rows').onclick = e => { const b = e.target.closest('[data-edit]'); if (b) buildForm(data.entries.find(r => String(r.id) === b.dataset.edit)); };

$('regForm').onsubmit = async e => {
  e.preventDefault();
  if (busy) return;
  const { people = [], male, female, other, ...rest } = typedNow();
  const body = { kind, ...rest, countOnly: how === 'numbers' };
  if (body.countOnly) Object.assign(body, { male, female, other });
  else {
    // A row left empty is not a person; one with anything in it is.
    const filled = people.filter(p => Object.values(p).some(Boolean));
    if (!filled.length) { toast('Enter the name.', true); return; }
    if (editing) Object.assign(body, filled[0]); else body.people = filled;
  }
  const d = Number(String(body.date).slice(0, 4));
  if (kind !== 'departed' && d && d !== body.year && !await confirmDialog(`The date is in ${d}, but it will be counted in the report for ${body.year}. Is that right?`, { okText: 'Yes, save it' })) return;
  if (editing) body.seen = String(editing.updatedAt || '');
  busy = true; $('saveBtn').disabled = true;
  const send = sure => api(editing ? `/registers/${editing.id}` : '/registers', { method: editing ? 'PUT' : 'POST', body: { ...body, sure } });
  try {
    try { await send(false); } catch (err) {
      if (!(err.data && err.data.twice)) throw err;
      if (!await confirmDialog(`${err.message} Save it all the same?`, { okText: 'Save it' })) return;
      await send(true);
    }
    close(); year = body.year; toast('Saved'); await load();
  } catch (err) { toast(err.status ? err.message : 'No connection. Nothing was saved. What you typed is still here.', true); } finally { busy = false; $('saveBtn').disabled = false; }
};
$('removeBtn').onclick = async () => {
  const r = editing;
  if (!r || !await confirmDialog(`Remove ${r.countOnly ? 'this entry' : r.name} from the register?`, { okText: 'Remove', danger: true })) return;
  try { await api(`/registers/${r.id}?seen=${encodeURIComponent(r.updatedAt || '')}`, { method: 'DELETE' }); close(); toast('Removed'); load(); } catch (e) { toast(e.message, true); }
};

requireAuthAndRenderShell().then(u => {
  if (!u) return;
  const q = new URLSearchParams(location.search);
  if (KINDS[q.get('kind')]) kind = q.get('kind');
  if (Number(q.get('year')) > 2000) year = Number(q.get('year'));
  const may = isElevated(u) || u.role === 'minister' || ['approvals.manage', 'registers.manage'].some(p => (u.permissions || []).includes(p));
  if (!may) { $('rgBody').style.display = 'none'; $('noAccess').style.display = ''; return; }
  load();
});
