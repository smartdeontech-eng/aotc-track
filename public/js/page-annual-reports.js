// Annual Reports: each committee's and group's report for the Congregational
// Conference (0.5.4). Written, submitted and printed here; due with the fourth
// quarter's report. It was a card at the foot of Reports until 30 Dec 2026.
let me, committees = [], groups = [];
let year = null;
let currentEntity = null;
let loadSeq = 0;
let submission = null, typed = false;
let board = null;
const qs = () => `?year=${year}${currentEntity ? `&entityType=${currentEntity.type}&entityId=${currentEntity.id}` : ''}`;

// Who may do what. Must match routes/reports.js: read all = canViewAll(), print
// = reports.generate, write and submit = entry.manage for their own body, or
// anyone's for an administrator, the Session Clerk or congregation.manage.
const may = p => isElevated(me) || (me.permissions || []).includes(p);
const seesAll = () => may('congregation.view') || may('approvals.manage');
const canReopen = () => may('approvals.manage');
function canEditBody() {
  if (!currentEntity || !may('entry.manage')) return false;
  const own = me.entity && me.entity.type === currentEntity.type && Number(me.entity.id) === Number(currentEntity.id);
  return own || may('approvals.manage') || (me.permissions || []).includes('congregation.manage');
}
const isIn = () => !!submission && submission.status === 'submitted';
const canWrite = () => canEditBody() && !isIn();
const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function paintRights() {
  const show = (id, on) => { document.getElementById(id).style.display = on ? '' : 'none'; };
  show('confPdfBtn', !!currentEntity && may('reports.generate'));
  show('confSaveBtn', canWrite());
  show('confSubmitBtn', canWrite() && !!notesFor);
  document.getElementById('confSubmitBtn').textContent = submission ? 'Submit again' : 'Submit annual report';
  document.querySelectorAll('#cfPreamble, #cfAchievements, #cfChallenges, #cfFocus, #cfGoals textarea').forEach(el => { el.disabled = !canWrite(); });
  const due = ReportFigures.dueDate(year, 4), late = new Date() > due;
  const el = document.getElementById('confState');
  if (!notesFor) { el.innerHTML = ''; return; }
  el.innerHTML = isIn()
    ? `<span class="badge badge-done">Submitted</span> <span class="sub">by ${esc(submission.resubmittedBy || submission.submittedBy || '')} on ${esc(day(submission.resubmittedAt || submission.submittedAt))}.</span>`
      + (!canEditBody() || canReopen() ? '' : ` ${reopenButtonHtml('conference', { year, entityType: currentEntity.type, entityId: currentEntity.id }, 'Ask to reopen')}`)
    : submission
      ? `<span class="badge badge-attention">Reopened</span> <span class="sub">by ${esc(submission.reopenedBy || '')}. Submit it again when it is corrected.</span>`
      : `<span class="badge ${late ? 'badge-critical' : 'badge-attention'}">Not submitted</span> <span class="sub">${late ? 'It was due' : 'Due'} ${esc(day(due))}, with the fourth quarter report.</span>`;
}
document.getElementById('confCard').addEventListener('input', () => { typed = true; });
window.pageUnsaved = () => typed;
window.addEventListener('beforeunload', e => { if (typed && !window.leaveAsked) { e.preventDefault(); e.returnValue = ''; } });

async function load() {
  loadSeq += 1;
  document.getElementById('yearFilter').value = String(year);
  const rec = currentEntity && (currentEntity.type === 'committee' ? committees : groups).find(x => Number(x.id) === Number(currentEntity.id));
  document.getElementById('confTitle').textContent = `${rec ? `${rec.name}, annual` : 'Annual'} report ${year}`;
  paintRights();
  loadConference();
  loadBoard();
  loadHistory();
}

