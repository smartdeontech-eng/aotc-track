// The Session Clerk's annual report (0.5.8, routes/clerkReport.js). Each part is
// written by the app where it can be, and is the Clerk's own once it is changed.
const $ = id => document.getElementById(id);
let d = null, year = null, edition = 'district', show = 'all', seq = 0;
let typed = {}, outs = {}, figs = {}, due = null, figYear = null, clash = [], running = null;  // changed and not saved yet
const open = new Set();
const dirty = () => Object.keys(typed).length + Object.keys(outs).length + Object.keys(figs).length + (due === null ? 0 : 1) > 0;
const mine = () => d.parts.filter(p => !p.in || p.in.includes(edition));
const textOf = p => (typed[p.key] === undefined ? p.text : typed[p.key] === null ? p.app : typed[p.key]);
const ownOf = p => (typed[p.key] === undefined ? p.own : typed[p.key] !== null);
const outOf = p => (outs[p.key] === undefined ? p.leftOut : outs[p.key]);
const emptyOf = p => (p.figures ? p.empty : !String(textOf(p)).trim());
// Gone by itself when there is nothing to say (who has not sent a report, Presbyters who died).
const waits = p => emptyOf(p) && !p.optional && !outOf(p);
window.pageUnsaved = () => dirty();
window.addEventListener('beforeunload', e => { if (dirty() && !window.leaveAsked) { e.preventDefault(); e.returnValue = ''; } });
const forget = () => { typed = {}; outs = {}; figs = {}; due = null; clash = []; };
window.pageCameBack = async () => { if (d && !dirty()) { const at = seq, r = await api(`/clerk-report?year=${year}`); if (at === seq && !dirty()) { d = r; paint(); loadHistory(); } } };

async function load() {
  const at = ++seq; d = null; forget(); figYear = year;
  $('parts').innerHTML = '<p class="sub">Loading…</p>';
  try {
    const r = await api(`/clerk-report?year=${year}`);
    if (at !== seq) return;
    d = r; paint(); loadHistory();
  } catch (e) { if (at === seq) $('parts').innerHTML = `<div class="card"><p class="sub">This could not be opened: ${esc(e.message)}</p></div>`; }
}

