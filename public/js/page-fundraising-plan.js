// The Harvest Committee's year (29 Dec 2026): the schedule by quarter, the
// window that sets the year's dates and targets, the amount realised typed as
// one figure, and the analysis. Everything shown is worked out on the server
// (utils/harvestPlan.js), the same figures the reports print.
// Uses page-fundraising.js / app.js globals: data, api, toast, esc, gh, load,
// canManage, targetMark, showActionsMenu, confirmDialog, viewDay, delEvent.
(function () {
  const $ = id => document.getElementById(id);
  const MONTHS = ['January to March', 'April to June', 'July to September', 'October to December'];
  const ORD = ['1st', '2nd', '3rd', '4th'];
  const BADGE = { held: 'badge-done', early: 'badge-info', today: 'badge-info', upcoming: 'badge-info', awaiting: 'badge-critical', cancelled: 'badge-progress', undated: 'badge-critical', moved: 'badge-progress', other: 'badge-info' };
  const amt = v => { const x = Number(String(v == null ? '' : v).replace(/[, ]/g, '')); return Number.isFinite(x) ? x : NaN; };
  const D = d => new Date(d + 'T12:00:00');
  const dayNo = d => D(d).getDate();
  const mon = d => D(d).toLocaleDateString('en-GB', { month: 'short' });
  const quarterOf = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1 : null);
  const evOf = id => data.plan.events.find(e => e.id === Number(id));
  let period = null; // 'year' or 1–4
  let base = new Map(); // each harvest as it was saved when the schedule window was opened
  let editing = null; // the harvest whose amount is being typed

  // ---- The schedule ------------------------------------------------------------
  function rowHtml(r) {
    const goal = r.kind === 'goal', ev = evOf(r.eventId);
    const can = canManage();
    const act = !goal || !can ? '' : r.status === 'awaiting' || r.status === 'today'
      ? `<button class="btn btn-primary btn-sm" data-hv="amount" data-id="${r.eventId}">Enter amount</button>`
      : r.status === 'held' || r.status === 'early' ? `<button class="btn btn-secondary btn-sm" data-hv="open" data-id="${r.eventId}">Open</button>` : '';
    return `<div class="hv-row${goal && r.status !== 'cancelled' ? '' : ' hv-quiet'}">
      <div class="hv-date">${r.date ? `<b>${dayNo(r.date)}</b><span>${mon(r.date)}</span>` : '<b>?</b>'}</div>
      <div class="hv-name"><b>${esc(r.name)}</b> <span class="badge ${BADGE[r.status]}">${esc(r.statusText)}</span>
        ${r.remarks ? `<div class="sub">${esc(r.remarks)}</div>` : ''}</div>
      <div class="hv-num" data-l="Target">${r.target ? gh(r.target) : '—'}</div>
      <div class="hv-num" data-l="Realised">${r.realised ? targetMark(r.realised, r.status === 'early' ? null : r.target, `${gh(r.realised)}${r.pct !== null ? ` <span class="sub">(${r.pct}%)</span>` : ''}`) : '—'}</div>
      <div class="hv-num" data-l="Expenses">${goal && ev.spent ? gh(ev.spent) : '—'}</div>
      <div class="hv-act">${act}${goal ? `<button class="btn btn-secondary btn-sm" data-hv="more" data-id="${r.eventId}" aria-haspopup="menu" aria-label="More for ${esc(r.name)}">More ▾</button>` : ''}</div>
    </div>`;
  }
  function render() {
    const p = data.plan;
    const box = $('hvPlan');
    if (!p || !box) return;
    $('hvTitle').textContent = `Harvest schedule ${p.year}`;
    $('hvEditBtn').style.display = canManage() ? '' : 'none';
    $('hvEditBtn').textContent = p.events.some(e => e.dateFrom === 'schedule') ? 'Edit dates & targets' : "Enter the year's harvest dates";
    const undated = p.events.filter(e => !e.date);
    box.innerHTML = `<div class="hv-row hv-headrow" aria-hidden="true"><div></div><div>Harvest</div><div class="hv-num">Target (GHS)</div><div class="hv-num">Realised</div><div class="hv-num">Expenses</div><div></div></div>`
      + p.quarters.map(q => `<section class="hv-q">
        <div class="hv-qhead"><div><b>${ORD[q.quarter - 1]} quarter</b> <span class="sub">${MONTHS[q.quarter - 1]}${q.locked ? ' · report submitted' : ''}</span></div>
          <div class="hv-qsum">${q.rows.length ? `<span class="mono"><b>${gh(q.realised)}</b>${q.target ? `${q.pct === null ? ` (targets ${gh(q.target)})` : ` of ${gh(q.target)} · ${q.pct}%`}` : ''}</span>` : '<span class="sub">No harvest scheduled</span>'}</div></div>
        ${q.target && q.pct !== null ? `<div class="hv-bar" role="img" aria-label="${q.pct}% of the quarter's target"><i style="width:${Math.min(100, q.pct)}%"></i></div>` : ''}
        ${q.rows.map(rowHtml).join('')}
      </section>`).join('')
      + (undated.length ? `<section class="hv-q"><div class="hv-qhead"><div><b>No date yet</b> <span class="sub">not in any quarter until dated</span></div></div>
        ${undated.map(e => rowHtml({ ...e, kind: 'goal', eventId: e.id })).join('')}</section>` : '');
    renderAnalysis();
  }

  // ---- The analysis --------------------------------------------------------------
  function renderAnalysis() {
    const p = data.plan;
    if (period === null) period = 'year';
    const src = period === 'year' ? p : p.quarters[period - 1];
    $('hvPeriods').innerHTML = ['year', 1, 2, 3, 4].map(k => `<button type="button" data-hvp="${k}" class="${k === period ? 'active' : ''}" aria-pressed="${k === period}">${k === 'year' ? 'Year' : 'Q' + k}</button>`).join('');
    $('hvAnalysis').innerHTML = src.analysis.length ? `<ul class="hv-points">${src.analysis.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`
      : `<p class="sub" style="margin:0;">${period === 'year' ? 'Nothing to analyse yet. Enter the harvest dates and, once held, the amounts.' : 'No harvest was scheduled and nothing came in this quarter.'}</p>`;
    $('hvPrint').innerHTML = canManage() && src.analysis.length ? `<label class="hs-corr"><input type="checkbox" id="hvPrintBox"${src.printAnalysis ? ' checked' : ''}${period !== 'year' && src.locked ? ' disabled' : ''}> Print this analysis in the ${period === 'year' ? 'annual report and the statement' : `Q${period} report`}</label>` : '';
    $('hvToDo').innerHTML = p.toDo.length ? `<h4>To do</h4><ul class="hv-points">${p.toDo.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    $('hvToDo').hidden = !p.toDo.length;
  }

  // ---- The year's dates and targets, in one window --------------------------------
  function editorRow(e, isNew) {
    // A harvest never dated shows the day it was recorded for, ready to be kept.
    // Money that came in the January after has a day this year's box cannot hold.
    const date = String(e.date || '').startsWith(`${data.year}-`) ? e.date : '';
    return `<div class="hv-er" data-id="${e.id || ''}">
      <label class="field"><span>Date</span><input type="date" data-f="date" value="${esc(date)}" min="${data.year}-01-01" max="${data.year}-12-31"></label>
      <label class="field"><span>Harvest</span><input data-f="name" value="${esc(e.name || '')}" maxlength="80" placeholder="e.g. Main Harvest"></label>
      <label class="field"><span>Target (GHS)</span><input data-f="target" inputmode="decimal" data-num value="${e.target ? Number(e.target).toLocaleString() : ''}"></label>
      <label class="field"><span>Remarks (printed)</span><input data-f="remarks" maxlength="200" value="${esc(e.remarks || '')}"></label>
      <div class="hv-eq"><span class="badge badge-info" data-q></span>
        ${isNew ? '<button type="button" class="btn btn-secondary btn-sm" data-drop title="Take this line off">✕</button>'
          : `<label class="hs-corr"><input type="checkbox" data-f="cancelled"${e.cancelled ? ' checked' : ''}${e.realised > 0 ? ' disabled title="It has figures recorded"' : ''}> Not held</label>`}</div>
    </div>`;
  }
  function chips() {
    document.querySelectorAll('#hvRows .hv-er').forEach(r => {
      const q = quarterOf(r.querySelector('[data-f="date"]').value), c = r.querySelector('[data-q]');
      c.textContent = q ? `Q${q}` : 'No date'; c.className = 'badge ' + (q ? 'badge-info' : 'badge-progress');
    });
  }
  function openEditor(focusId) {
    base = new Map(data.plan.events.map(e => [e.id, { name: e.name, date: e.dateFrom === 'schedule' ? e.date : null, target: e.target || null,
      remarks: e.remarks || '', cancelled: !!e.cancelled, updatedAt: e.updatedAt }]));
    const list = data.plan.events.map(e => editorRow(e));
    const have = data.plan.events.map(e => e.name.trim().toLowerCase());
    if (!list.length) {
      const last = (data.lastYearEvents || []).length ? data.lastYearEvents : ['Launch', '1st Fundraising', '2nd Fundraising', 'Main Harvest'].map(name => ({ name }));
      last.filter(e => !have.includes(e.name.trim().toLowerCase())).forEach(e => list.push(editorRow({ name: e.name }, true)));
    }
    $('hvEdTitle').textContent = `Harvest dates and targets, ${data.year}`;
    $('hvRows').innerHTML = list.join('');
    $('hvEdErr').textContent = '';
    chips();
    $('hvOverlay').style.display = 'flex';
    const at = focusId ? document.querySelector(`#hvRows .hv-er[data-id="${focusId}"] input`) : document.querySelector('#hvRows input');
    if (at) at.focus();
  }
  const FIELDS = ['name', 'date', 'target', 'remarks', 'cancelled'];
  const box = (r, f) => r.querySelector(`[data-f="${f}"]`);
  const readRow = r => ({
    id: Number(r.dataset.id) || undefined, name: box(r, 'name').value.trim(), date: box(r, 'date').value || null,
    target: box(r, 'target').value.trim() === '' ? null : amt(box(r, 'target').value), remarks: box(r, 'remarks').value.trim(),
    cancelled: box(r, 'cancelled') ? box(r, 'cancelled').checked : undefined,
  });
  const differs = (f, a, b) => (a[f] || null) !== (b[f] || null);
  async function saveEditor() {
    // Only the harvests changed in this window are sent, each with the stamp it
    // had when the window was opened, so nobody else's change is written over.
    const rows = [...document.querySelectorAll('#hvRows .hv-er')].map(readRow)
      .filter(r => (r.id ? FIELDS.some(f => differs(f, r, base.get(r.id))) : r.name || r.date || r.target))
      .map(r => (r.id ? { ...r, updatedAt: base.get(r.id).updatedAt } : r));
    const bad = rows.find(r => r.target !== null && !(r.target >= 0));
    if (bad) { $('hvEdErr').textContent = `${bad.name || 'A harvest'}: type the target in figures.`; return; }
    if (!rows.length) { $('hvOverlay').style.display = 'none'; return; }
    $('hvSaveBtn').disabled = true;
    try {
      await api('/fundraising/schedule', { method: 'PUT', body: { year: data.year, rows } });
      $('hvOverlay').style.display = 'none';
      toast('Schedule saved'); await load();
    } catch (e) {
      $('hvEdErr').textContent = e.message;
      if (e.data && e.data.changed) $('hvEdErr').textContent += ' ' + takeIn(e.data.changed);
    }
    $('hvSaveBtn').disabled = false;
  }
  // Somebody else saved a harvest meanwhile. What was typed here stays; the boxes
  // not touched here take their figures. Saving again then keeps both.
  function takeIn(changed) {
    const both = [];
    changed.forEach(now => {
      const r = document.querySelector(`#hvRows .hv-er[data-id="${Number(now.id)}"]`), was = base.get(now.id);
      if (!r || !was) return;
      const mine = readRow(r);
      const put = { name: v => v, date: v => v || '', target: v => (v ? Number(v).toLocaleString() : ''), remarks: v => v || '' };
      FIELDS.forEach(f => {
        if (!differs(f, now, was)) return;
        if (!differs(f, mine, was)) { if (f === 'cancelled') box(r, f).checked = now.cancelled; else box(r, f).value = put[f](now[f]); return; }
        if (differs(f, mine, now)) both.push(`${now.name}, ${f === 'cancelled' ? 'not held' : f}: they saved ${f === 'cancelled' ? (now[f] ? 'yes' : 'no') : f === 'target' ? (now[f] ? gh(now[f]) : 'none') : f === 'date' && now[f] ? now[f].split('-').reverse().join('/') : now[f] || 'none'}`);
      });
      base.set(now.id, now);
    });
    chips();
    return `Their changes are shown now, and what you typed is still here.${both.length ? ` You both changed ${both.join('; ')}.` : ''} Check, then save again.`;
  }

  // ---- The amount realised, as one figure ------------------------------------------
  const single = ev => ev.days.length === 1 && ev.days[0].totalOnly && ev.days[0].open;
  function openAmount(id) {
    const ev = evOf(id); if (!ev) return;
    editing = ev;
    $('hvAmTitle').textContent = `Amount realised: ${ev.name}`;
    $('hvAmTarget').textContent = ev.target ? `Target: GHS ${gh(ev.target)}` : 'No target set';
    $('hvAmount').value = single(ev) ? ev.realised.toLocaleString() : '';
    const today = todayInputValue();
    $('hvAmDate').min = `${data.year}-01-01`; $('hvAmDate').max = today;
    $('hvAmDate').value = single(ev) ? ev.days[0].date : ev.date || '';
    $('hvAmErr').textContent = '';
    $('hvAmOverlay').style.display = 'flex';
    $('hvAmount').focus();
  }
  async function saveAmount(e) {
    e.preventDefault();
    const amount = amt($('hvAmount').value);
    if (!(amount > 0)) { $('hvAmErr').textContent = 'Type the amount realised, in figures.'; return; }
    try {
      await api(`/fundraising/events/${editing.id}/realised`, { method: 'PUT', body: { amount, date: $('hvAmDate').value } });
      $('hvAmOverlay').style.display = 'none';
      toast(`${editing.name}: GHS ${gh(amount)} saved`); await load();
    } catch (err) { $('hvAmErr').textContent = err.message; }
  }

  function more(btn, id) {
    const ev = evOf(id), can = canManage();
    const last = ev.days[ev.days.length - 1];
    showActionsMenu(btn, [
      can && single(ev) && { label: 'Change the amount', onClick: () => openAmount(id) },
      can && !ev.days.length && !ev.cancelled && ev.status !== 'upcoming' && { label: 'Enter amount as one total', onClick: () => openAmount(id) },
      can && !ev.cancelled && { label: 'Record by basket (sheets)', onClick: () => window.openHarvestSheets(ev.id, (last || {}).date || ev.date || undefined) },
      last && { label: 'Results', onClick: () => viewDay(ev.id, last.date) },
      last && { label: 'Announcement PDF', href: `/api/fundraising/announcement.pdf?eventId=${ev.id}&date=${last.date}` },
      can && 'divider',
      can && { label: 'Edit date & target', onClick: () => openEditor(id) },
      can && !ev.days.length && { label: 'Remove', danger: true, onClick: () => delEvent(ev.id) },
    ]);
  }

  document.addEventListener('click', async e => {
    const t = e.target.closest && e.target.closest('[data-hv]');
    if (t) {
      const id = Number(t.dataset.id);
      if (t.dataset.hv === 'amount') openAmount(id);
      else if (t.dataset.hv === 'more') more(t, id);
      else { const ev = evOf(id); window.openHarvestSheets(id, ev.days[ev.days.length - 1].date); }
      return;
    }
    const p = e.target.closest && e.target.closest('[data-hvp]');
    if (p) { period = p.dataset.hvp === 'year' ? 'year' : Number(p.dataset.hvp); renderAnalysis(); return; }
    const x = e.target.closest && e.target.closest('[data-drop]');
    if (x) x.closest('.hv-er').remove();
  });
  document.addEventListener('change', async e => {
    if (e.target.id !== 'hvPrintBox') return;
    try { await api('/fundraising/analysis-print', { method: 'PUT', body: { year: data.year, period, show: e.target.checked } }); toast(e.target.checked ? 'It will be printed' : 'Left out of the report'); await load(); }
    catch (err) { e.target.checked = !e.target.checked; toast(err.message, true); }
  });
  $('hvRows').addEventListener('input', chips);
  $('hvAddBtn').onclick = () => { $('hvRows').insertAdjacentHTML('beforeend', editorRow({}, true)); chips(); $('hvRows').lastElementChild.querySelector('input').focus(); };
  $('hvSaveBtn').onclick = saveEditor;
  $('hvCancelBtn').onclick = () => { $('hvOverlay').style.display = 'none'; };
  $('hvAmCancel').onclick = () => { $('hvAmOverlay').style.display = 'none'; };
  $('hvAmForm').addEventListener('submit', saveAmount);
  $('hvAmSheets').onclick = () => { $('hvAmOverlay').style.display = 'none'; window.openHarvestSheets(editing.id, $('hvAmDate').value || undefined); };
  $('hvEditBtn').onclick = () => openEditor();
  window.renderHarvestPlan = render;
})();
