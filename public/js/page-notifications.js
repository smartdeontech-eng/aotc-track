// Notifications — your personal inbox: everything sent to this account
// (approvals, reminders, attendance, money, meetings…), whether or not the
// device received the live push.
//
// Organised (Dec 2026, the user: "organise them much better so they can be
// accessed in a much better way"):
//   - filter chips by area, with unread counts; the choice is remembered;
//   - grouped by day (Today, Yesterday, This week, Earlier);
//   - repeats folded: the same notice for the same page on the same day is one
//     line with "×N" (tap to open the newest; "Show all N" lists them);
//   - chat messages folded into one line that opens Messages (they have their
//     own unread count there, and opening a chat clears them here too);
//   - "Mark all read" marks what the current filter shows.
// Announcements are sent from Messages & Announcements → Announcements.
let me, inbox = { items: [], unread: 0 }, filter = 'all';
const expanded = new Set(aotcTrail.shelf.get('aotc.nfOpen') || []);

const CATS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'action', label: 'Needs action' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'meetings', label: 'Meetings & Session' },
  { key: 'money', label: 'Money' },
  { key: 'reports', label: 'Plans & reports' },
  { key: 'pastoral', label: 'Marriages & pastoral' },
  { key: 'letters', label: 'Letters & documents' },
  { key: 'announcement', label: 'Announcements' },
  { key: 'message', label: 'Chat messages' },
  { key: 'other', label: 'Other' },
];
const CAT_ICON = { action: '✋', attendance: '👥', meetings: '🗓️', money: '💰', reports: '📊', pastoral: '💒', letters: '✉️', announcement: '📣', message: '💬', other: '🔔' };

function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h} hr${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24); if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
// The day heading an instant falls under, in the device's own calendar.
function dayBucket(iso) {
  const d = new Date(iso); const t = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(t) - day(d)) / 864e5);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return 'Earlier this week';
  return 'Older';
}
function inFilter(n, f) {
  if (f === 'all') return n.cat !== 'message';
  if (f === 'unread') return !n.readAt && n.cat !== 'message';
  return n.cat === f;
}
function dayKey(iso) { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }

// Same title, same page, same day → one line (newest first, the rest folded).
function fold(items) {
  const out = []; const at = new Map();
  items.forEach(n => {
    const k = `${dayKey(n.createdAt)}|${n.title}|${n.url || ''}`;
    if (at.has(k)) out[at.get(k)].more.push(n);
    else { at.set(k, out.length); out.push({ ...n, more: [] }); }
  });
  return out;
}

function rowHtml(n) {
  const all = [n, ...(n.more || [])];
  const unread = all.some(x => !x.readAt);
  const ids = all.map(x => x.id).join(',');
  const times = n.more && n.more.length ? `<span class="nf-times" title="${n.more.length + 1} times">×${n.more.length + 1}</span>` : '';
  const k = `${n.id}`;
  const open = expanded.has(k);
  return `
    <div class="nf-row ${unread ? 'unread' : ''}" data-ids="${ids}" data-url="${esc(n.url || '/')}">
      <span class="nf-ic" aria-hidden="true">${CAT_ICON[n.cat] || '🔔'}</span>
      <div class="nf-main">
        <div class="nf-title">${esc(n.cat === 'announcement' ? String(n.title || '').replace(/^📣\s*/u, '') : n.title)} ${times}</div>
        <div class="sub nf-body">${esc(n.body)}</div>
        <div class="sub nf-when">${timeAgo(n.createdAt)}${n.more && n.more.length ? ` · <button type="button" class="nf-more" data-expand="${k}">${open ? 'Hide' : `Show all ${n.more.length + 1}`}</button>` : ''}</div>
        ${open ? `<div class="nf-folded">${n.more.map(m => `<div class="sub">${esc(m.body)} <span class="nf-when">· ${timeAgo(m.createdAt)}</span></div>`).join('')}</div>` : ''}
      </div>
      ${unread ? '<span class="nf-dot" aria-label="unread"></span>' : ''}
    </div>`;
}