async function loadHistory() {
  const list = (await api('/reports/history').catch(() => [])).filter(r => !r.quarter && r.entityType !== 'clerk' && Number(r.year) === year && (seesAll() || (currentEntity && r.entityType === currentEntity.type && Number(r.entityId) === Number(currentEntity.id))));
  document.getElementById('historyRows').innerHTML = list.map(r => `<tr>
    <td>${esc(r.entityName)} ${r.year}${r.submittedAtGeneration === undefined ? '' : r.submittedAtGeneration ? ' <span class="badge badge-done">final</span>' : ' <span class="badge badge-progress">draft</span>'}</td>
    <td class="mono">v${r.version}</td>
    <td>${esc(r.generatedBy)}</td>
    <td>${fmtDate(r.generatedAt)}</td>
    <td class="mono">${r.filename.endsWith('.pdf') ? 'PDF' : r.filename.endsWith('.xlsx') ? 'Excel' : 'Word'}</td>
    <td><a class="btn btn-secondary btn-sm" href="/api/reports/download/${r.id}" ${r.filename.endsWith('.pdf') ? 'target="_blank"' : ''}>${r.filename.endsWith('.pdf') ? 'View' : 'Download'}</a></td>
  </tr>`).join('') || '<tr><td colspan="6" class="sub">No reports generated yet.</td></tr>';
}

// Whose notes, for which year, are in the boxes: Save writes to exactly that,
// never to a committee or year picked since and still loading.
let notesFor = null;
async function loadConference() {
  const card = document.getElementById('confCard');
  if (!currentEntity) { card.style.display = 'none'; return; }
  card.style.display = '';
  const seq = loadSeq;
  notesFor = null; submission = null; typed = false;
  paintRights();
  try {
    const [notes, goals] = await Promise.all([
      api('/reports/conference-notes' + qs()),
      api(`/setup/goals?year=${year}`),
    ]);
    if (seq !== loadSeq) return;
    submission = notes.submission || null;
    notesFor = { year, entityType: currentEntity.type, entityId: currentEntity.id };
    // goals for current entity
    let entGoals = goals;
    if (seesAll()) {
      const list = currentEntity.type === 'committee' ? committees : groups;
      const rec = list.find(x => x.id === Number(currentEntity.id));
      entGoals = goals.filter(g => rec && g.ownerCode === rec.code);
    }
    document.getElementById('cfPreamble').value = notes.preamble || '';
    document.getElementById('cfAchievements').value = notes.achievements || '';
    document.getElementById('cfChallenges').value = notes.challenges || '';
    document.getElementById('cfFocus').value = notes.emergingFocus || '';
    const gn = notes.goalNotes || {};
    document.getElementById('cfUnplaced').innerHTML = unplacedNotes(notes.unplaced);
    document.getElementById('cfGoals').innerHTML = entGoals.map(g => `
      <div style="border:1px solid var(--rule); border-radius:8px; padding:10px 12px; margin-bottom:10px;">
        <p style="margin:0 0 6px;"><b class="mono">${esc(g.code)}</b> <span class="sub">${esc(g.description.slice(0, 90))}</span></p>
        <div class="field"><label>Performance narrative</label><textarea data-gperf="${g.id}" rows="2"${canWrite() ? '' : ' disabled'}>${esc((gn[g.id] || {}).performance || '')}</textarea></div>
        <div class="field"><label>Way forward</label><textarea data-gway="${g.id}" rows="1"${canWrite() ? '' : ' disabled'}>${esc((gn[g.id] || {}).wayForward || '')}</textarea></div>
      </div>`).join('') || `<p class="sub">No goals for ${year}.</p>`;
    paintRights();
  } catch (e) {
    if (seq === loadSeq) document.getElementById('cfGoals').innerHTML = `<p class="sub">The annual report could not be shown: ${esc(e.message)}</p>`;
  }
}
// Notes the Session Clerk saved before 0.4.57 lost the name of their committee.
function unplacedNotes(n) {
  const lines = n ? [n.preamble, n.achievements, n.challenges, n.emergingFocus,
    ...Object.values(n.goalNotes || {}).flatMap(g => [g && g.performance, g && g.wayForward])].filter(Boolean) : [];
  return lines.length ? `<details style="margin-bottom:12px;"><summary>Notes saved earlier without a committee (${fmtDate(n.updatedAt || n.createdAt)})</summary>
    <p class="sub">An earlier fault did not record which committee these are for. If you recognise them, copy them into that committee's notes below.</p>
    ${lines.map(t => `<p style="white-space:pre-wrap;">${esc(t)}</p>`).join('')}</details>` : '';
}
async function saveNotes(quiet) {
  if (!notesFor) { toast('The report is still loading. Try again in a moment.', true); return false; }
  const goalNotes = {};
  document.querySelectorAll('[data-gperf]').forEach(el => {
    const id = el.dataset.gperf;
    goalNotes[id] = goalNotes[id] || {};
    goalNotes[id].performance = el.value.trim();
  });
  document.querySelectorAll('[data-gway]').forEach(el => {
    const id = el.dataset.gway;
    goalNotes[id] = goalNotes[id] || {};
    goalNotes[id].wayForward = el.value.trim();
  });
  try {
    await api('/reports/conference-notes', { method: 'PUT', body: {
      preamble: document.getElementById('cfPreamble').value,
      achievements: document.getElementById('cfAchievements').value,
      challenges: document.getElementById('cfChallenges').value,
      emergingFocus: document.getElementById('cfFocus').value,
      goalNotes,
      ...notesFor,
    } });
    typed = false;
    if (!quiet) toast('Annual report saved');
    return true;
  } catch (e) { toast(e.message, true); return false; }
}
document.getElementById('confSaveBtn').onclick = () => saveNotes(false);

