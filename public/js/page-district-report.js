// District Report: the congregation's quarterly report and the District's Excel
// (0.5.4). What they are made from, the parts somebody writes, and the documents.
// The server allows only the Session Clerk and administrators (routes/reports.js).
let me, year = null, quarter = null, seq = 0;
let was = null, gathered = {}, typed = false;
const $ = id => document.getElementById(id);
const boxes = () => [...document.querySelectorAll('[data-w]')];

async function load() {
  const mine = ++seq;
  was = null; typed = false;
  $('yearFilter').value = String(year);
  document.querySelectorAll('#quarterToggle button').forEach(b => b.classList.toggle('active', Number(b.dataset.q) === quarter));
  $('makeTitle').textContent = `Quarter ${quarter}, ${year}`;
  const due = new Date(year, quarter * 3, 7);
  $('dueLine').textContent = `Due at the District on ${due.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. The PDF and Word are the congregation's report. The Excel is the District's own workbook, filled in.`;
  boxes().forEach(el => { el.disabled = true; });
  loadHistory();
  try {
    const d = await api(`/reports/congregation/words?year=${year}&quarter=${quarter}`);
    if (mine !== seq) return;
    was = d.words; gathered = d.gathered;
    boxes().forEach(el => { el.value = d.words[el.dataset.w] || ''; el.disabled = false; });
    const STATE = { done: ['Ready', 'badge-done'], part: ['Partly in', 'badge-attention'], none: ['Missing', 'badge-critical'] };
    $('feedRows').innerHTML = d.feeds.map(f => `<tr><td>${esc(f.label)}</td><td><span style="white-space:nowrap" class="badge ${STATE[f.state][1]}">${STATE[f.state][0]}</span></td><td class="sub">${esc(f.detail)}</td><td><a class="btn btn-secondary btn-sm" href="${f.href}">Open</a></td></tr>`).join('');
    document.querySelectorAll('[data-bring]').forEach(paintBring);
  } catch (e) {
    if (mine === seq) $('feedRows').innerHTML = `<tr><td colspan="4" class="sub">This could not be shown: ${esc(e.message)}</td></tr>`;
  }
}

// What each body wrote, to read, and a button that puts it in the box.
function paintBring(host) {
  const list = gathered[host.dataset.bring] || [];
  host.innerHTML = list.length ? `<div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:8px;">
      <button type="button" class="btn btn-secondary btn-sm">Bring in what ${list.length} wrote</button></div>
    <details style="margin-top:8px;"><summary style="cursor:pointer;">Read them first</summary>
    ${list.map(x => `<p style="margin:8px 0; white-space:pre-wrap;"><b>${esc(x.name)}</b>${x.final ? '' : ' <span class="badge badge-attention">not submitted yet</span>'}\n${esc(x.text)}</p>`).join('')}</details>`
    : '<p class="sub" style="margin:6px 0 0;">No committee or group has written anything here for this quarter.</p>';
}
$('drBody').addEventListener('click', e => {
  const btn = e.target.closest('[data-bring] button');
  if (!btn || !was) return;
  const k = btn.closest('[data-bring]').dataset.bring, box = document.querySelector(`[data-w="${k}"]`);
  // Only what is not in the box already, so pressing twice changes nothing.
  const add = (gathered[k] || []).filter(x => !box.value.includes(x.text)).map(x => `${x.name}: ${x.text}`);
  if (!add.length) { toast('All of it is already in the box.'); return; }
  box.value = [box.value.trim(), ...add].filter(Boolean).join('\n');
  box.rows = Math.min(18, Math.max(box.rows, box.value.split('\n').length + 4));
  typed = true;
  toast('Brought in. Edit it, then press Save.');
});
$('drBody').addEventListener('input', () => { typed = true; });
window.pageUnsaved = () => typed;
window.addEventListener('beforeunload', e => { if (typed && !window.leaveAsked) { e.preventDefault(); e.returnValue = ''; } });