function badge(p) {
  if (clash.includes(p.key)) return ['Changed by two people', 'badge-critical'];
  if (outOf(p)) return ['Left out', ''];
  if (emptyOf(p)) return p.optional ? [p.body ? 'No report yet' : 'Nothing to say', ''] : [p.figures ? 'Figures missing' : 'To be written', 'badge-attention'];
  if (p.figures) return ['Figures', 'badge-done'];
  if (ownOf(p)) return p.moved && typed[p.key] === undefined ? ['App has newer figures', 'badge-progress'] : ['Yours', 'badge-done'];
  return ['From the app', 'badge-done'];
}
function paintTop() {
  const list = mine(), todo = list.filter(waits), counted = list.filter(p => !outOf(p) && !(p.optional && emptyOf(p)));
  $('makeTitle').textContent = `${edition === 'district' ? 'For the District' : 'For the Conference brochure'}, ${year}`;
  $('stateLine').textContent = todo.length ? `${counted.length - todo.length} of ${counted.length} parts are ready. A part still to be written says so in the document.` : 'Every part is ready. Read it through before it goes.';
  document.querySelectorAll('#editions button').forEach(b => { b.classList.toggle('active', b.dataset.e === edition); b.setAttribute('aria-pressed', b.dataset.e === edition); });
  $('dueRow').style.display = edition === 'district' ? 'flex' : 'none';
  $('sentBtn').style.display = edition === 'district' ? '' : 'none';
  $('sentBtn').textContent = d.sentAt ? 'Undo: not sent yet' : 'Mark as sent to the District';
  const day = due === null ? d.due : due; if (document.activeElement !== $('dueDay')) $('dueDay').value = day || '';
  let words = '';
  if (d.sentAt) words = `Sent, marked by ${d.sentBy || 'the Session Clerk'} on ${fmtDate(d.sentAt)}.`;
  else if (day) { const n = Math.round((new Date(`${day}T12:00`) - new Date().setHours(12, 0, 0, 0)) / 86400000); words = n > 1 ? `${n} days left` : n === 1 ? 'Tomorrow' : n === 0 ? 'Today' : `${-n} day${n === -1 ? '' : 's'} ago`; }
  $('dueText').textContent = words;
  const filters = [['all', 'All parts', list.length], ['todo', 'Still to write', todo.length]];
  $('show').innerHTML = filters.map(([k, l, n]) => `<button type="button" class="chip ${show === k ? 'active' : ''}" data-show="${k}" aria-pressed="${show === k}">${l} ${n}</button>`).join('');
  $('saveBar').classList.toggle('on', dirty());
}
function paintLate() {
  const late = d.parts.filter(p => p.body && p.status !== 'submitted');
  $('lateCard').innerHTML = late.length ? `<div class="section-title"><h3>Annual reports not in yet: ${late.length}</h3></div>
    <p class="sub" style="margin:0 0 8px;">What these have entered so far is used. The District copy says whose report had not come.</p>
    <p style="margin:0 0 10px;">${late.map(p => esc(p.title) + (p.status === 'returned' ? ' (sent back)' : '')).join(', ')}</p><a class="btn btn-secondary btn-sm" href="/annual-reports.html">Open Annual Reports</a>`
    : '<div class="section-title"><h3>Every annual report is in</h3></div>';
}
// A group's total, worked out as the server will: one of male and female alone is
// no total, unless the app has the total and the other follows from it.
function totalOf(k) {
  const s = d.stats[figYear], set = figs[figYear] || {}, no = v => v === undefined || v === null || v === '', T = s.values[`${k}T`];
  const [m, f] = ['M', 'F'].map(x => (set[k + x] === undefined ? s.values[k + x] : set[k + x]));
  return !no(m) && !no(f) ? Number(m) + Number(f) : no(T) ? '' : T;
}
const REG = { marriage: 'Marriages', naming: 'Naming ceremonies', convert: 'New converts', baptism: 'Baptisms', confirmation: 'Confirmations', departed: 'Faithful departed' };
function figures() {
  const s = d.stats[figYear], set = figs[figYear] || {}, val = f => { const v = set[f] !== undefined ? set[f] : s.values[f]; return v === undefined || v === null ? '' : v; };
  const box = (f, label) => `<input type="number" min="0" inputmode="numeric" data-fig="${f}" value="${val(f)}" aria-label="${esc(label)}">`;
  const n = s.notes || {}, said = [];
  if (n.members) said.push(`Membership is from Quarter ${n.members.quarter}${n.members.typed ? ', as typed in the District workbook' : ''}.`);
  if (d.cats.some(([k]) => s.values[`${k}T`] !== undefined && s.values[`${k}M`] === undefined)) said.push('Some groups have only a total. Put in the males and females.');
  if (n.attendance) said.push(`Average attendance is from ${n.attendance.days} service days${n.attendance.typed ? `, ${n.attendance.typed} of them from the District workbook` : ''}.`);
  if (s.gaps.length && Number(figYear) === Number(year)) said.push(`Still missing: ${s.gaps.join('; ')}.`);
  if (Number(figYear) < 2026 && Number(figYear) > 2023) said.push('The attendance is the District Excel’s. Last year’s written report gave a higher figure for adults.');
  if (Number(figYear) < 2024) said.push('The attendance is left out. It was counted another way and would not compare.');
  return `<div class="basis-toggle" id="figYears" style="margin-bottom:12px;">${Object.keys(d.stats).map(y => `<button type="button" data-fy="${y}" class="${Number(y) === Number(figYear) ? 'active' : ''}">${y}</button>`).join('')}</div>
    <p class="sub" style="margin:0 0 12px;">${said.join(' ')} Type over a figure to correct it. Clear it and press Save to go back to the app's own.</p>
    <div class="cr-fig"><span></span><b>Male</b><b>Female</b><b>Total</b>${d.cats.map(([k, l]) => `<span>${esc(l)}</span>${box(`${k}M`, `${l}, male`)}${box(`${k}F`, `${l}, female`)}<span data-tot="${k}">${totalOf(k)}</span>`).join('')}
      <span>Communicants</span>${box('communicants', 'Communicants')}<span></span><span></span><span>Non-communicants</span>${box('nonCommunicants', 'Non-communicants')}<span></span><span></span>
      <span>Average attendance, Children's Service</span>${box('attCs', 'Average attendance, children')}<span></span><span></span><span>Average attendance, Junior Youth</span>${box('attJy', 'Average attendance, Junior Youth')}<span></span><span></span><span>Average attendance, Adult service</span>${box('attAdult', 'Average attendance, adults')}<span></span><span></span></div>`;
}
function acts(p) {
  const g = p.gather ? d.gathered[p.key] || [] : [], now = String(textOf(p));
  return `${ownOf(p) && !p.figures && now !== p.app && (p.app || p.own) ? `<button type="button" class="btn btn-secondary btn-sm" data-act="app">${p.app ? 'Use the app’s words' : 'Clear'}</button>` : ''}
      ${p.moved && typed[p.key] === undefined ? '<button type="button" class="btn btn-secondary btn-sm" data-act="keep">Keep mine</button>' : ''}
      ${emptyOf(p) && p.start ? `<button type="button" class="btn btn-secondary btn-sm" data-act="start">${p.start.from ? `Start from ${p.start.from}` : 'Use the usual wording'}</button>` : ''}
      ${g.length ? `<button type="button" class="btn btn-secondary btn-sm" data-act="bring">Bring in what the committees and groups wrote</button>` : ''}
      ${p.register ? `<a class="btn btn-secondary btn-sm" href="/registers.html?kind=${p.register}&year=${year}">${REG[p.register]} register</a>` : ''}
      <label style="display:flex; gap:6px; align-items:center; margin:0; font-weight:400;"><input type="checkbox" data-act="out" style="width:auto;" ${outOf(p) ? 'checked' : ''}> Leave this part out</label>
`;
}
function inside(p) {
  const g = p.gather ? d.gathered[p.key] || [] : [];
  const note = p.figures ? '' : p.hint || (p.people ? 'One person on each line: Name, Position. If the name itself has a comma: Name | Position' : p.names ? 'One name on each line' : '');
  const rows = Math.min(20, Math.max(p.one ? 1 : 3, String(textOf(p)).split('\n').reduce((a, l) => a + 1 + Math.floor(l.length / 95), 1)));
  return `${p.figures ? figures() : `${note ? `<p class="sub" style="margin:0 0 6px;">${esc(note)}</p>` : ''}<textarea data-text="${esc(p.key)}" rows="${rows}" aria-label="${esc(p.title)}">${esc(textOf(p))}</textarea>`}
    <div class="cr-acts">${acts(p)}</div>
    ${clash.includes(p.key) ? `<p class="cr-app"><b>Somebody else has changed this part since you opened it.</b> ${p.figures ? 'The figures of theirs are saved. Yours are in the boxes: press Save again to put yours in their place.' : `Yours is in the box. Press Save again to keep yours. Theirs says:\n\n${esc(p.text)}`}</p>` : ''}
    ${ownOf(p) && p.app && p.app !== textOf(p) ? `<details style="margin-top:10px;" ${p.moved ? 'open' : ''}><summary class="sub" style="cursor:pointer;">${p.moved ? 'The app’s figures have changed since you wrote this. It now says:' : 'What the app says'}</summary><div class="cr-app">${esc(p.app)}</div></details>` : ''}
    ${g.length ? `<details style="margin-top:10px;"><summary class="sub" style="cursor:pointer;">Read what ${new Set(g.map(x => x.name)).size} wrote</summary>${g.map(x => `<div class="cr-app"><b>${esc(x.name)}</b> <span class="sub">${esc(x.from)}${x.final ? '' : ', not submitted'}</span>\n${esc(x.text)}</div>`).join('')}</details>` : ''}`;
}
const peek = p => (p.figures ? '' : String(textOf(p)).replace(/\s+/g, ' ').slice(0, 140));
function paintParts() {
  let group = '', html = '';
  mine().filter(p => show !== 'todo' || waits(p) || open.has(p.key)).forEach(p => {
    const g = p.body ? (p.type === 'group' ? 'Groups (they send the District their own reports, so they are left out unless you put them in)' : 'Update on committee activities') : p.group || (p.h === 1 ? '' : group);
    if (g && g !== group) html += `<div class="cr-group">${esc(g)}</div>`;
    else if (!g && group) html += '<div class="cr-group"></div>';
    group = g;
    const [word, cls] = badge(p);
    html += `<details class="cr-part" data-part="${esc(p.key)}" ${open.has(p.key) ? 'open' : ''}><summary><b>${esc(p.title)}</b><span class="peek">${esc(peek(p))}</span><span class="badge ${cls}">${word}</span></summary><div class="cr-in">${open.has(p.key) ? inside(p) : ''}</div></details>`;
  });
  $('parts').innerHTML = html || '<div class="card"><p class="sub">Nothing left to write.</p></div>';
}
function paint() { paintTop(); paintLate(); paintParts(); }
// One part only, so the box being typed in is never rebuilt under the person.
function repaint(p, whole) {
  const el = document.querySelector(`[data-part="${CSS.escape(p.key)}"]`); if (!el) return;
  const [word, cls] = badge(p), b = el.querySelector('summary .badge'); b.className = `badge ${cls}`; b.textContent = word;
  el.querySelector('.peek').textContent = peek(p);
  // Only the buttons while somebody is typing; what has the cursor keeps it.
  if (!whole && open.has(p.key) && !el.querySelector('.cr-acts').contains(document.activeElement)) el.querySelector('.cr-acts').innerHTML = acts(p);
  if (whole) el.querySelector('.cr-in').innerHTML = open.has(p.key) ? inside(p) : '';
  paintTop();
}
const partAt = el => d.parts.find(p => p.key === el.closest('[data-part]').dataset.part);
function setText(p, v) {
  // Back to what is saved: nothing to save.
  if (v === (p.own ? p.text : null) || (!p.own && v === p.app)) delete typed[p.key]; else typed[p.key] = v;
}
$('parts').addEventListener('toggle', e => {
  const el = e.target; if (!el.matches || !el.matches('.cr-part') || !d) return;
  const p = partAt(el), was = open.has(p.key);
  if (el.open === was) return;
  if (el.open) { open.add(p.key); el.querySelector('.cr-in').innerHTML = inside(p); } else open.delete(p.key);
}, true);
$('parts').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.text !== undefined) { const p = partAt(t); setText(p, t.value); repaint(p, false); }
  if (t.dataset.fig) { const s = (figs[figYear] = figs[figYear] || {}); s[t.dataset.fig] = t.value === '' ? null : t.value;
    const was = d.stats[figYear].values[t.dataset.fig]; if (String(was === undefined || was === null ? '' : was) === t.value) { delete s[t.dataset.fig]; if (!Object.keys(s).length) delete figs[figYear]; }
    document.querySelectorAll('[data-tot]').forEach(el => { el.textContent = totalOf(el.dataset.tot); }); paintTop(); }
});
$('parts').addEventListener('click', async e => {
  const y = e.target.closest('[data-fy]');
  if (y) { figYear = Number(y.dataset.fy); repaint(partAt(y), true); return; }
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const p = partAt(b);
  const act = b.dataset.act, now = String(textOf(p));
  if (act === 'app' || act === 'start') {
    if (now.trim() && now !== p.app && !await confirmDialog('What is written in this part now will be replaced.', { title: p.title, okText: 'Replace it', cancelText: 'Keep it', danger: true })) return;
    if (act === 'start') setText(p, p.start.text); else if (p.own) typed[p.key] = null; else delete typed[p.key];
  }
  if (act === 'keep') typed[p.key] = p.text;
  if (act === 'bring') {
    // By name: what is already brought in may have been shortened since.
    const add = [...new Set(d.gathered[p.key].map(x => x.name))].filter(name => !now.split('\n').some(l => l.trim() === `* ${name}`))
      .map(name => `* ${name}\n${d.gathered[p.key].filter(x => x.name === name).map(x => x.text).join('\n')}`);
    if (!add.length) { toast('Each of them is already there.'); return; }
    setText(p, [now.trim(), ...add].filter(Boolean).join('\n\n')); toast('Brought in. Shorten it, then press Save.');
  }
  repaint(p, true);
  const box = document.querySelector(`[data-text="${CSS.escape(p.key)}"]`); if (box) box.focus({ preventScroll: true });
});
$('parts').addEventListener('change', e => { if (e.target.dataset.act === 'out') { const p = partAt(e.target); if (e.target.checked === p.leftOut) delete outs[p.key]; else outs[p.key] = e.target.checked; repaint(p, false); } });
$('show').onclick = e => { const b = e.target.closest('[data-show]'); if (b) { show = b.dataset.show; open.clear(); paintTop(); paintParts(); $('show').querySelector('.active').focus({ preventScroll: true }); } };
$('dueDay').onchange = e => { due = e.target.value === (d.due || '') ? null : e.target.value; paintTop(); };