// ---- Handing it in ----
document.getElementById('confSubmitBtn').onclick = async () => {
  if (!notesFor) return;
  const target = { ...notesFor };
  const name = document.getElementById('confTitle').textContent;
  if (!(await confirmDialog(`Submit "${name}"? It locks when it is submitted. To change it afterwards, ask the Session Clerk to reopen it.`, { okText: 'Submit' }))) return;
  if (!(await saveNotes(true))) return;
  try {
    await api('/reports/conference/submit', { method: 'POST', body: target });
    toast('Annual report submitted');
    load();
  } catch (e) { toast(e.message, true); }
};
document.getElementById('confPdfBtn').onclick = () => {
  window.open('/api/reports/conference/pdf' + qs(), '_blank');
  setTimeout(loadHistory, 1500);
};


// ---- Who has submitted (congregation-wide accounts only) ----
const STATE = { outstanding: ['Not submitted', 'badge-bright-no'], reopened: ['Reopened', 'badge-bright-warn'], submitted: ['Submitted', 'badge-bright-ok'] };
async function loadBoard() {
  const host = document.getElementById('boardCard'), seq = loadSeq;
  if (!seesAll()) { host.innerHTML = ''; return; }
  try { board = await api(`/entry/submission-board?quarter=4&year=${year}`); } catch (e) { host.innerHTML = ''; return; }
  if (seq !== loadSeq) return;
  const badge = s => `<span style="white-space:nowrap" class="badge ${STATE[s][1]}">${STATE[s][0]}</span>`;
  const order = { outstanding: 0, reopened: 1, submitted: 2 };
  const rows = board.rows.slice().sort((a, b) => order[a.annual.status] - order[b.annual.status]);
  const left = board.daysLeft;
  host.innerHTML = `<div class="card" style="margin-bottom:20px;">
    <div class="section-title"><h3>${board.annualSubmitted} of ${board.total} annual reports in, ${board.year}</h3></div>
    <p class="sub" style="margin:0 0 10px;">${left < 0 ? `The deadline passed ${-left} day${left === -1 ? '' : 's'} ago.` : `${left} day${left === 1 ? '' : 's'} left. The fourth quarter report is due the same day.`} Fourth quarter reports in: ${board.submitted} of ${board.total}.</p>
    <details${board.annualSubmitted < board.total ? ' open' : ''}><summary style="cursor:pointer; margin-bottom:8px;">Committees and groups</summary>
    <table><thead><tr><th>Committee / Group</th><th>Annual report</th><th>Q4 report</th><th>Annual submitted by</th><th>When</th><th></th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${badge(r.annual.status)}</td><td>${badge(r.status)}</td>
      <td class="sub">${esc(r.annual.submittedBy || '—')}</td><td class="sub" style="white-space:nowrap">${r.annual.submittedAt ? esc(new Date(r.annual.submittedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : '—'}</td>
      <td><button class="btn btn-secondary btn-sm" data-open="${r.entityType}:${Number(r.entityId)}">Open</button>${r.annual.status === 'submitted' && canReopen() ? ` <button class="btn btn-secondary btn-sm" data-again="${r.entityType}:${Number(r.entityId)}">Reopen</button>` : ''}</td></tr>`).join('')}</tbody></table></details>
  </div>`;
}
async function choose(entity) {
  if (typed && !(await confirmDialog('You have typed something that is not saved. Leave it?', { okText: 'Leave it' }))) return false;
  typed = false; currentEntity = entity; return true;
}
document.getElementById('boardCard').addEventListener('click', async e => {
  const open = e.target.closest('[data-open]'), again = e.target.closest('[data-again]');
  if (open) {
    const [type, id] = open.dataset.open.split(':');
    if (!(await choose({ type, id: Number(id) }))) return;
    document.getElementById('entityFilter').value = open.dataset.open;
    load();
    document.getElementById('confCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  if (again) {
    const [entityType, entityId] = again.dataset.again.split(':');
    const name = (board.rows.find(r => r.entityType === entityType && Number(r.entityId) === Number(entityId)) || {}).name || '';
    const reason = await promptDialog('They will be told, with your reason. It locks again when they submit it.', { title: `Reopen the annual report: ${name}`, multiline: true, required: true, okText: 'Reopen', placeholder: 'e.g. the challenges are missing' });
    if (reason === null) return;
    try {
      await api('/reports/conference/reopen', { method: 'POST', body: { year, entityType, entityId: Number(entityId), reason: String(reason).trim() } });
      toast('Reopened. They have been told.');
      load();
    } catch (err) { toast(err.message, true); }
  }
});

document.getElementById('yearFilter').onchange = async e => { const y = Number(e.target.value); if (await choose(currentEntity)) { year = y; load(); } else e.target.value = String(year); };

requireAuthAndRenderShell().then(async u => {
  if (!u) return;
  me = u;
  let yearRows;
  [committees, groups, yearRows] = await Promise.all([api('/setup/committees').catch(() => []), api('/setup/groups').catch(() => []), api('/setup/years').catch(() => [])]);
  // The year being reported on: until 5 January that is still the last one.
  ({ year } = ReportFigures.reportPeriod(new Date(), yearRows.map(y => y.year), (yearRows.find(y => y.active) || {}).year));
  document.getElementById('yearFilter').innerHTML = (yearRows.length ? yearRows : [{ year }]).map(y => `<option value="${y.year}">${y.year}</option>`).join('');
  const own = me.entity && ['committee', 'group'].includes(me.entity.type) ? { type: me.entity.type, id: Number(me.entity.id) } : null;
  const filter = document.getElementById('entityFilter');
  if (seesAll()) {
    filter.style.display = '';
    filter.innerHTML = committees.map(c => `<option value="committee:${c.id}">Committee: ${esc(c.name)}</option>`)
      .concat(groups.map(g => `<option value="group:${g.id}">Group: ${esc(g.name)}</option>`)).join('');
    currentEntity = own || (committees[0] ? { type: 'committee', id: committees[0].id } : null);
    if (currentEntity) filter.value = `${currentEntity.type}:${currentEntity.id}`;
    filter.onchange = async e => {
      const [type, id] = e.target.value.split(':');
      if (await choose({ type, id: Number(id) })) load();
      else filter.value = `${currentEntity.type}:${currentEntity.id}`;
    };
  } else currentEntity = own;
  load();
});
