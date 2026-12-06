// Notifications inbox — everything sent to this account (sign-off alerts,
// IOU reminders, meeting reminders, approvals), whether or not the device
// received the live push. Unread items are highlighted; opening one (or
// "Mark all read") clears it.
let me;

function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h} hr${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24); if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function load() {
  const data = await api('/inbox');
  document.getElementById('countLabel').textContent = data.unread
    ? `${data.unread} unread` : 'You’re all caught up';
  document.getElementById('markAllBtn').style.display = data.unread ? '' : 'none';

  document.getElementById('notifList').innerHTML = data.items.map(n => `
    <div class="notif-row ${n.readAt ? '' : 'unread'}" data-id="${n.id}" data-url="${esc(n.url || '/')}"
         style="padding:14px 16px; border-bottom:1px solid var(--rule); cursor:pointer; display:flex; gap:12px; align-items:flex-start;">
      <span style="width:8px; height:8px; border-radius:50%; margin-top:7px; flex-shrink:0; background:${n.readAt ? 'transparent' : 'var(--primary)'};"></span>
      <div style="min-width:0;">
        <div style="font-weight:${n.readAt ? '500' : '700'};">${esc(n.title)}</div>
        <div class="sub" style="margin-top:2px; overflow-wrap:anywhere;">${esc(n.body)}</div>
        <div class="sub" style="margin-top:4px; font-size:11.5px;">${timeAgo(n.createdAt)}</div>
      </div>
    </div>`).join('')
    || '<div class="sub" style="padding:24px 16px;">Nothing here yet — sign-off alerts, reminders and approvals will appear in this inbox.</div>';

  document.querySelectorAll('.notif-row').forEach(row => {
    row.addEventListener('click', async () => {
      const id = Number(row.dataset.id);
      try { await api('/inbox/read', { method: 'POST', body: { ids: [id] } }); } catch (e) {}
      const url = row.dataset.url;
      if (url && url !== '/' && url !== location.pathname) location.href = url;
      else load();
    });
  });
}

document.getElementById('markAllBtn').addEventListener('click', async () => {
  try { await api('/inbox/read', { method: 'POST', body: {} }); toast('All marked as read'); load(); }
  catch (e) { toast(e.message, true); }
});

// Nudge people to enable device push if this browser supports it and they
// haven't yet — the inbox catches everything, but live pushes are nicer.
async function offerPush() {
  const btn = document.getElementById('enablePushBtn');
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (Notification.permission === 'granted') return; // already on (or handled elsewhere)
  if (Notification.permission === 'denied') return;
  btn.style.display = '';
  btn.addEventListener('click', async () => {
    try {
      await enablePushOnThisDevice();
      toast('Push enabled on this device');
      btn.style.display = 'none';
    } catch (e) { toast(e.message || 'Could not enable push here.', true); }
  });
}

// ---- Broadcast announcement (admin tier) — moved here from Settings so
// composing happens next to where messages are read, and Local Admins
// (who can't open Settings) can reach it too. ----
// Audience picking (Dec 2026): tick Secretaries, Assistant secretaries,
// Chairpersons & Presidents, Coordinators… — everyone in a ticked group is
// listed and ticked, and can be unticked one by one before sending.
let bcAud = [];
function bcRender() {
  const ticked = [...document.querySelectorAll('#bcAud input[data-aud]:checked')].map(b => b.dataset.aud);
  const prev = new Map([...document.querySelectorAll('#bcPeople input[data-key]')].map(c => [c.dataset.key, c.checked]));
  const people = new Map();
  bcAud.filter(a => ticked.includes(a.key)).forEach(a => a.people.forEach(p => { if (!people.has(p.key)) people.set(p.key, p); }));
  const list = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  document.getElementById('bcPeople').innerHTML = list.length ? list.map(p => `
    <label class="bc-person"><input type="checkbox" data-key="${esc(p.key)}"${prev.has(p.key) && !prev.get(p.key) ? '' : ' checked'}>
      <span>${esc(p.name)}${p.account ? '' : ' <span class="bc-tag">no login — SMS/email only</span>'}
        <span class="sub"><br>${esc([p.position, p.where].filter(Boolean).join(' · '))}</span></span></label>`).join('')
    : '<p class="sub" style="margin:0;">Tick a group above.</p>';
  bcCount();
}
function bcPicked() { return [...document.querySelectorAll('#bcPeople input[data-key]:checked')].map(c => c.dataset.key); }
function bcCount() {
  const keys = bcPicked();
  const roster = keys.filter(k => k.startsWith('m:')).length;
  document.getElementById('bcCount').textContent = keys.length ? `(${keys.length} ticked)` : '';
  document.getElementById('bcRosterNote').textContent = roster
    ? `${roster} of them ${roster === 1 ? 'has' : 'have'} no login: they get it only if you tick SMS or email below.` : '';
}
async function initAudiences() {
  try { bcAud = await api('/push/audiences'); } catch (e) { bcAud = []; }
  document.getElementById('bcAud').innerHTML = bcAud.length ? bcAud.map(a => `
    <label class="aud-pick"><input type="checkbox" data-aud="${esc(a.key)}"> ${esc(a.label)} <span class="sub">(${a.people.length})</span></label>`).join('')
    : '<p class="sub" style="margin:0;">No secretaries, chairpersons or coordinators found — set positions on User Accounts or the rosters.</p>';
  document.getElementById('bcAud').addEventListener('change', bcRender);
  document.getElementById('bcPeople').addEventListener('change', bcCount);
  document.querySelectorAll('input[name=bcTo]').forEach(r => r.addEventListener('change', () => {
    document.getElementById('bcPick').style.display = document.getElementById('bcToPick').checked ? '' : 'none';
  }));
}