async function saveWords(quiet) {
  if (!was) { toast('The report is still loading. Try again in a moment.', true); return false; }
  const words = Object.fromEntries(boxes().map(el => [el.dataset.w, el.value]));
  try {
    const r = await api('/reports/congregation/words', { method: 'PUT', body: { year, quarter, words, was } });
    was = r.words; typed = false;
    if (!quiet) toast('Saved');
    return true;
  } catch (e) { toast(e.message, true); return false; }
}
$('wordsSaveBtn').onclick = () => saveWords(false);

// The document has to say what is on the screen, so unsaved words are saved first.
const ready = async () => !typed || saveWords(true);
$('congPdfBtn').onclick = async () => {
  // Opened before anything is waited for, or a phone blocks the new page.
  const tab = window.open('', '_blank');
  if (!(await ready())) { if (tab) tab.close(); return; }
  const url = `/api/reports/congregation/pdf?year=${year}&quarter=${quarter}`;
  if (tab) tab.location.href = url; else location.href = url;
  setTimeout(loadHistory, 1500);
};
$('congWordBtn').onclick = async () => {
  if (!(await ready())) return;
  window.location.href = `/api/reports/congregation/docx?year=${year}&quarter=${quarter}`;
  setTimeout(loadHistory, 1500);
};
document.getElementById('congExcelBtn').onclick = async () => {
  // Fetched, so a refusal (no template for that year) is a message here, not a bare page.
  try {
    const r = await fetch(`/api/reports/district-excel?year=${year}&quarter=${quarter}`);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The District Excel could not be made. Please try again.');
    const name = ((r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || 'District_Excel.xlsx';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    loadHistory();
  } catch (e) { toast(e.message, true); }
};

async function loadHistory() {
  const list = (await api('/reports/history').catch(() => [])).filter(r => r.entityType === 'congregation' && Number(r.year) === year && Number(r.quarter) === quarter);
  document.getElementById('historyRows').innerHTML = list.map(r => `<tr>
    <td>${r.filename.endsWith('.xlsx') ? 'District Excel' : 'Congregational report'}, Q${r.quarter} ${r.year}</td>
    <td class="mono">v${r.version}</td>
    <td>${esc(r.generatedBy)}</td>
    <td>${fmtDate(r.generatedAt)}</td>
    <td class="mono">${r.filename.endsWith('.pdf') ? 'PDF' : r.filename.endsWith('.xlsx') ? 'Excel' : 'Word'}</td>
    <td><a class="btn btn-secondary btn-sm" href="/api/reports/download/${r.id}" ${r.filename.endsWith('.pdf') ? 'target="_blank"' : ''}>${r.filename.endsWith('.pdf') ? 'View' : 'Download'}</a></td>
  </tr>`).join('') || '<tr><td colspan="6" class="sub">No reports generated yet.</td></tr>';
}

const leave = async () => !typed || confirmDialog('You have typed something that is not saved. Leave it?', { okText: 'Leave it' });
document.querySelectorAll('#quarterToggle button').forEach(b => { b.onclick = async () => { if (await leave()) { quarter = Number(b.dataset.q); load(); } }; });
$('yearFilter').onchange = async e => { const y = Number(e.target.value); if (await leave()) { year = y; load(); } else e.target.value = String(year); };

requireAuthAndRenderShell().then(async u => {
  if (!u) return;
  me = u;
  if (!isElevated(me) && !(me.permissions || []).includes('approvals.manage')) { $('drBody').style.display = 'none'; $('noAccess').style.display = ''; return; }
  const yearRows = await api('/setup/years').catch(() => []);
  ({ year, quarter } = ReportFigures.reportPeriod(new Date(), yearRows.map(y => y.year), (yearRows.find(y => y.active) || {}).year));
  $('yearFilter').innerHTML = (yearRows.length ? yearRows : [{ year }]).map(y => `<option value="${y.year}">${y.year}</option>`).join('');
  load();
});
