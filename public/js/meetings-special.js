// Meetings → special meetings (Dec 2026): a training, workshop, orientation…
// for chosen people. The schedule form's "Special meeting" choice, the
// invitee picker (groups → people, untick any, add guests by name), the KPI
// link, and the Coming / Not coming replies on the list.
// Shares the page's global scope with page-meetings.js, so it is wrapped and
// talks to it only through window.SpecialMtg.
(function () {
  const $ = id => document.getElementById(id);
  let opts = { canSchedule: false, needsApproval: false, types: [], kpis: [] };
  let aud = [];          // [{ key, label, people:[...] }]
  let loadedAud = false;
  const unticked = new Set();

  async function init() {
    try { opts = await api('/meetings/special/options'); } catch (e) { return; }
    if (opts.canSchedule) {
      const add = $('addBtn'); if (add) add.style.display = '';
      $('spType').innerHTML = opts.types.map(t => `<option>${esc(t)}</option>`).join('') + '<option value="__other">Other…</option>';
      $('spKpi').innerHTML = '<option value="">No — just a record</option>' + opts.kpis.map(g =>
        `<optgroup label="${esc(g.code)} — ${esc(String(g.description).slice(0, 70))}">${g.kpis.map(k =>
          `<option value="${g.goalId}:${k.index}">${esc(g.code)} · ${esc(k.description)}${k.unit ? ` (${esc(k.unit)})` : ''}</option>`).join('')}</optgroup>`).join('');
    }
  }

  async function loadAudiences() {
    if (loadedAud) return;
    try { aud = await api('/announcements/audiences'); } catch (e) { aud = []; }
    loadedAud = true;
    $('spAud').innerHTML = aud.length ? aud.map(a => `
      <label class="aud-pick"><input type="checkbox" data-aud="${esc(a.key)}"> ${esc(a.label)} <span class="sub">(${a.people.length})</span></label>`).join('')
      : '<p class="sub" style="margin:0;">No secretaries, chairpersons or coordinators found — add people by name below.</p>';
  }

  function picked() {
    const ticked = [...document.querySelectorAll('#spAud input[data-aud]:checked')].map(b => b.dataset.aud);
    const people = new Map();
    aud.filter(a => ticked.includes(a.key)).forEach(a => a.people.forEach(p => { if (!people.has(p.key)) people.set(p.key, p); }));
    return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  function renderPeople() {
    const q = $('spFilter').value.trim().toLowerCase();
    const list = picked();
    const shown = q ? list.filter(p => `${p.name} ${p.position} ${p.where}`.toLowerCase().includes(q)) : list;
    $('spPeople').innerHTML = shown.length ? shown.map(p => `
      <label class="bc-person"><input type="checkbox" data-key="${esc(p.key)}"${unticked.has(p.key) ? '' : ' checked'}>
        <span>${esc(p.name)}${p.account ? '' : ' <span class="bc-tag">no login — SMS only</span>'}
          <span class="sub"><br>${esc([p.position, p.where].filter(Boolean).join(' · '))}</span></span></label>`).join('')
      : `<p class="sub" style="margin:0;">${list.length ? 'Nobody matches.' : 'Tick a group above.'}</p>`;
    count();
  }
  function invitedKeys() { return picked().map(p => p.key).filter(k => !unticked.has(k)); }
  function guests() {
    return [...document.querySelectorAll('#spGuests .sp-guest')].map(r => ({
      name: r.querySelector('[data-g="name"]').value.trim(), phone: r.querySelector('[data-g="phone"]').value.trim(), role: r.querySelector('[data-g="role"]').value.trim(),
    })).filter(g => g.name);
  }
  function count() {
    const n = invitedKeys().length + guests().length;
    $('spCount').textContent = n ? `(${n} invited)` : '';
  }
  function addGuestRow(g = {}) {
    const row = document.createElement('div');
    row.className = 'sp-guest field-row';
    row.innerHTML = `<div class="field"><input type="text" data-g="name" placeholder="Name" value="${esc(g.name || '')}"></div>
      <div class="field"><input type="tel" data-g="phone" placeholder="Phone (for the SMS)" value="${esc(g.phone || '')}"></div>
      <div class="field"><input type="text" data-g="role" placeholder="Role, e.g. Facilitator" value="${esc(g.role || '')}"></div>
      <button type="button" class="btn btn-secondary btn-sm" data-g="x" aria-label="Remove" style="align-self:center;">✕</button>`;
    $('spGuests').appendChild(row);
  }

  // ---- what page-meetings.js calls ----
  window.SpecialMtg = {
    canSchedule: () => !!opts.canSchedule,
    reset() {
      unticked.clear(); $('spGuests').innerHTML = ''; $('spFilter').value = '';
      document.querySelectorAll('#spAud input[data-aud]').forEach(b => { b.checked = false; });
      $('spPeople').innerHTML = '<p class="sub" style="margin:0;">Tick a group above.</p>';
      $('spKpi').value = ''; $('spKpiCounts').style.display = 'none';
      $('spTypeOtherField').style.display = 'none'; $('spTypeOther').value = '';
      if ($('spType').options.length) $('spType').selectedIndex = 0;
      count();
    },
    show(on) {
      $('specialBlock').style.display = on ? '' : 'none';
      $('spApprovalNote').style.display = on && opts.needsApproval ? '' : 'none';
      if (on) {
        loadAudiences();
        const t = $('mTitle'); if (!t.value) t.placeholder = 'e.g. Leadership training for chairpersons and secretaries';
        const ag = $('agendaField').querySelector('label'); if (ag && ag.firstChild) ag.firstChild.nodeValue = 'Programme / agenda ';
      } else {
        const ag = $('agendaField').querySelector('label'); if (ag && ag.firstChild) ag.firstChild.nodeValue = 'Agenda ';
      }
    },
    body(base) {
      const type = $('spType').value === '__other' ? ($('spTypeOther').value.trim() || 'Special meeting') : $('spType').value;
      const ticked = [...document.querySelectorAll('#spAud input[data-aud]:checked')].map(b => b.dataset.aud);
      const kv = $('spKpi').value;
      const kpiLink = kv ? { goalId: Number(kv.split(':')[0]), index: Number(kv.split(':')[1]), counts: (document.querySelector('input[name=spCounts]:checked') || {}).value || 'meetings' } : null;
      return { ...base, scope: 'special', specialType: type, to: invitedKeys(), guests: guests(),
        audiences: aud.filter(a => ticked.includes(a.key)).map(a => a.label), kpiLink };
    },
    // The badges and replies shown in the meeting's row.
    badges(m) {
      const s = m.rsvpSummary || { invited: 0, yes: 0, no: 0, waiting: 0 };
      const tag = m.inviteStatus === 'pending' ? ' <span class="badge badge-attention" title="Nobody has been told yet">⏳ invitations waiting for approval</span>' : '';
      const kpi = m.kpiLink ? ` <span class="badge" title="Counts toward this KPI once held">📊 ${esc(m.kpiLink.code)}</span>` : '';
      let replies = '';
      if (m.status === 'scheduled' && m.inviteStatus === 'approved') {
        if (m.invited) {
          replies += `<div class="sp-rsvp">Will you come?
            <button type="button" class="btn btn-sm ${m.myRsvp === 'yes' ? 'btn-primary' : 'btn-secondary'}" data-rsvp="yes" data-mid="${m.id}">✓ Coming</button>
            <button type="button" class="btn btn-sm ${m.myRsvp === 'no' ? 'btn-primary' : 'btn-secondary'}" data-rsvp="no" data-mid="${m.id}">✗ Not coming</button></div>`;
        }
        if (m.canManage) replies += `<div class="sub sp-sum">${s.invited} invited · <b>${s.yes} coming</b> · ${s.no} not coming · ${s.waiting} no reply <button type="button" class="btn-link-plain" data-replies="${m.id}">See who</button></div>`;
      } else if (m.canManage && m.invitees) {
        replies += `<div class="sub sp-sum">${s.invited} invited <button type="button" class="btn-link-plain" data-replies="${m.id}">See who</button></div>`;
      }
      return ` <span class="badge badge-info" title="Special meeting">🎓 ${esc(m.specialType || 'Special')}</span>${tag}${kpi}${replies}`;
    },
  };

  // ---- the replies list (organiser) ----
  let current = null;
  async function openReplies(id) {
    const list = await api('/meetings');
    current = list.find(m => m.id === Number(id));
    if (!current) return;
    drawReplies();
    $('spReplies').style.display = 'flex';
  }
  function drawReplies() {
    const m = current; const open = m.status === 'scheduled' && m.inviteStatus === 'approved';
    $('spRepTitle').textContent = `${m.specialType}: ${m.title}`;
    const order = { yes: 0, null: 1, no: 2 };
    const rows = (m.invitees || []).slice().sort((a, b) => (order[a.rsvp] - order[b.rsvp]) || a.name.localeCompare(b.name));
    $('spRepList').innerHTML = rows.map(i => `
      <div class="sp-rep-row"><div><b>${esc(i.name)}</b><div class="sub">${esc([i.position, i.where].filter(Boolean).join(' · '))}</div></div>
        <div class="sp-rep-ans">${open ? `
          <button type="button" class="btn btn-sm ${i.rsvp === 'yes' ? 'btn-primary' : 'btn-secondary'}" data-set="yes" data-rid="${i.rid}">Coming</button>
          <button type="button" class="btn btn-sm ${i.rsvp === 'no' ? 'btn-primary' : 'btn-secondary'}" data-set="no" data-rid="${i.rid}">Not</button>`
          : `<span class="sub">${i.rsvp === 'yes' ? 'Coming' : i.rsvp === 'no' ? 'Not coming' : 'No reply'}</span>`}</div></div>`).join('');
  }

  document.addEventListener('click', async e => {
    const r = e.target.closest('[data-rsvp]');
    if (r) {
      try { await api(`/meetings/${r.dataset.mid}/rsvp`, { method: 'POST', body: { answer: r.dataset.rsvp } }); toast(r.dataset.rsvp === 'yes' ? 'Thank you — you are down as coming.' : 'Noted — you are down as not coming.'); if (typeof load === 'function') load(); }
      catch (err) { toast(err.message, true); }
      return;
    }
    const rp = e.target.closest('[data-replies]');
    if (rp) { openReplies(rp.dataset.replies).catch(err => toast(err.message, true)); return; }
    const st = e.target.closest('#spRepList [data-set]');
    if (st && current) {
      const rid = Number(st.dataset.rid), inv = current.invitees.find(i => i.rid === rid);
      const answer = inv && inv.rsvp === st.dataset.set ? null : st.dataset.set; // tap again to clear
      try { await api(`/meetings/${current.id}/rsvp`, { method: 'POST', body: { rid, answer } }); inv.rsvp = answer; drawReplies(); if (typeof load === 'function') load(); }
      catch (err) { toast(err.message, true); }
    }
  });

  // ---- form wiring ----
  $('spAud').addEventListener('change', renderPeople);
  $('spPeople').addEventListener('change', e => { const cb = e.target.closest('input[data-key]'); if (!cb) return; if (cb.checked) unticked.delete(cb.dataset.key); else unticked.add(cb.dataset.key); count(); });
  $('spFilter').addEventListener('input', renderPeople);
  $('spAddGuest').addEventListener('click', () => { addGuestRow(); count(); });
  $('spGuests').addEventListener('click', e => { if (e.target.closest('[data-g="x"]')) { e.target.closest('.sp-guest').remove(); count(); } });
  $('spGuests').addEventListener('input', count);
  $('spType').addEventListener('change', () => { $('spTypeOtherField').style.display = $('spType').value === '__other' ? '' : 'none'; });
  $('spKpi').addEventListener('change', () => { $('spKpiCounts').style.display = $('spKpi').value ? '' : 'none'; });

  // The replies box (built here so meetings.html stays as it is).
  const ov = document.createElement('div');
  ov.className = 'modal-overlay'; ov.id = 'spReplies'; ov.style.display = 'none';
  ov.innerHTML = `<div class="modal" style="max-width:560px;"><h2 id="spRepTitle">Replies</h2>
    <p class="sub" style="margin-top:-4px;">Who said they are coming. You can mark someone's answer yourself — e.g. after a call. Tap again to clear.</p>
    <div id="spRepList" style="max-height:55vh; overflow:auto;"></div>
    <div class="modal-actions"><button type="button" class="btn btn-secondary" id="spRepClose">Close</button></div></div>`;
  document.body.appendChild(ov);
  $('spRepClose').addEventListener('click', () => { ov.style.display = 'none'; });

  init();
})();
