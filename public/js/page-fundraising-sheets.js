// The day is SET UP first, as Sunday attendance is (19 Nov 2026, evening): event,
// date, joint or 1st and 2nd service, optional day target → "Set up the day".
// Until then only the set-up panel shows; after it, the three steps.
// Record fundraising day — one window for the whole day (19 Nov 2026: the day
// and its sheets are one thing). Set up the day (event and its target, date,
// services), 1 print the sheets, 2 enter them as they come back, 3 tally and
// report. The totals form (no sheets) is still there for small days.
// Harvest basket sheets — the entry desk (17 Nov 2026).
// The counting team fills in one printed, numbered sheet per basket; the desk
// types each sheet in as it arrives, several people at once, while counting
// goes on. Type the sheet number and the basket fills itself in; type the
// pieces and lists; type the totals written on the sheet. AOTC Track will not
// save a sheet whose figures do not agree with what is written on it, so a
// typing slip is caught at the desk. The board shows every sheet of the day.
// Uses page-fundraising.js / app.js globals: data, api, toast, esc, gh, r2,
// canManage, load, todayInputValue, dateBounds, samePesewas, otherTotalOk.
(function () {
  const $ = id => document.getElementById(id);
  const S = { board: null, sheet: null, photoId: null, busy: false, step: null };
  // Columns as printed on the basket sheet, in the same order; the number is the
  // column's share of the row (CSS grid fr). Forex has a worked-out GHS column.
  const LISTS = {
    cheques: [['number', 'Cheque no.', 90], ['bank', 'Bank', 130], ['drawer', 'Drawer / name (if known)', 170], ['amount', 'Amount (GHS)', 80, true]],
    momo: [['name', 'Name or number', 100], ['reference', 'Transaction ID', 80], ['amount', 'Amount', 55, true]],
    transfers: [['bank', 'Bank', 80], ['reference', 'Reference', 90], ['amount', 'Amount', 55, true]],
    forex: [['currency', 'Currency', 55], ['amount', 'Amount', 55, true], ['rate', 'Rate', 45, true]],
    ious: [['name', 'Name', 80], ['contact', 'Phone', 65], ['dueDate', 'By (date)', 62, false, 'date'], ['amount', 'Amount', 50, true]],
  };
  const gridCols = kind => LISTS[kind].map(c => `minmax(0, ${c[2]}fr)`).join(' ') + (kind === 'forex' ? ' minmax(0, 60fr)' : '') + ' 30px';
  const DRAFT_KEY = 'aotc.harvestSheetDraft';
  const num = v => { const x = Number(String(v == null ? '' : v).replace(/[, ]/g, '')); return Number.isFinite(x) ? x : 0; };
  const pad2 = v => String(v).padStart(2, '0');
  const svc = s => s === 'joint' ? 'Joint service' : `${s} service`;
  const day = () => ({ eventId: Number($('sEvent').value), date: $('sDate').value, services: $('sDayType').value });
  const q = () => { const d = day(); return `eventId=${d.eventId}&date=${d.date}&services=${d.services}`; };
  const denoms = () => (S.board && S.board.denominations) || (data && data.denominations) || [];

  // ---- Opening ---------------------------------------------------------------
  function open(eventId, date) {
    if (!data || !data.events.length) return toast('Add the fundraising event first (Events, above).', true);
    fillEvents(eventId);
    $('sDate').value = date || todayInputValue();
    dateBounds($('sDate'));
    const list = data.entries.filter(e => e.eventId === Number($('sEvent').value) && e.date === $('sDate').value);
    $('sDayType').value = list.some(e => e.service !== 'joint') ? 'dual' : (list.length ? 'joint' : $('sDayType').value || 'joint');
    $('sOverlay').style.display = 'flex';
    S.step = null;
    renderCash(); resetLists(); clearForm();
    refresh().then(() => { restoreDraft(); if (S.step === 'enter') $('sNo').focus(); });
  }
  function fillEvents(selectId) {
    $('sEvent').innerHTML = data.events.map(ev => `<option value="${ev.id}">${esc(ev.name)}</option>`).join('')
      + (canManage() ? '<option value="new">＋ New event…</option>' : '');
    if (selectId) $('sEvent').value = String(selectId);
    S.lastEvent = $('sEvent').value;
  }
  async function newEvent() {
    const name = (prompt('Name of the fundraising event (e.g. Main Harvest):') || '').trim();
    if (!name) { $('sEvent').value = S.lastEvent || ''; return false; }
    const t = prompt(`Target for ${name} in GHS (leave empty for none):`, '');
    try {
      const ev = await api('/fundraising/events', { method: 'POST', body: { name, target: t ? num(t) : null, year: data.year } });
      await load(); fillEvents(ev.id); toast(`${name} added`); return true;
    } catch (e) { toast(e.message, true); $('sEvent').value = S.lastEvent || ''; return false; }
  }
  async function editTarget() {
    const ev = S.board && S.board.event; if (!ev) return;
    const t = prompt(`Target for ${ev.name} in GHS:`, ev.target || '');
    if (t === null) return;
    try { await api(`/fundraising/events/${ev.id}`, { method: 'PUT', body: { target: t ? num(t) : null } }); toast('Target saved'); await load(); refresh(); }
    catch (e) { toast(e.message, true); }
  }
  async function setUpDay(shape, target) {
    const d = day();
    try {
      await api('/fundraising/days', { method: 'POST', body: { eventId: d.eventId, date: d.date, shape, target } });
      toast('Day set up. The desk team has been told.');
      S.step = null; await load(); await refresh();
    } catch (e) { toast(e.message, true); await refresh(); }
  }
  async function editDayTarget() {
    const b = S.board; if (!b || !b.day) return;
    const t = prompt('Target for this day in GHS (leave empty for none):', b.day.target || '');
    if (t === null) return;
    const d = day();
    try { await api('/fundraising/days', { method: 'POST', body: { eventId: d.eventId, date: d.date, shape: b.day.shape, target: t ? num(t) : 0 } }); toast('Day target saved'); refresh(); }
    catch (e) { toast(e.message, true); }
  }
  async function removeDay() {
    const d = day();
    if (!confirm('Remove this day? Nothing has been entered for it.')) return;
    try { await api(`/fundraising/days?eventId=${d.eventId}&date=${d.date}`, { method: 'DELETE' }); toast('Day removed'); S.step = null; await load(); refresh(); }
    catch (e) { toast(e.message, true); }
  }
  function showStep(step) {
    S.step = step;
    document.querySelectorAll('.hs-step').forEach(b => { b.classList.toggle('on', b.dataset.step === step); b.setAttribute('aria-selected', b.dataset.step === step); });
    document.querySelectorAll('.hs-sec').forEach(sec => { sec.hidden = sec.dataset.sec !== step; });
    if (step === 'tally') renderTally();
    if (step === 'enter') setTimeout(() => $('sNo').focus(), 30);
  }
  async function refresh() {
    const d = day();
    if (!d.eventId || !d.date) return;
    try { S.board = await api('/fundraising/sheets?' + q()); }
    catch (e) { S.board = null; $('sBoard').innerHTML = ''; $('sProgress').textContent = e.message; return; }
    const b = S.board;
    // Set up or not: before it, only the set-up panel.
    const setUp = b.setUp;
    $('sSetup').hidden = setUp;
    document.querySelector('.hs-steps').hidden = !setUp;
    $('sProgress').hidden = !setUp;
    if (!setUp) {
      document.querySelectorAll('.hs-sec').forEach(sec => { sec.hidden = true; });
      $('sDayType').closest('.field').hidden = true;
      const shape = $('sDayType').value || 'joint';
      document.querySelectorAll('#sSetup [data-shape]').forEach(x => x.classList.toggle('on', x.dataset.shape === shape));
      $('sSetupBtn').hidden = !canManage();
      if (!canManage()) $('sSetup').querySelector('p').textContent = 'This day has not been set up yet. Ask the Harvest Committee to set it up.';
    } else $('sDayType').closest('.field').hidden = false;
    // The day decides joint or two services; the box shows it.
    $('sDayType').value = b.services.length > 1 ? 'dual' : 'joint';
    $('sDayType').disabled = !canManage() || b.rows.some(r => r.status !== 'missing') || !!b.locked;
    const done = b.entered === b.total;
    $('sProgress').innerHTML = `<b>${b.entered} of ${b.total}</b> sheets entered · day total <b class="mono">GHS ${gh(b.dayTotal)}</b>`
      + (b.totalOnly > 0 ? ` · <span class="sub">GHS ${gh(b.totalOnly)} was typed as one total; the first sheet saved takes its place</span>` : '')
      + (b.locked ? ' · <span class="badge badge-info">signed off — locked</span>' : '')
      + (done && !b.locked ? ' · <span class="badge badge-done">every sheet is in</span> <button type="button" class="btn btn-primary btn-sm" id="sSubmitBtn">Submit the day for verification</button>' : '');
    const sb = $('sSubmitBtn');
    if (sb) sb.onclick = submitDay;
    const ev = b.event;
    $('sTarget').innerHTML = `<b>${esc(ev.name)}</b> · target ${ev.target ? `<b class="mono">GHS ${gh(ev.target)}</b>` : '<span class="sub">not set</span>'}`
      + ` · raised so far <b class="mono">GHS ${gh(ev.raised)}</b>${ev.target ? ` <span class="sub">(${Math.round(ev.raised / ev.target * 100)}%)</span>` : ''}`
      + (canManage() ? ' <button type="button" class="linklike" id="sTargetBtn">change target</button>' : '')
      + (b.day ? `<br><span class="sub">Day set up by ${esc(b.day.setBy || '')} · ${b.day.shape === 'dual' ? '1st and 2nd service' : 'joint service'}</span>`
        + ` · day target ${b.day.target ? `<b class="mono">GHS ${gh(b.day.target)}</b> <span class="sub">(${Math.round(b.dayTotal / b.day.target * 100)}% so far)</span>` : '<span class="sub">none</span>'}`
        + (canManage() && !b.locked ? ' <button type="button" class="linklike" id="sDayTargetBtn">change</button>' : '')
        + (canManage() && b.rows.every(r => r.status === 'missing') ? ' · <button type="button" class="linklike" id="sRemoveDayBtn">remove this day</button>' : '') : '');
    if ($('sTargetBtn')) $('sTargetBtn').onclick = editTarget;
    if ($('sDayTargetBtn')) $('sDayTargetBtn').onclick = editDayTarget;
    if ($('sRemoveDayBtn')) $('sRemoveDayBtn').onclick = removeDay;
    if (!setUp) return;
    if (!S.step) showStep(b.entered === b.total && b.total ? 'tally' : b.rows.some(r => r.status !== 'missing') ? 'enter' : 'print');
    else if (S.step === 'tally') renderTally();
    $('sBoard').innerHTML = b.services.map(s => `<div class="hs-svc"><div class="hs-svc-name">${esc(svc(s))}</div><div class="hs-tiles">`
      + b.rows.filter(r => r.service === s).map(r => `<button type="button" class="hs-tile hs-${r.status}${S.sheet && S.sheet.no === r.no ? ' hs-on' : ''}" data-tile="${r.no}"
          title="${esc(r.label)} — ${r.status === 'entered' ? 'entered by ' + esc(r.enteredBy || '') : r.status === 'photo' ? 'photo received, not typed yet' : 'not entered yet'}">
          <span class="hs-no">${pad2(r.no)}</span><span class="hs-lbl">${esc(short(r.label))}</span>
          <span class="hs-amt mono">${r.status === 'entered' ? gh(r.total) : r.status === 'photo' ? '📷 to type' : '—'}</span></button>`).join('')
      + (canManage() && !b.locked ? `<button type="button" class="hs-tile hs-addtile" data-add-sheet="${esc(s)}" title="Something came up? Add a sheet with its own name for this service"><span class="hs-no">+</span><span class="hs-lbl">Add a sheet</span></button>` : '')
      + '</div></div>').join('');
    $('sBoard').querySelectorAll('[data-add-sheet]').forEach(el => el.onclick = () => addSheet(el.dataset.addSheet));
    $('sBoard').querySelectorAll('[data-tile]').forEach(el => el.onclick = () => { $('sNo').value = el.dataset.tile; pickSheet(); });
    $('sEntry').style.opacity = b.locked ? .55 : 1;
    $('sSaveBtn').disabled = b.locked;
  }
  // ---- 3 · Tally & report ------------------------------------------------------
  function renderTally() {
    const b = S.board; if (!b) return;
    const ev = b.event;
    const left = b.total - b.entered;
    $('sKpis').innerHTML = [
      ['Day total', `GHS ${gh(b.dayTotal)}`],
      ['Sheets entered', `${b.entered} of ${b.total}`],
      [`${ev.name} raised`, `GHS ${gh(ev.raised)}${ev.target ? ` · ${Math.round(ev.raised / ev.target * 100)}%` : ''}`, ev.target ? (ev.raised >= ev.target ? 'tg-hit' : 'tg-miss') : ''],
      ['Day target', b.day && b.day.target ? `GHS ${gh(b.day.target)} · ${Math.round(b.dayTotal / b.day.target * 100)}%` : '—', b.day && b.day.target ? (b.dayTotal >= b.day.target ? 'tg-hit' : 'tg-miss') : ''],
      [`${ev.name} target`, ev.target ? `GHS ${gh(ev.target)}` : '—'],
    ].map(([k, v, cls]) => `<div class="hs-kpi${cls && targetColoursOn() ? ' ' + cls : ''}"><span>${esc(k)}</span><b class="mono">${v}</b></div>`).join('')
      + `<div class="hs-kpi-switch">${targetSwitchHtml()}</div>`;
    // One line per basket, a column per service.
    const svcs = b.services;
    const byKey = new Map();
    b.rows.forEach(r => {
      const k = r.key;
      if (!byKey.has(k)) byKey.set(k, { label: r.key === 'seed' ? 'Seed contributions' : r.label, per: {}, total: 0, missing: 0 });
      const x = byKey.get(k);
      if (r.status === 'entered') { x.per[r.service] = (x.per[r.service] || 0) + r.total; x.total += r.total; } else x.missing++;
    });
    const head = `<tr><th>Basket</th>${svcs.length > 1 ? svcs.map(s => `<th class="num">${esc(s)}</th>`).join('') : ''}<th class="num">Total (GHS)</th></tr>`;
    const lines = [...byKey.values()].map(x => `<tr${x.missing === svcs.length ? ' class="hs-miss"' : ''}><td>${esc(x.label)}${x.missing ? ` <span class="sub">(${x.missing === svcs.length ? 'not entered' : x.missing + ' sheet not entered'})</span>` : ''}</td>`
      + (svcs.length > 1 ? svcs.map(s => `<td class="num mono">${x.per[s] != null ? gh(x.per[s]) : '—'}</td>`).join('') : '')
      + `<td class="num mono"><b>${gh(x.total)}</b></td></tr>`).join('');
    const totals = `<tr class="hs-tot"><th>Day total</th>${svcs.length > 1 ? svcs.map(s => `<th class="num mono">${gh(b.rows.filter(r => r.service === s && r.status === 'entered').reduce((t, r) => t + r.total, 0))}</th>`).join('') : ''}<th class="num mono">${gh(b.dayTotal)}</th></tr>`;
    $('sTally').innerHTML = `<tbody><tr class="hs-headrow">${head.slice(4, -5)}</tr>${lines}${totals}</tbody>`;
    const m = b.methods || {};
    $('sMethods').innerHTML = '<b>By payment type</b>' + [['Cash', m.cash], ['MoMo', m.momo], ['Cheques', m.cheque], ['Transfers', m.transfer], ['Foreign (in GHS)', m.forex], ['Pledges (IOU)', m.ious]]
      .map(([k, v]) => `<span><span class="sub">${k}</span> <b class="mono">${gh(v || 0)}</b></span>`).join('');
    renderBreakdown(b);
    $('sSubmitWrap').innerHTML = b.locked ? '<span class="badge badge-info">signed off — locked</span>'
      : b.status === 'submitted' ? '<span class="badge badge-info">submitted · awaiting Accounts Clerk</span>'
        : left ? `<span class="sub">${left} sheet${left === 1 ? '' : 's'} still to enter before the day is submitted</span>`
          : (canManage() ? '<button type="button" class="btn btn-primary" id="sSubmit2">Submit the day for verification</button>' : '');
    if ($('sSubmit2')) $('sSubmit2').onclick = submitDay;
  }

  // One table, a heading per kind; every item says its sheet, basket and service.
  function renderBreakdown(b) {
    const its = b.items || [];
    $('sBreakdownWrap').style.display = its.length ? '' : 'none';
    if (!its.length) return;
    const KINDS = [['cheque', 'B · Cheques', 'Cheque no.', 'Drawer / name', true], ['momo', 'C · MoMo', 'Transaction ID', 'Name or number', false],
      ['transfer', 'D · Bank transfers', 'Reference', '', true], ['forex', 'E · Foreign notes', 'Currency, amount @ rate', '', false], ['iou', 'F · Pledges (IOU)', 'Due', 'Name · phone', false]];
    const many = b.services.length > 1;
    $('sBreakdown').innerHTML = '<tbody>' + KINDS.map(([type, title, refH, partyH, bank]) => {
      const list = its.filter(i => i.type === type);
      if (!list.length) return '';
      const tot = list.reduce((s2, i) => s2 + (Number(i.amount) || 0), 0);
      let last = null;
      return `<tr class="hs-bdkind"><th colspan="6">${esc(title)} <span class="sub">— ${list.length} item${list.length === 1 ? '' : 's'}</span></th><th class="num mono">${gh(tot)}</th></tr>`
        + `<tr class="hs-headrow"><th>Sheet</th><th>Basket</th><th>Service</th><th>${esc(refH)}</th><th>${esc(partyH)}</th><th>${bank ? 'Bank' : ''}</th><th class="num">Amount (GHS)</th></tr>`
        + list.map(i => {
          const brk = many && last !== null && last !== i.service; last = i.service;
          return `<tr${brk ? ' class="hs-bdsvc"' : ''}><td class="mono"><b>${i.no ? pad2(i.no) : '—'}</b></td><td>${esc(i.basket)}</td><td>${esc(svc(i.service))}</td>`
            + `<td>${esc(i.ref || '')}</td><td>${esc(i.party || '')}</td><td>${esc(i.bank || '')}</td><td class="num mono">${gh(i.amount)}</td></tr>`;
        }).join('');
    }).join('') + '</tbody>';
  }

  const short = l => l.replace('Chairpersons & Co-chairpersons', 'Chairpersons').replace('Gratitude & Thanksgiving', 'Gratitude').replace('Seed contributions', 'Seed').replace('Seed — ', 'Seed: ').replace('Harvest Week — ', '');

  // ---- The form ----------------------------------------------------------------
  function renderCash() {
    $('sCash').innerHTML = denoms().map(d => `<tr><td>${esc(d.label)}</td>
      <td class="num"><input data-denom="${d.key}" inputmode="numeric" class="hs-pcs" data-nav autocomplete="off"></td>
      <td class="num mono" data-amt="${d.key}"></td></tr>`).join('');
  }
  // A pledge paid since the sheet was typed shows as it is, and is not changed here.
  function rowHtml(kind, v) {
    const paid = kind === 'ious' && !!(v && v.paid);
    return `<div class="hs-row" data-row="${kind}"${paid ? ' data-paid' : ''} style="grid-template-columns:${gridCols(kind)}">` + LISTS[kind].map(([k, label, w, isNum, type]) => k === 'bank'
      ? `<span class="hs-bank">${bankPickHtml(`data-k="bank" data-nav`, v && v.bank)}</span>`
      : `<input data-k="${k}" placeholder="${label}" aria-label="${label}" ${type ? `type="${type}"` : ''} ${isNum ? 'inputmode="decimal" class="hs-numin"' : ''} ${paid ? 'readonly title="Paid: it stays as it is"' : 'data-nav'} autocomplete="off" value="${v && v[k] != null ? esc(String(v[k])) : ''}">`).join('')
      + (kind === 'forex' ? '<span class="hs-ghs mono" data-ghs></span>' : '')
      + (paid ? '<b class="hs-okmsg" title="Marked paid on the IOU register">✓</b></div>'
        : '<button type="button" class="btn btn-secondary btn-sm" data-del title="Remove this line" tabindex="-1">✕</button></div>');
  }
  function headHtml(kind) {
    return `<div class="hs-row hs-rowhead" style="grid-template-columns:${gridCols(kind)}">`
      + LISTS[kind].map(([, label, , isNum]) => `<span${isNum ? ' class="num"' : ''}>${esc(label)}</span>`).join('')
      + (kind === 'forex' ? '<span class="num">GHS</span>' : '') + '<span></span></div>';
  }
  function addRow(kind, v) { const box = document.querySelector(`[data-list="${kind}"] .hs-rows`); box.insertAdjacentHTML('beforeend', rowHtml(kind, v)); }
  function resetLists() {
    Object.keys(LISTS).forEach(k => {
      const list = document.querySelector(`[data-list="${k}"]`);
      if (!list.querySelector('.hs-rowhead')) list.querySelector('.hs-rows').insertAdjacentHTML('beforebegin', headHtml(k));
      list.querySelector('.hs-rows').innerHTML = ''; addRow(k);
    });
  }
  function readRows(kind) {
    return [...document.querySelectorAll(`[data-row="${kind}"]`)].map(row => {
      const o = {}; row.querySelectorAll('[data-k]').forEach(i => { o[i.dataset.k] = i.value.trim(); });
      if (row.hasAttribute('data-paid')) o.paid = true;
      return o;
    }).filter(o => Object.values(o).some(Boolean));
  }
  function collect() {
    const cashCount = {};
    document.querySelectorAll('[data-denom]').forEach(i => { const n = Math.floor(num(i.value)); if (n > 0) cashCount[i.dataset.denom] = n; });
    const rows = Object.fromEntries(Object.keys(LISTS).map(k => [k, readRows(k)]));
    rows.momo.forEach(m => { m.amount = num(m.amount); });
    rows.cheques.forEach(c => { c.amount = num(c.amount); });
    rows.transfers.forEach(t => { t.amount = num(t.amount); });
    rows.forex.forEach(f => { f.amount = num(f.amount); f.rate = num(f.rate); f.currency = String(f.currency || '').toUpperCase(); });
    rows.ious.forEach(i => { i.amount = num(i.amount); });
    return { cashCount, ...rows };
  }
  function rateOf(cur, typed) {
    const day = ((S.sheet && S.sheet.rates) || []).find(r => r.currency === cur);
    return day ? day.rate : typed;
  }
  function compute() {
    const c = collect();
    let cash = 0;
    denoms().forEach(d => {
      const n = c.cashCount[d.key] || 0, amt = r2(n * d.value); cash += amt;
      const cell = document.querySelector(`[data-amt="${d.key}"]`); if (cell) cell.textContent = n ? gh(amt) : '';
    });
    cash = r2(cash);
    const sum = arr => r2(arr.reduce((s, x) => s + (x.amount || 0), 0));
    // Letters as on the paper: A cash, B cheques, C MoMo, D transfers, E foreign, F pledges.
    const parts = {
      A: cash, B: sum(c.cheques), C: sum(c.momo), D: sum(c.transfers),
      E: r2(c.forex.reduce((s, f) => s + r2((f.amount || 0) * (rateOf(f.currency, f.rate) || 0)), 0)), F: sum(c.ious),
    };
    const total = r2(Object.values(parts).reduce((a, b) => a + b, 0));
    $('sCashTotal').textContent = gh(cash);
    Object.entries(parts).forEach(([k, v]) => { $('sPart' + k).textContent = gh(v); });
    $('sTyped').textContent = gh(total);
    document.querySelectorAll('[data-row="forex"]').forEach(row => {
      const cur = String(row.querySelector('[data-k="currency"]').value || '').trim().toUpperCase();
      const amt = num(row.querySelector('[data-k="amount"]').value), rate = rateOf(cur, num(row.querySelector('[data-k="rate"]').value));
      row.querySelector('[data-ghs]').textContent = amt && rate ? gh(r2(amt * rate)) : '';
    });
    const wc = $('sWrittenCash').value.trim(), wt = $('sWrittenTotal').value.trim();
    const cashOk = !wc || samePesewas(num(wc), cash);
    const totOk = wt && samePesewas(num(wt), total);
    $('sWrittenCash').classList.toggle('hs-bad', !!wc && !cashOk);
    $('sWrittenCash').classList.toggle('hs-good', !!wc && cashOk);
    $('sWrittenTotal').classList.toggle('hs-bad', !!wt && !totOk);
    $('sWrittenTotal').classList.toggle('hs-good', !!totOk);
    $('sCheck').innerHTML = !wt ? '<span class="sub">Type the basket total from the sheet to check it.</span>'
      : totOk && cashOk ? '<b class="hs-okmsg">✓ Agrees with the sheet — ready to save</b>'
        : `<b class="hs-badmsg">✗ ${!cashOk ? `Cash: sheet ${gh(num(wc))}, typed ${gh(cash)}. ` : ''}${!totOk ? `Total: sheet ${gh(num(wt))}, typed ${gh(total)}.` : ''}</b>`;
    return { c, cash, total };
  }
  function clearForm(keepNo) {
    if (!keepNo) { $('sRemoveBtn').style.display = 'none'; $('sDropBtn').style.display = 'none'; }
    if (!keepNo) { $('sNo').value = ''; S.sheet = null; $('sWhich').textContent = 'Type the number printed on the sheet (top right on the paper).'; $('sSeedWrap').style.display = 'none'; fillBand(); }
    document.querySelectorAll('[data-denom]').forEach(i => { i.value = ''; });
    resetLists();
    $('sWrittenCash').value = ''; $('sWrittenTotal').value = '';
    $('sCorrected').checked = false; $('sNote').value = ''; $('sNoteWrap').style.display = 'none';
    S.photoId = null; $('sPhoto').innerHTML = '';
    compute();
  }

  // The dark band across the top, as on the paper.
  function fillBand(s) {
    const d = day(), ev = data && data.events.find(e => e.id === d.eventId);
    $('sBandEvent').textContent = ev ? ev.name : '—';
    $('sBandDate').textContent = d.date ? fmtDate(d.date) : '—';
    $('sBandBasket').textContent = s ? (s.entryKey && s.entryKey.startsWith('seed.') ? 'Seed — ' + s.entryKey.slice(5) : s.label) : '—';
    $('sBandSvc').textContent = s ? (s.service === 'joint' ? 'Joint' : s.service) : '—';
  }

  // ---- Choosing a sheet --------------------------------------------------------
  async function pickSheet() {
    const no = Math.floor(num($('sNo').value));
    if (!no) return;
    let s;
    try { s = await api(`/fundraising/sheets/${no}?` + q()); }
    catch (e) { $('sWhich').innerHTML = `<span class="hs-badmsg">${esc(e.message)}</span>`; S.sheet = null; fillBand(); $('sRemoveBtn').style.display = 'none'; return; }
    S.sheet = s;
    clearForm(true);
    fillBand(s);
    $('sRemoveBtn').style.display = s.entered && !s.locked ? '' : 'none';
    $('sDropBtn').style.display = s.special && !s.entered && !s.locked ? '' : 'none';
    $('sWhich').innerHTML = s.entered
      ? `<span class="badge badge-done">entered by ${esc((s.sheet && s.sheet.enteredBy) || '')}</span> <span class="sub">— change it and save to replace</span>`
      : `<span class="sub">Type the sheet as it reads: cash pieces down, cash total, then each list; the basket total last.</span>`;
    $('sSeedWrap').style.display = s.key === 'seed' ? '' : 'none';
    if (s.key === 'seed') {
      $('sSeedBody').innerHTML = '<option value="">— choose —</option>' + s.seedCategories.map(c => `<option>${esc(c)}</option>`).join('');
      if (s.entryKey && s.entryKey.startsWith('seed.')) $('sSeedBody').value = s.entryKey.slice(5);
      else if (s.seedCategories.length === 1) $('sSeedBody').value = s.seedCategories[0];
    }
    S.photoId = (s.sheet && s.sheet.photoId) || null;
    showPhoto();
    if (s.entered && s.breakdown) {
      const bd = s.breakdown;
      Object.entries(bd.cashCount || {}).forEach(([k, n]) => { const i = document.querySelector(`[data-denom="${k}"]`); if (i) i.value = n; });
      const fill = (kind, rows) => { const box = document.querySelector(`[data-list="${kind}"] .hs-rows`); if (rows && rows.length) { box.innerHTML = ''; rows.forEach(r => addRow(kind, r)); } };
      fill('momo', (s.sheet && s.sheet.momo) || []);
      fill('cheques', bd.cheques); fill('transfers', bd.transfers); fill('forex', bd.forex);
      fill('ious', (bd.ious || []).map(i => ({ ...i })));
      $('sWrittenCash').value = s.sheet && s.sheet.writtenCash != null ? s.sheet.writtenCash : '';
      $('sWrittenTotal').value = s.sheet && s.sheet.writtenTotal != null ? s.sheet.writtenTotal : '';
      if (s.sheet && s.sheet.corrected) { $('sCorrected').checked = true; $('sNoteWrap').style.display = ''; $('sNote').value = s.sheet.note || ''; }
    }
    compute();
    refreshTilesOnly();
    const first = s.key === 'seed' && !$('sSeedBody').value ? $('sSeedBody') : document.querySelector('[data-denom]');
    if (first) first.focus();
  }
  function refreshTilesOnly() { document.querySelectorAll('[data-tile]').forEach(el => el.classList.toggle('hs-on', !!S.sheet && Number(el.dataset.tile) === S.sheet.no)); }
  function showPhoto() {
    $('sPhoto').innerHTML = S.photoId
      ? `<a href="/api/fundraising/sheet-photo/${encodeURIComponent(S.photoId)}" target="_blank" rel="noopener" title="Open the photo of this sheet">
           <img src="/api/fundraising/sheet-photo/${encodeURIComponent(S.photoId)}" alt="Photo of the sheet"></a>` : '';
  }

  // ---- Saving -------------------------------------------------------------------
  async function save(replace) {
    if (S.busy) return;
    if (!S.sheet) { $('sNo').focus(); return toast('Type the sheet number first.', true); }
    const { c } = compute();
    const written = id => { const v = $(id).value.trim(); return v ? String(num(v)) : ''; };
    const body = { ...day(), ...c, writtenCash: written('sWrittenCash'), writtenTotal: written('sWrittenTotal'),
      seedBody: $('sSeedBody').value, corrected: $('sCorrected').checked, note: $('sNote').value.trim(), photoId: S.photoId || undefined,
      replace: replace || (S.sheet.entered ? true : undefined) };
    const typed = compute().total;
    if (!body.writtenTotal) {
      $('sWrittenTotal').focus();
      return toast(typed > 0 ? 'Type the BASKET TOTAL written on the sheet.'
        : 'Nothing is typed on this sheet. If the basket really was empty, type 0 as the BASKET TOTAL. To take away a sheet saved by mistake, use "Remove this sheet".', true);
    }
    // An empty basket replacing figures saved before: say so plainly first.
    if (!(typed > 0) && num(body.writtenTotal) === 0 && S.sheet.entered
        && !confirm(`Save sheet ${pad2(S.sheet.no)} as an EMPTY basket (GHS 0.00)?\n\nWhat was saved for it before is replaced. If it was a trial or the wrong sheet, choose Cancel and use "Remove this sheet" instead.`)) return;
    if (!await otherTotalOk(body.eventId, body.date)) return;
    S.busy = true; $('sSaveBtn').disabled = true;
    try {
      const r = await api(`/fundraising/sheets/${S.sheet.no}`, { method: 'PUT', body });
      toast(`Sheet ${pad2(r.no)} saved — ${r.label}, GHS ${gh(r.total)}`);
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* storage off */ }
      clearForm(); await refresh(); $('sNo').focus();
      load();   // the page behind (inflows, totals)
    } catch (e) {
      if (e.status === 409 && e.data && e.data.already) {
        if (confirm(`${e.message}\n\nReplace it with what you have typed?`)) { S.busy = false; $('sSaveBtn').disabled = false; return save(true); }
      } else {
        toast(e.message, true);
        if (e.data && e.data.field === 'cash') $('sWrittenCash').focus();
        if (e.data && e.data.field === 'total') $('sWrittenTotal').focus();
      }
    } finally { S.busy = false; $('sSaveBtn').disabled = !!(S.board && S.board.locked); }
  }
  // "+ Add a sheet": a named sheet for something that came up (22 Nov 2026).
  // It gets the next number after every existing sheet, so nothing printed moves.
  async function addSheet(service) {
    const name = (prompt(`Name of the new sheet${service !== 'joint' ? ` (${service} service)` : ''} — what the money is for, e.g. "Special appeal" or "Youth presentation":`) || '').trim();
    if (!name) return;
    try {
      const r = await api('/fundraising/days/sheets', { method: 'POST', body: { ...day(), name, service } });
      toast(`Sheet ${pad2(r.no)} "${r.name}" added`);
      await refresh();
      if (confirm(`Sheet ${pad2(r.no)} "${r.name}" is ready.\n\nPrint its paper sheet now?`)) window.open(`/api/fundraising/basket-sheets.pdf?${q()}&no=${r.no}`, '_blank');
      showStep('enter'); $('sNo').value = r.no; pickSheet();
    } catch (e) { toast(e.message, true); }
  }
  async function dropSheet() {
    if (!S.sheet || !S.sheet.special) return;
    if (!confirm(`Take away sheet ${pad2(S.sheet.no)} "${S.sheet.label}"? It was added on the day and has nothing saved.`)) return;
    try {
      await api(`/fundraising/days/sheets/${S.sheet.no}?` + q(), { method: 'DELETE' });
      toast(`Sheet "${S.sheet.label}" taken away`); clearForm(); await refresh(); $('sNo').focus();
    } catch (e) { toast(e.message, true); }
  }

  // Take a saved sheet off the day (a trial, or the wrong number typed).
  async function removeSheet() {
    if (!S.sheet || !S.sheet.entered) return;
    const amt = S.sheet.breakdown ? gh(S.sheet.breakdown.total || 0) : '';
    if (!confirm(`Remove sheet ${pad2(S.sheet.no)} (${S.sheet.label}${amt ? `, GHS ${amt}` : ''}) from this day?\n\nIts figures come off the day's total and the sheet shows as not entered, ready to be typed again. This is recorded on the trail.`)) return;
    try {
      const r = await api(`/fundraising/sheets/${S.sheet.no}?` + q(), { method: 'DELETE', body: day() });
      toast(`Sheet ${pad2(r.no)} removed — GHS ${gh(r.removed)} taken off the day`);
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* storage off */ }
      clearForm(); await refresh(); $('sNo').focus();
      load();
    } catch (e) { toast(e.message, true); }
  }
  async function submitDay() {
    const d = day();
    if (!confirm('Every sheet is in. Submit the day to the Accounts Clerk for verification?')) return;
    try { await api('/fundraising/submit-day', { method: 'POST', body: { eventId: d.eventId, date: d.date } }); toast('Submitted for verification'); refresh(); load(); }
    catch (e) { toast(e.message, true); }
  }

  // ---- Photo: resized in the browser, then sent ---------------------------------
  function resize(file, max = 1600, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(img.src);
        resolve(cv.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('That file could not be read as a photo.'));
      img.src = URL.createObjectURL(file);
    });
  }
  async function sendPhoto(file) {
    if (!S.sheet) { $('sNo').focus(); return toast('Type the sheet number first, then take the photo.', true); }
    try {
      const image = await resize(file);
      const r = await api(`/fundraising/sheets/${S.sheet.no}/photo`, { method: 'POST', body: { ...day(), image } });
      S.photoId = r.photoId; showPhoto();
      toast(`Photo of sheet ${pad2(S.sheet.no)} sent${S.sheet.entered ? '' : ' — it shows on the board as "to type"'}`);
      refresh();
    } catch (e) { toast(e.message, true); }
  }

  // ---- Nothing typed is lost (a reload, a dropped connection) -------------------
  function saveDraft() {
    if (!S.sheet) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...day(), no: S.sheet.no, at: Date.now(), form: collect(),
      writtenCash: $('sWrittenCash').value, writtenTotal: $('sWrittenTotal').value, seedBody: $('sSeedBody').value })); } catch (e) { /* storage off */ }
  }
  async function restoreDraft() {
    let d; try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { d = null; }
    const cur = day();
    if (!d || d.eventId !== cur.eventId || d.date !== cur.date || Date.now() - d.at > 12 * 3600e3) return;
    $('sNo').value = d.no; await pickSheet();
    Object.entries(d.form.cashCount || {}).forEach(([k, n]) => { const i = document.querySelector(`[data-denom="${k}"]`); if (i) i.value = n; });
    Object.keys(LISTS).forEach(k => { const rows = d.form[k] || []; if (rows.length) { document.querySelector(`[data-list="${k}"] .hs-rows`).innerHTML = ''; rows.forEach(r => addRow(k, r)); } });
    $('sWrittenCash').value = d.writtenCash || ''; $('sWrittenTotal').value = d.writtenTotal || '';
    if (d.seedBody) $('sSeedBody').value = d.seedBody;
    compute();
    toast(`Sheet ${pad2(d.no)}: what you were typing has been put back (not saved yet).`);
  }

  // ---- Wiring --------------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', () => {});
  $('entryBtn').onclick = () => open();
  $('sCloseBtn').onclick = () => { $('sOverlay').style.display = 'none'; };
  document.querySelectorAll('.hs-step').forEach(b => { b.onclick = () => showStep(b.dataset.step); });
  $('sTotalsBtn').onclick = () => { const d = day(); $('sOverlay').style.display = 'none'; openTotalsForm(d.eventId, d.date, d.services); };
  $('sResultsBtn').onclick = () => { const d = day(); viewDay(d.eventId, d.date); };
  $('sAnnounceBtn').onclick = () => { const d = day(); window.open(`/api/fundraising/announcement.pdf?eventId=${d.eventId}&date=${d.date}`, '_blank'); };
  $('sPrintBtn').onclick = () => { const d = day(); if (!d.date) return toast('Choose the date first.', true); window.open('/api/fundraising/basket-sheets.pdf?' + q(), '_blank'); };
  $('sSummaryBtn').onclick = () => window.open('/api/fundraising/day-summary.pdf?' + q(), '_blank');
  $('sEvent').addEventListener('change', async () => {
    if ($('sEvent').value === 'new' && !(await newEvent())) return;
    S.lastEvent = $('sEvent').value; S.step = null; clearForm(); refresh();
  });
  $('sDate').addEventListener('change', () => { S.step = null; clearForm(); refresh(); });
  $('sDayType').addEventListener('change', async () => {
    const b = S.board;
    if (b && b.setUp) {
      const to = $('sDayType').value;
      if (!confirm(`Change this day to ${to === 'dual' ? '1st and 2nd service' : 'a joint service'}? The sheet numbers change with it.`)) { $('sDayType').value = b.services.length > 1 ? 'dual' : 'joint'; return; }
      return setUpDay(to, b.day ? b.day.target : null);
    }
    refresh();
  });
  document.querySelectorAll('#sSetup [data-shape]').forEach(x => { x.onclick = () => {
    $('sDayType').value = x.dataset.shape;
    document.querySelectorAll('#sSetup [data-shape]').forEach(y => y.classList.toggle('on', y === x));
  }; });
  $('sSetupBtn').onclick = () => setUpDay($('sDayType').value, $('sDayTarget').value.trim() ? num($('sDayTarget').value) : null);
  $('sNo').addEventListener('change', pickSheet);
  $('sNo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pickSheet(); } });
  $('sCorrected').addEventListener('change', () => { $('sNoteWrap').style.display = $('sCorrected').checked ? '' : 'none'; if ($('sCorrected').checked) $('sNote').focus(); });
  $('sSaveBtn').onclick = () => save();
  $('sRemoveBtn').onclick = removeSheet;
  $('sDropBtn').onclick = dropSheet;
  $('sClearBtn').onclick = () => {
    clearForm(true); try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* */ }
    // Clear empties the screen only. On a saved sheet say so where the eye is,
    // with the two real ways forward (22 Nov 2026 — the tile kept its amount).
    if (S.sheet && S.sheet.entered) {
      const t = S.sheet.breakdown ? ` (GHS ${gh(S.sheet.breakdown.total || 0)})` : '';
      $('sWhich').innerHTML = `<span class="hs-warnmsg">Only the screen was cleared — sheet ${pad2(S.sheet.no)} is still saved${t}.
        To take it off the day, press <b>Remove this sheet</b>. To change it, type the sheet again and save.</span>`;
      $('sRemoveBtn').focus();
    }
  };
  $('sPhotoInput').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) sendPhoto(f); });
  const entry = $('sEntry');
  entry.addEventListener('input', () => { compute(); saveDraft(); });
  entry.addEventListener('click', e => {
    const add = e.target.closest('[data-add]');
    if (add) { addRow(add.dataset.add); const rows = document.querySelectorAll(`[data-row="${add.dataset.add}"]`); rows[rows.length - 1].querySelector('input, select').focus(); return; }
    const del = e.target.closest('[data-del]');
    if (del) { const row = del.closest('.hs-row'); const box = row.parentElement; row.remove(); if (!box.children.length) addRow(box.parentElement.dataset.list); compute(); saveDraft(); }
  });
  // Enter moves down the sheet, as Tab does — the desk types with one hand on the
  // number pad. Ctrl/⌘+Enter saves.
  entry.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('[data-nav]') || e.target.id === 'sNo') return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) return save();
    if (e.target.id === 'sWrittenTotal') return save();
    // Reading order of the paper; the basket total (top right) is typed last.
    const all = [...entry.querySelectorAll('[data-nav]')].filter(x => x.offsetParent !== null && !x.disabled && x.id !== 'sWrittenTotal');
    all.push($('sWrittenTotal'));
    const row = e.target.closest('.hs-row');
    if (row) {
      const fields = [...row.querySelectorAll('[data-nav]')].filter(x => x.offsetParent !== null);
      const empty = fields.every(x => !String(x.value || '').trim());
      const list = row.closest('[data-list]');
      // Enter on an empty line: that list is done — go to the next list (or the total).
      if (empty) { const after = all.find(x => !list.contains(x) && (list.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING)); return (after || $('sWrittenTotal')).focus(); }
      // Enter on the last box of the last line: open a fresh line for the next one.
      if (e.target === fields[fields.length - 1] && row === list.querySelector('.hs-rows').lastElementChild) {
        addRow(list.dataset.list);
        return list.querySelector('.hs-rows').lastElementChild.querySelector('input, select').focus();
      }
    }
    const i = all.indexOf(e.target);
    if (all[i + 1]) all[i + 1].focus();
  });
  $('sOverlay').addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); } });
  window.refreshHarvestTally = () => { if (S.board) renderTally(); };
  window.openHarvestSheets = open;
})();