// Answers true when everything typed is in. A second press waits for the first.
async function save(quiet) {
  if (running) await running;
  if (!d) return false;
  if (!dirty()) return true;
  running = send(quiet);
  try { return await running; } finally { running = null; }
}
async function send(quiet) {
  $('saveBtn').disabled = true;
  const sent = { typed: { ...typed }, outs: { ...outs }, figs: JSON.parse(JSON.stringify(figs)), due }, at = seq;
  const part = k => d.parts.find(p => p.key === k), pick = f => Object.fromEntries(Object.keys(sent.typed).map(k => [k, f(part(k))]));
  const statsWas = Object.fromEntries(Object.entries(sent.figs).map(([y, s]) => [y, Object.fromEntries(Object.keys(s).map(f => [f, d.stats[y].mine[f] === undefined ? null : d.stats[y].mine[f]]))]));
  try {
    const r = await api('/clerk-report', { method: 'PUT', body: { year, text: sent.typed, was: pick(p => (p.own ? p.text : null)), basis: pick(p => p.app), out: sent.outs, stats: sent.figs, statsWas, ...(due === null ? {} : { due, dueWas: d.due }) } });
    if (at !== seq) return false;
    clash = r.clash || [];
    // What was typed while it was saving stays typed, and so does what was not taken.
    Object.keys(sent.typed).forEach(k => { if (typed[k] === sent.typed[k] && !clash.includes(k)) delete typed[k]; });
    Object.keys(sent.outs).forEach(k => { if (outs[k] === sent.outs[k]) delete outs[k]; });
    Object.entries(sent.figs).forEach(([y, s]) => { Object.keys(s).forEach(f => { if (figs[y] && figs[y][f] === s[f] && String(r.stats[y].mine[f] === undefined ? '' : r.stats[y].mine[f]) === String(s[f] === null ? '' : Number(s[f]))) delete figs[y][f]; }); if (figs[y] && !Object.keys(figs[y]).length) delete figs[y]; });
    if (due === sent.due && !clash.includes('due')) due = null;
    d = r;
    clash.forEach(k => { if (d.parts.some(p => p.key === k)) open.add(k); });
    const el = document.activeElement, q = el && el.dataset && (el.dataset.text !== undefined ? `[data-text="${CSS.escape(el.dataset.text)}"]` : el.dataset.fig ? `[data-fig="${el.dataset.fig}"]` : ''), held = q && { s: el.selectionStart, e: el.selectionEnd, y: el.scrollTop };
    paint();
    const again = q && document.querySelector(q);
    if (again) { again.focus({ preventScroll: true }); if (held.s !== null && held.s !== undefined) again.setSelectionRange(held.s, held.e); again.scrollTop = held.y; }
    if (clash.length) {
      const names = clash.map(k => (k === 'due' ? 'the due date' : (d.parts.find(p => p.key === k) || {}).title)).filter(Boolean);
      toast(`Somebody else has changed ${names.join(', ')} too. Look at ${names.length > 1 ? 'those parts' : 'that part'} before you save again.`, true);
      return false;
    }
    if (!quiet) toast('Saved');
    return true;
  } catch (e) { toast(e.status ? e.message : 'No connection. Nothing was saved. What you typed is still here.', true); return false; } finally { $('saveBtn').disabled = false; }
}
$('saveBtn').onclick = () => save(false);
const url = kind => `/api/clerk-report/${kind}?year=${year}&edition=${edition}`;
$('pdfBtn').onclick = async () => {
  if (!d) return;
  // Opened before anything is waited for, or a phone blocks the new page.
  const tab = window.open('', '_blank');
  if (!(await save(true))) { if (tab) tab.close(); return; }
  if (tab) tab.location.href = url('pdf'); else location.href = url('pdf');
  setTimeout(loadHistory, 2500);
};
$('wordBtn').onclick = async () => {
  if (!d || !(await save(true))) return;
  // Fetched, so a refusal is a message here and not a bare page.
  try {
    const r = await fetch(url('docx'));
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The Word document could not be made. Please try again.');
    const name = ((r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || 'Annual_Report.docx', a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    loadHistory();
  } catch (e) { toast(e.message, true); }
};
$('sentBtn').onclick = async () => {
  if (!d || !(await save(true))) return;
  const on = !d.sentAt, left = d.parts.filter(p => (!p.in || p.in.includes('district')) && waits(p)).length;
  if (!await confirmDialog(on ? `Mark the ${year} report as sent to the District?${left ? ` ${left} part${left === 1 ? ' is' : 's are'} still to be written.` : ''} The reminder on Home goes away.` : 'Take back the mark that it was sent?', { okText: on ? 'Mark as sent' : 'Take it back' })) return;
  try { Object.assign(d, await api('/clerk-report/sent', { method: 'POST', body: { year, sent: on } })); paintTop(); } catch (e) { toast(e.message, true); }
};
async function loadHistory() {
  const y = year, list = (await api('/reports/history').catch(() => [])).filter(r => r.entityType === 'clerk' && Number(r.year) === y);
  if (y !== year) return;
  $('historyRows').innerHTML = list.map(r => `<tr><td>${esc(r.entityName)}</td><td class="mono">v${r.version}</td><td>${esc(r.generatedBy)}</td><td>${fmtDate(r.generatedAt)}</td><td class="mono">${r.filename.endsWith('.pdf') ? 'PDF' : 'Word'}</td>
    <td><a class="btn btn-secondary btn-sm" href="/api/reports/download/${r.id}" ${r.filename.endsWith('.pdf') ? 'target="_blank"' : ''}>${r.filename.endsWith('.pdf') ? 'View' : 'Download'}</a></td></tr>`).join('') || '<tr><td colspan="6" class="sub">None made yet.</td></tr>';
}
// So a refresh, or coming back, opens the same one.
const remember = () => history.replaceState(history.state, '', `${location.pathname}?year=${year}${edition === 'conference' ? '&edition=conference' : ''}`);
// What is typed belongs to both copies, so changing between them asks nothing.
document.querySelectorAll('#editions button').forEach(b => { b.onclick = () => { edition = b.dataset.e; remember(); if (d) { paintTop(); paintParts(); } }; });
$('yearFilter').onchange = async e => { const y = Number(e.target.value); if (!dirty() || await confirmDialog('What you typed is not saved and will be lost.', { title: 'Not saved yet', okText: 'Lose it', cancelText: 'Stay here', danger: true })) { year = y; remember(); open.clear(); load(); } else e.target.value = String(year); };

requireAuthAndRenderShell().then(async u => {
  if (!u) return;
  if (!isElevated(u) && !(u.permissions || []).includes('approvals.manage')) { $('crBody').style.display = 'none'; $('noAccess').style.display = ''; return; }
  const q = new URLSearchParams(location.search), rows = await api('/setup/years').catch(() => []);
  year = Number(q.get('year')) || ReportFigures.reportPeriod(new Date(), rows.map(y => y.year), (rows.find(y => y.active) || {}).year).year;
  if (q.get('edition') === 'conference') edition = 'conference';
  const ys = [...new Set([year, ...rows.map(y => Number(y.year))])].filter(y => y >= 2025).sort((a, b) => b - a);
  $('yearFilter').innerHTML = ys.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('');
  load();
});