// With SMS ticked the announcement must fit in one text: "<title>: <message>"
// (Dec 2026; same counting as the server — public/js/sms-text.js).
function bcSmsInfo() {
  return SmsText.smsInfo(SmsText.smsBody(document.getElementById('bcTitle').value.trim(), document.getElementById('bcMessage').value.trim()));
}
function bcSmsUpdate() {
  const on = document.getElementById('bcSms').checked;
  const el = document.getElementById('bcSmsCount');
  el.style.display = on ? '' : 'none';
  const btn = document.getElementById('bcSendBtn');
  if (!on) { btn.disabled = false; return; }
  const i = bcSmsInfo();
  el.classList.toggle('over', !i.fits);
  el.textContent = (i.fits ? `${i.chars}/${i.limit} · 1 text` : `${i.chars}/${i.limit} — too long for one text, shorten by ${-i.left}`)
    + ' (title + message)' + (i.unicode ? ` — ${i.odd.join(' ')} makes it a 70-character text` : '');
  btn.disabled = !i.fits;
}

function initBroadcast() {
  if (!isElevated(me)) return;
  document.getElementById('bcCard').style.display = '';
  initAudiences();
  ['bcTitle', 'bcMessage'].forEach(id => document.getElementById(id).addEventListener('input', bcSmsUpdate));
  document.getElementById('bcSms').addEventListener('change', bcSmsUpdate);
  document.getElementById('bcSendBtn').addEventListener('click', async () => {
    const title = document.getElementById('bcTitle').value.trim();
    const message = document.getElementById('bcMessage').value.trim();
    if (!message) { toast('Write the announcement message.', true); return; }
    const sms = document.getElementById('bcSms').checked;
    if (sms && !bcSmsInfo().fits) { toast('Too long for one text message — shorten it, or untick SMS.', true); return; }
    const email = document.getElementById('bcEmail').checked;
    const pick = document.getElementById('bcToPick').checked;
    const to = pick ? bcPicked() : null;
    if (pick && !to.length) { toast('Tick at least one person to send to.', true); return; }
    const who = pick ? `the ${to.length} people ticked` : 'EVERY user account';
    if (!await confirmDialog(`Send this to ${who}${sms ? ' + SMS' : ''}${email ? ' + email' : ''}?\n\n"${title || 'Announcement'}: ${message}"`)) return;
    const btn = document.getElementById('bcSendBtn');
    btn.disabled = true;
    try {
      const r = await api('/push/broadcast', { method: 'POST', body: pick ? { title, message, sms, email, to } : { title, message, sms, email } });
      document.getElementById('bcResult').textContent = r.targeted
        ? `Sent to ${r.people} people — ${r.pushSent} push notification(s)` +
          (sms ? `, ${r.smsSent} SMS` : '') + (email ? `, ${r.mailSent} email(s)` : '') + '.' +
          (r.unreached ? ` ${r.unreached} without a login could not be reached (no SMS/email ticked, or no number/address on file).` : '')
        : `Sent to ${r.accounts} accounts — ${r.pushSent} push notification(s)` +
        (sms ? `, ${r.smsSent} SMS` : '') + (email ? `, ${r.mailSent} email(s)` : '') + '.';
      document.getElementById('bcTitle').value = '';
      document.getElementById('bcMessage').value = '';
      toast('Announcement sent.');
      load(); // it lands in your own inbox too — instant proof it went out
    } catch (e) { toast(e.message, true); }
    btn.disabled = false;
  });
}

requireAuthAndRenderShell('/notifications.html').then(u => { me = u; load(); offerPush(); initBroadcast(); });