function render() {
  const items = inbox.items || [];
  const unreadNonMsg = items.filter(n => !n.readAt && n.cat !== 'message').length;
  const unreadMsg = items.filter(n => !n.readAt && n.cat === 'message').length;
  document.getElementById('countLabel').textContent = unreadNonMsg
    ? `${unreadNonMsg} unread` : 'You’re all caught up';

  // Filter chips: only areas that have something, plus All/Unread.
  const count = k => items.filter(n => inFilter(n, k)).length;
  const unreadIn = k => items.filter(n => inFilter(n, k) && !n.readAt).length;
  if (!CATS.some(c => c.key === filter) || (filter !== 'all' && filter !== 'unread' && !count(filter))) filter = 'all';
  document.getElementById('nfFilters').innerHTML = CATS
    .filter(c => c.key === 'all' || c.key === 'unread' || count(c.key))
    .map(c => {
      const u = c.key === 'all' ? unreadNonMsg : unreadIn(c.key);
      return `<button type="button" role="tab" class="nf-chip ${c.key === filter ? 'on' : ''}" data-filter="${c.key}" aria-selected="${c.key === filter}">${c.key !== 'all' && c.key !== 'unread' ? (CAT_ICON[c.key] || '') + ' ' : ''}${esc(c.label)}${u ? ` <b>${u}</b>` : ''}</button>`;
    }).join('');

  // Chat messages: one line, not one per message (outside the Chat messages filter).
  document.getElementById('nfMsgs').innerHTML = filter !== 'message' && unreadMsg
    ? `<a class="nf-msgs card" href="/messages.html"><b>${unreadMsg} new chat message${unreadMsg === 1 ? '' : 's'}</b> <span class="sub">— open Messages</span></a>` : '';

  const shown = items.filter(n => inFilter(n, filter));
  document.getElementById('markAllBtn').style.display = shown.some(n => !n.readAt) ? '' : 'none';
  document.getElementById('markAllBtn').textContent = filter === 'all' ? 'Mark all read' : 'Mark these read';
  if (!shown.length) {
    document.getElementById('notifList').innerHTML = filter === 'all' ? emptyState({ icon: 'check', title: 'Nothing here yet', text: 'Sign-off alerts, reminders and approvals will appear here.' }) : emptyState({ icon: 'check', title: filter === 'unread' ? 'You’re all caught up' : 'Nothing here' });
    return;
  }
  const groups = [];
  fold(shown).forEach(n => {
    const b = dayBucket(n.createdAt);
    let g = groups.find(x => x.b === b); if (!g) groups.push(g = { b, rows: [] });
    g.rows.push(n);
  });
  document.getElementById('notifList').innerHTML = groups.map(g => `
    <div class="nf-day">${g.b}</div>${g.rows.map(rowHtml).join('')}`).join('');
}

async function load() {
  inbox = await api('/inbox');
  render();
}

window.pageCameBack = load;   // what was opened is no longer unread

document.getElementById('nfFilters').addEventListener('click', e => {
  const b = e.target.closest('[data-filter]'); if (!b) return;
  filter = b.dataset.filter;
  try { localStorage.setItem('aotc.nfFilter', filter); } catch (err) {}
  render();
});
document.getElementById('notifList').addEventListener('click', async e => {
  const ex = e.target.closest('[data-expand]');
  if (ex) { e.stopPropagation(); const k = ex.dataset.expand; expanded.has(k) ? expanded.delete(k) : expanded.add(k); aotcTrail.shelf.set('aotc.nfOpen', [...expanded]); render(); return; }
  const row = e.target.closest('.nf-row'); if (!row) return;
  const ids = row.dataset.ids.split(',').map(Number);
  try { await api('/inbox/read', { method: 'POST', body: { ids } }); } catch (err) {}
  const url = row.dataset.url;
  if (url && url !== '/' && url !== location.pathname) location.href = url;
  else load();
});

document.getElementById('markAllBtn').addEventListener('click', async () => {
  const ids = (inbox.items || []).filter(n => inFilter(n, filter) && !n.readAt).map(n => n.id);
  try {
    await api('/inbox/read', { method: 'POST', body: filter === 'all' ? {} : { ids } });
    toast(filter === 'all' ? 'All marked as read' : 'Marked as read'); load();
  } catch (e) { toast(e.message, true); }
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


requireAuthAndRenderShell('/notifications.html').then(u => {
  me = u;
  try { filter = localStorage.getItem('aotc.nfFilter') || 'all'; } catch (e) {}
  load(); offerPush();
});
