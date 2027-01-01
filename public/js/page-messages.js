// Messages page — 1-to-1 and group chat. Polls for new messages (no websockets
// in the stack); new messages also arrive as deep-linking push notifications.
let meUser, users = [], convs = [], activeId = null, poll = null, audiences = [], canSms = false, activeConv = null;

function fmtTime(iso) {
  const d = new Date(iso);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return d >= today
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

async function loadConvs() {
  try { convs = await api('/messages/conversations'); } catch (e) { return; }
  const list = document.getElementById('convList');
  list.innerHTML = convs.length ? convs.map(c => `
    <button type="button" class="conv-item${c.id === activeId ? ' active' : ''}" data-id="${c.id}">
      <div class="conv-top">
        <span class="conv-name">${c.type === 'group' ? '👥 ' : ''}${esc(c.title)}</span>
        <span class="conv-time">${c.lastMessageAt ? fmtTime(c.lastMessageAt) : ''}</span>
      </div>
      <div class="conv-last">${esc(c.lastText || 'No messages yet')}${c.unread ? `<span class="conv-unread">${c.unread}</span>` : ''}</div>
    </button>`).join('') : '<p class="sub" style="padding:16px;">No conversations yet. Tap “New message”.</p>';
  list.querySelectorAll('.conv-item').forEach(el => el.onclick = () => openConv(Number(el.dataset.id)));
}

async function openConv(id, { push: pushState = true } = {}) {
  activeId = id;
  let data;
  try { data = await api(`/messages/conversations/${id}`); } catch (e) { toast(e.message, true); return; }
  document.getElementById('chatEmpty').style.display = 'none';
  document.getElementById('chatHead').style.display = '';
  document.getElementById('chatMsgs').style.display = '';
  document.getElementById('chatComposer').style.display = '';
  const textOnly = data.conversation.textOnly || [];
  document.getElementById('chatTitle').textContent = data.conversation.type === 'group'
    ? `${data.conversation.title} · ${data.conversation.memberNames.length} people${textOnly.length ? ` + ${textOnly.length} by text only` : ''}`
    : data.conversation.title;
  canSms = !!data.canSms; activeConv = data.conversation; window.__smsNeedsApproval = !!data.smsNeedsApproval;
  document.getElementById('smsRow').style.display = canSms ? '' : 'none';
  smsUpdate();
  const isGroup = data.conversation.type === 'group';
  const box = document.getElementById('chatMsgs');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.innerHTML = data.messages.map(m => `
    <div class="msg-row ${m.mine ? 'mine' : 'theirs'}">
      <div class="msg-bubble">
        ${!m.mine && isGroup ? `<div class="msg-from">${esc(m.fromName)}</div>` : ''}
        <div class="msg-text">${esc(m.text)}</div>
        ${m.sms ? `<div class="msg-sms">${smsLine(m.sms)}</div>` : ''}
        <div class="msg-time">${fmtTime(m.createdAt)}</div>
      </div>
    </div>`).join('') || '<p class="sub" style="padding:16px; text-align:center;">No messages yet — say hello.</p>';
  if (atBottom || pushState) box.scrollTop = box.scrollHeight;
  document.getElementById('chat').classList.add('thread-open');
  if (pushState) { pageView.opened(id); try { history.replaceState(history.state, '', `/messages.html?c=${id}`); } catch (e) {} }
  loadConvs(); // refresh unread/order
}

async function sendCurrent(e) {
  e.preventDefault();
  const input = document.getElementById('msgInput');
  const text = input.value.trim();
  if (!text || !activeId) return;
  const sms = canSms && document.getElementById('smsToggle').checked;
  if (sms && !smsFits()) { toast('Too long for one text message — shorten it, or untick SMS.', true); return; }
  input.value = '';
  try {
    const r = await api(`/messages/conversations/${activeId}/messages`, { method: 'POST', body: { text, sms } });
    if (sms && r.sms) {
      if (r.sms.status === 'pending') toast('Posted. The text messages wait for the Session Clerk or an admin to approve them — you will be told.');
      else toast(`Sent — and by SMS to ${r.sms.sent}${r.sms.noPhone ? ` (${r.sms.noPhone} have no phone on file)` : ''}${r.sms.failed ? `, ${r.sms.failed} failed` : ''}.`, !!r.sms.failed);
      document.getElementById('smsToggle').checked = false; // texts cost credits: tick it again for the next one
      smsUpdate();
    }
    await openConv(activeId, { push: false });
    const box = document.getElementById('chatMsgs'); box.scrollTop = box.scrollHeight;
  } catch (err) { toast(err.message, true); input.value = text; }
}

// What became of a message's texts (Dec 2026: they wait for approval unless
// the Session Clerk or an admin sent them).
function smsLine(s) {
  if (s.status === 'pending') return 'SMS waiting for approval';
  if (s.status === 'declined') return `SMS not approved${s.declineReason ? ` — ${esc(s.declineReason)}` : ''}`;
  return `By SMS to ${s.sent || 0}${s.noPhone ? ` · ${s.noPhone} with no phone` : ''}${s.failed ? ` · ${s.failed} failed` : ''}${s.decidedByName ? ` · approved by ${esc(s.decidedByName)}` : ''}`;
}

// ---- New DM / group ----
function openDm() {
  document.getElementById('dmUser').innerHTML = users.map(u => `<option value="${u.id}">${esc(u.name)}${u.sub ? ' — ' + esc(u.sub) : ''}</option>`).join('')
    || '<option value="">No other users</option>';
  document.getElementById('dmOverlay').style.display = 'flex';
}
async function startDm() {
  const userId = Number(document.getElementById('dmUser').value);
  if (!userId) return;
  try {
    const c = await api('/messages/conversations', { method: 'POST', body: { type: 'dm', userId } });
    document.getElementById('dmOverlay').style.display = 'none';
    await loadConvs(); openConv(c.id);
  } catch (e) { toast(e.message, true); }
}
function openGroup() {
  document.getElementById('grpTitle').value = '';
  document.getElementById('grpPeople').innerHTML = users.map(u => `
    <label class="grp-person"><input type="checkbox" value="${u.id}"> ${esc(u.name)}${u.sub ? ` <span class="sub">— ${esc(u.sub)}</span>` : ''}</label>`).join('')
    || '<p class="sub">No other users.</p>';
  // Quick pick (Dec 2026): Secretaries, Assistant secretaries, Chairpersons… —
  // ticking one ticks everyone in it; unticking unticks those not in another
  // ticked group. People can still be ticked or unticked one by one after.
  const known = new Set(users.map(u => Number(u.id)));
  const auds = audiences.map(a => ({ ...a, ids: a.ids.filter(id => known.has(Number(id))) })).filter(a => a.ids.length || a.rosterOnly);
  document.getElementById('grpAudWrap').style.display = auds.length ? '' : 'none';
  document.getElementById('grpAud').innerHTML = auds.map(a => `
    <label class="aud-pick"><input type="checkbox" data-aud="${esc(a.key)}"${a.ids.length || (a.roster || []).length ? '' : ' disabled'}> ${esc(a.label)} <span class="sub">(${a.ids.length + (a.roster || []).length})</span></label>`).join('');
  const rosterN = auds.reduce((n, a) => n + (a.rosterOnly || 0), 0);
  const offerText = auds.some(a => Array.isArray(a.roster));
  document.getElementById('grpAudNote').textContent = rosterN && !offerText
    ? `Some officers on the committee/group rosters have no login, so they can't be added to a chat. Reach them by SMS or email with an announcement (Notifications).`
    : '';
  const people = () => [...document.querySelectorAll('#grpPeople input[type=checkbox]')];
  const count = () => { document.getElementById('grpCount').textContent = `(${people().filter(c => c.checked).length} ticked)`; };
  document.querySelectorAll('#grpAud input[data-aud]').forEach(box => box.addEventListener('change', () => {
    const tickedAuds = [...document.querySelectorAll('#grpAud input[data-aud]:checked')].map(b => b.dataset.aud);
    const keep = new Set(auds.filter(a => tickedAuds.includes(a.key)).flatMap(a => a.ids.map(Number)));
    const mine = new Set((auds.find(a => a.key === box.dataset.aud) || { ids: [] }).ids.map(Number));
    people().forEach(cb => {
      const id = Number(cb.value);
      if (box.checked && mine.has(id)) cb.checked = true;
      if (!box.checked && mine.has(id) && !keep.has(id)) cb.checked = false;
    });
    const title = document.getElementById('grpTitle');
    if (!title.value.trim() || title.dataset.auto === '1') {
      title.value = auds.filter(a => tickedAuds.includes(a.key)).map(a => a.label).join(' + ').slice(0, 60);
      title.dataset.auto = title.value ? '1' : '';
    }
    count();
  }));
  // Text-only people: roster officers without a login (only offered to those
  // who may send by SMS — the server sends `roster` only then).
  const roster = new Map();
  auds.forEach(a => (a.roster || []).forEach(p => { if (!roster.has(p.id)) roster.set(p.id, { ...p, auds: [] }); roster.get(p.id).auds.push(a.key); }));
  document.getElementById('grpTextWrap').style.display = roster.size ? '' : 'none';
  document.getElementById('grpText').innerHTML = [...roster.values()].sort((a, b) => a.name.localeCompare(b.name)).map(p => `
    <label class="grp-person"><input type="checkbox" data-text="${p.id}"> ${esc(p.name)} <span class="sub">— ${esc([p.position, p.where].filter(Boolean).join(' · '))}${p.phone ? '' : ' · no phone on file'}</span></label>`).join('');
  const textBoxes = () => [...document.querySelectorAll('#grpText input[data-text]')];
  const textCount = () => { document.getElementById('grpTextCount').textContent = roster.size ? `(${textBoxes().filter(c => c.checked).length} ticked)` : ''; };
  document.querySelectorAll('#grpAud input[data-aud]').forEach(box => box.addEventListener('change', () => {
    const tickedAuds = [...document.querySelectorAll('#grpAud input[data-aud]:checked')].map(b => b.dataset.aud);
    textBoxes().forEach(cb => {
      const p = roster.get(Number(cb.dataset.text)); if (!p.auds.includes(box.dataset.aud)) return;
      if (box.checked) cb.checked = true;
      else if (!p.auds.some(k => tickedAuds.includes(k))) cb.checked = false;
    });
    textCount();
  }));
  document.getElementById('grpText').onchange = textCount;
  textCount();
  document.getElementById('grpTitle').oninput = e => { e.target.dataset.auto = ''; };
  document.getElementById('grpPeople').onchange = count;
  count();
  document.getElementById('groupOverlay').style.display = 'flex';
}
async function createGroup() {
  const title = document.getElementById('grpTitle').value.trim();
  const memberIds = [...document.querySelectorAll('#grpPeople input:checked')].map(cb => Number(cb.value));
  const textOnlyIds = [...document.querySelectorAll('#grpText input[data-text]:checked')].map(cb => Number(cb.dataset.text));
  if (!title) { toast('Give the group a name.', true); return; }
  if (!memberIds.length && !textOnlyIds.length) { toast('Pick at least one person.', true); return; }
  try {
    const c = await api('/messages/conversations', { method: 'POST', body: { type: 'group', title, memberIds, textOnlyIds } });
    document.getElementById('groupOverlay').style.display = 'none';
    await loadConvs(); openConv(c.id);
  } catch (e) { toast(e.message, true); }
}

document.getElementById('newDmBtn').onclick = openDm;
document.getElementById('dmCancel').onclick = () => { document.getElementById('dmOverlay').style.display = 'none'; };
document.getElementById('dmStart').onclick = startDm;
document.getElementById('newGroupBtn').onclick = openGroup;
document.getElementById('grpCancel').onclick = () => { document.getElementById('groupOverlay').style.display = 'none'; };
document.getElementById('grpCreate').onclick = createGroup;
document.getElementById('chatComposer').addEventListener('submit', sendCurrent);
document.getElementById('msgInput').addEventListener('input', smsUpdate);
document.getElementById('smsToggle').addEventListener('change', smsUpdate);

// ---- Also send by SMS (Dec 2026): one text message, counted as you type with
// the same code the server checks with (public/js/sms-text.js). ----
function smsInfoNow() {
  const text = document.getElementById('msgInput').value.trim();
  return SmsText.smsInfo(SmsText.smsBody(meUser ? meUser.name : '', text));
}
function smsFits() { return smsInfoNow().fits; }
function smsUpdate() {
  const on = canSms && document.getElementById('smsToggle').checked;
  const count = document.getElementById('smsCount');
  const hint = document.getElementById('smsHint');
  const send = document.getElementById('msgSend');
  const textOnly = (activeConv && activeConv.textOnly) || [];
  if (!on) {
    count.textContent = ''; count.classList.remove('over'); send.disabled = false;
    hint.textContent = canSms && textOnly.length ? `${textOnly.length} ${textOnly.length === 1 ? 'person gets' : 'people get'} this chat only by text — tick SMS to reach them.` : '';
    return;
  }
  const i = smsInfoNow();
  count.classList.toggle('over', !i.fits);
  count.textContent = i.fits
    ? `${i.chars}/${i.limit} · 1 text${i.unicode ? ` (${i.odd.join(' ')} makes it a 70-character text)` : ''}`
    : `${i.chars}/${i.limit} — too long for one text, shorten by ${-i.left}${i.unicode ? ` (${i.odd.join(' ')} makes it a 70-character text)` : ''}`;
  hint.textContent = 'Your name goes in front, and it goes to everyone here with a phone on file' + (window.__smsNeedsApproval ? ' — once the Session Clerk or an admin approves it.' : '.');
  send.disabled = !i.fits;
}
function closeConv() {
  document.getElementById('chat').classList.remove('thread-open');
  activeId = null; activeConv = null;
  ['chatHead', 'chatMsgs', 'chatComposer', 'smsRow'].forEach(id => { document.getElementById(id).style.display = 'none'; });
  document.getElementById('chatEmpty').style.display = '';
  return loadConvs();
}
document.getElementById('chatBack').onclick = () => pageView.leave();

requireAuthAndRenderShell().then(async u => {
  meUser = u;
  try { users = await api('/messages/users'); } catch (e) { users = []; }
  try { audiences = await api('/messages/audiences'); } catch (e) { audiences = []; }
  await loadConvs();
  // Deep link: ?c=<conversation> or ?u=<user to DM>
  const p = new URLSearchParams(location.search);
  if (p.get('c')) await openConv(Number(p.get('c')));
  else if (p.get('u')) {
    try { const c = await api('/messages/conversations', { method: 'POST', body: { type: 'dm', userId: Number(p.get('u')) } }); await openConv(c.id); } catch (e) {}
  }
  pageView.register({ open: openConv, close: closeConv, current: () => activeId });
  // Poll: refresh the open thread + conversation list.
  poll = setInterval(() => {
    if (activeId) openConv(activeId, { push: false }); else loadConvs();
  }, 9000);
});
window.addEventListener('beforeunload', () => { if (poll) clearInterval(poll); });
