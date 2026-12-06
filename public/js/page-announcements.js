// Messages & Announcements → the Announcements tab (Dec 2026).
//
// The noticeboard: everyone sees the announcements sent to them, newest first;
// the four who may send (admin, Session Clerk, Assistant Session Clerk,
// Reporting Coordinator) see every announcement with how many it reached, and
// get "New announcement" — the composer that used to sit on Notifications:
// Everyone or the groups ticked (Secretaries, Chairpersons…), people listed to
// untick, SMS that must fit in one text, email.
// Deep link: /messages.html?tab=announcements&a=<id> (what the push opens).
// Wrapped in a function: page-messages.js shares the page's global scope.
(function () {
  const $ = id => document.getElementById(id);
  let canSend = false, loaded = false, bcAud = [];

  function when(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
      d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', ' ');
  }

  // ---- Tabs ----
  function setTab(tab, flashId) {
    const an = tab === 'announcements';
    document.querySelectorAll('.ma-tabs [data-tab]').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $('chat').style.display = an ? 'none' : '';
    $('anPane').style.display = an ? '' : 'none';
    $('chatBtns').style.display = an ? 'none' : 'flex';
    $('anBtns').style.display = an ? 'flex' : 'none';
    $('maSub').textContent = an ? 'Notices sent to you — and, if you send them, everything that went out' : 'Chat with other AOTC Track users';
    $('maPrivacy').style.display = an ? 'none' : '';
    // The address follows the tab. Deferred, and keeping history.state: app.js
    // records a tapped tab as a step first, so Back returns to the other tab.
    setTimeout(() => {
      try {
        const u = new URL(location.href);
        if (an) u.searchParams.set('tab', 'announcements'); else { u.searchParams.delete('tab'); u.searchParams.delete('a'); }
        history.replaceState(history.state, '', u.pathname + u.search);
      } catch (e) {}
    }, 0);
    if (an) loadBoard(flashId);
  }
  document.querySelector('.ma-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab);
  });

  // ---- The board ----
  async function loadBoard(flashId) {
    let data;
    try { data = await api('/announcements'); } catch (e) { $('anList').innerHTML = `<p class="sub" style="padding:16px;margin:0;">Could not load announcements: ${esc(e.message)}</p>`; return; }
    canSend = !!data.canSend; loaded = true;
    $('newAnBtn').style.display = canSend ? '' : 'none';
    $('anList').innerHTML = (data.items || []).map(a => {
      const to = a.everyone ? 'Everyone' : (a.audiences.length ? a.audiences.join(', ') : 'Selected people');
      const c = a.counts;
      const reach = c ? ` · ${c.people} ${c.people === 1 ? 'person' : 'people'}${a.sms ? ` · ${c.smsSent} by SMS` : ''}${a.email ? ` · ${c.mailSent} by email` : ''}${c.unreached ? ` · ${c.unreached} not reached` : ''}` : '';
      return `<div class="an-card" id="an-${a.id}">
        <div class="an-title">${esc(a.title)}</div>
        <div class="an-msg">${esc(a.message)}</div>
        <div class="sub an-meta">From ${esc(a.sentByName || 'AOTC Track')} · ${when(a.sentAt)}${canSend ? ` · To: ${esc(to)}${reach}` : ''}</div>
      </div>`;
    }).join('') || `<p class="sub" style="padding:16px;margin:0;">No announcements yet.${canSend ? ' Use “New announcement” to send one.' : ''}</p>`;
    if (data.unread) { try { await api('/announcements/read', { method: 'POST' }); } catch (e) {} }
    showUnread(0);
    if (flashId) {
      const el = $('an-' + flashId);
      if (el) { if (el.scrollIntoView) el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); }
    }
  }
  function showUnread(n) { $('anUnread').innerHTML = n ? `<b>${n}</b>` : ''; }

  // ---- New announcement ----
  function bcRender() {
    const ticked = [...document.querySelectorAll('#bcAud input[data-aud]:checked')].map(b => b.dataset.aud);
    const prev = new Map([...document.querySelectorAll('#bcPeople input[data-key]')].map(c => [c.dataset.key, c.checked]));
    const people = new Map();
    bcAud.filter(a => ticked.includes(a.key)).forEach(a => a.people.forEach(p => { if (!people.has(p.key)) people.set(p.key, p); }));
    const list = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
    $('bcPeople').innerHTML = list.length ? list.map(p => `
      <label class="bc-person"><input type="checkbox" data-key="${esc(p.key)}"${prev.has(p.key) && !prev.get(p.key) ? '' : ' checked'}>
        <span>${esc(p.name)}${p.account ? '' : ' <span class="bc-tag">no login — SMS/email only</span>'}
          <span class="sub"><br>${esc([p.position, p.where].filter(Boolean).join(' · '))}</span></span></label>`).join('')
      : '<p class="sub" style="margin:0;">Tick a group above.</p>';
    bcCount();
  }
  const bcPicked = () => [...document.querySelectorAll('#bcPeople input[data-key]:checked')].map(c => c.dataset.key);
  function bcCount() {
    const keys = bcPicked(); const roster = keys.filter(k => k.startsWith('m:')).length;
    $('bcCount').textContent = keys.length ? `(${keys.length} ticked)` : '';
    $('bcRosterNote').textContent = roster ? `${roster} of them ${roster === 1 ? 'has' : 'have'} no login: they get it only if you tick SMS or email below.` : '';
  }
  const bcSmsInfo = () => SmsText.smsInfo(SmsText.smsBody($('bcTitle').value.trim(), $('bcMessage').value.trim()));
  function bcSmsUpdate() {
    const on = $('bcSms').checked; const el = $('bcSmsCount'); el.style.display = on ? '' : 'none';
    if (!on) { $('bcSendBtn').disabled = false; return; }
    const i = bcSmsInfo();
    el.classList.toggle('over', !i.fits);
    el.textContent = (i.fits ? `${i.chars}/${i.limit} · 1 text` : `${i.chars}/${i.limit} — too long for one text, shorten by ${-i.left}`)
      + ' (title + message)' + (i.unicode ? ` — ${i.odd.join(' ')} makes it a 70-character text` : '');
    $('bcSendBtn').disabled = !i.fits;
  }
  async function openComposer() {
    ['bcTitle', 'bcMessage'].forEach(id => { $(id).value = ''; });
    $('bcToAll').checked = true; $('bcPick').style.display = 'none'; $('bcSms').checked = false; $('bcEmail').checked = false;
    try { bcAud = await api('/announcements/audiences'); } catch (e) { bcAud = []; }
    $('bcAud').innerHTML = bcAud.length ? bcAud.map(a => `
      <label class="aud-pick"><input type="checkbox" data-aud="${esc(a.key)}"> ${esc(a.label)} <span class="sub">(${a.people.length})</span></label>`).join('')
      : '<p class="sub" style="margin:0;">No secretaries, chairpersons or coordinators found — set positions on User Accounts or the rosters.</p>';
    $('bcPeople').innerHTML = '<p class="sub" style="margin:0;">Tick a group above.</p>'; bcCount(); bcSmsUpdate();
    $('anOverlay').style.display = 'flex';
  }
  async function send() {
    const title = $('bcTitle').value.trim(), message = $('bcMessage').value.trim();
    if (!message) { toast('Write the announcement message.', true); return; }
    const sms = $('bcSms').checked, email = $('bcEmail').checked, pick = $('bcToPick').checked;
    if (sms && !bcSmsInfo().fits) { toast('Too long for one text message — shorten it, or untick SMS.', true); return; }
    const to = pick ? bcPicked() : null;
    if (pick && !to.length) { toast('Tick at least one person to send to.', true); return; }
    const audiences = pick ? bcAud.filter(a => [...document.querySelectorAll('#bcAud input[data-aud]:checked')].some(b => b.dataset.aud === a.key)).map(a => a.label) : [];
    const who = pick ? `the ${to.length} people ticked` : 'EVERYONE (every user account)';
    if (!await confirmDialog(`Send this to ${who}${sms ? ' + SMS' : ''}${email ? ' + email' : ''}?\n\n"${title || 'Announcement'}: ${message}"`)) return;
    $('bcSendBtn').disabled = true;
    try {
      const body = { title, message, sms, email }; if (pick) { body.to = to; body.audiences = audiences; }
      const r = await api('/announcements', { method: 'POST', body });
      $('anOverlay').style.display = 'none';
      toast(`Sent to ${r.people} ${r.people === 1 ? 'person' : 'people'}${sms ? ` · ${r.smsSent} by SMS` : ''}${email ? ` · ${r.mailSent} by email` : ''}${r.unreached ? ` · ${r.unreached} could not be reached` : ''}.`);
      loadBoard(r.id);
    } catch (e) { toast(e.message, true); }
    $('bcSendBtn').disabled = false;
  }
  $('newAnBtn').addEventListener('click', openComposer);
  $('bcCancel').addEventListener('click', () => { $('anOverlay').style.display = 'none'; });
  $('bcSendBtn').addEventListener('click', send);
  $('bcAud').addEventListener('change', bcRender);
  $('bcPeople').addEventListener('change', bcCount);
  ['bcTitle', 'bcMessage'].forEach(id => $(id).addEventListener('input', bcSmsUpdate));
  $('bcSms').addEventListener('change', bcSmsUpdate);
  document.querySelectorAll('input[name=bcTo]').forEach(r => r.addEventListener('change', () => { $('bcPick').style.display = $('bcToPick').checked ? '' : 'none'; }));

  // ---- Start ----
  const p = new URLSearchParams(location.search);
  if (p.get('tab') === 'announcements') setTab('announcements', p.get('a') ? Number(p.get('a')) : null);
  else api('/announcements').then(d => { canSend = !!d.canSend; showUnread(d.unread || 0); }).catch(() => {});
  window.__anTab = { setTab, loadBoard };
})();
