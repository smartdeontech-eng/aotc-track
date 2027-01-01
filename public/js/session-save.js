// Saving for the Session pages (Minutes, Session Meetings).
//
// Several people may have the same minutes open, and a section, the agenda, the
// roll or the visitors is saved whole. So every save says which copy it was
// made from (its revision — see utils/minutesParts.js). If somebody else has
// saved since, the server refuses it and the person chooses here: take theirs,
// or keep their own. Nothing typed is thrown away without being asked.
//
// Each part has its own queue. Saves of one part go one after another, each
// built from what is on screen when it leaves and each knowing the meeting it
// was typed for, so going back to the list or on to another meeting can neither
// lose it nor write it into the wrong minutes. A save never redraws the page:
// the cursor stays where it is.
(function () {
  const page = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const jobs = new Map();                 // `${docId}|${part}` → job
  const revs = {};                        // docId → { part: revision }
  let note = () => {}, others = () => [], leaving = false, letThrough = false, retryTimer = null;

  const keyOf = (docId, part) => `${docId}|${part}`;
  const list = () => [...jobs.values()];
  const unsaved = j => j.dirty || j.sending;

  // The minutes have just been read from the server: these are their revisions,
  // and nothing is waiting.
  function begin(docId, r) {
    list().filter(j => j.docId === docId).forEach(j => { clearTimeout(j.timer); jobs.delete(keyOf(docId, j.part)); });
    revs[docId] = { ...(r || {}) };
    showConflict();
  }
  function setRev(docId, part, rev) {
    if (!rev) return;
    (revs[docId] = revs[docId] || {})[part] = rev;
    const j = jobs.get(keyOf(docId, part));
    if (j) j.last = '';
  }
  function busy(docId, part) { const j = jobs.get(keyOf(docId, part)); return !!(j && unsaved(j)); }

  // o: { docId, part, label, path, body(), rev (false when it needs none),
  //      done(answer), failed(body), take(theirs), text(value), delay }
  function queue(o) {
    const k = keyOf(o.docId, o.part);
    const j = Object.assign(jobs.get(k) || { last: '' }, o);
    jobs.set(k, j);
    j.dirty = true;
    clearTimeout(j.timer);
    if (j.conflict) { showConflict(); return Promise.resolve(); }   // held until they choose
    note('Saving…');
    if (o.delay === 0) return run(j);
    j.timer = setTimeout(() => run(j), o.delay || 600);
    return Promise.resolve();
  }

  function request(j, body, more) {
    const send = { ...body, page };
    if (j.rev !== false) send.revs = { [j.part]: (revs[j.docId] || {})[j.part] || '' };
    return api(j.path, { method: 'PUT', body: send, ...(more || {}) });
  }
  // One at a time per part; anything typed meanwhile goes in the next one.
  function run(j) {
    clearTimeout(j.timer); j.timer = null;
    if (j.sending) return j.sending.then(() => (j.dirty && !j.conflict && !j.trouble ? run(j) : undefined));
    if (!j.dirty || j.conflict) return Promise.resolve();
    j.sending = send(j).finally(() => { j.sending = null; });
    return j.sending;
  }
  async function send(j) {
    const body = j.body(), said = JSON.stringify(body);
    j.dirty = false; j.trouble = '';
    // Leaving a box repeats what typing in it already saved.
    if (said === j.last) { settle(); return; }
    try {
      const r = await request(j, body);
      const rev = r && (r.rev || (r.revs && r.revs[j.part]));
      if (rev) setRev(j.docId, j.part, rev);
      j.last = said;
      if (j.done) j.done(r, !j.dirty);          // told whether anything newer is waiting
      settle();
    } catch (e) {
      j.dirty = true; j.last = '';
      if (j.failed) j.failed(body);
      note('');
      if (e.status === 409 && e.data && e.data.conflict) { j.conflict = e.data; showConflict(); return; }
      if (!e.status || e.status >= 500) {
        // No connection: it stays on screen and is sent again by itself.
        j.trouble = 'offline';
        note('Not saved yet — trying again…');
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => list().filter(x => x.trouble === 'offline' && x.dirty).forEach(x => run(x)), 5000);
        return;
      }
      j.trouble = e.message || 'refused';
      toast(e.message, true);
    }
  }
  function settle() { note(list().some(unsaved) ? 'Saving…' : 'Saved'); }

  // Leaving a box is what tells some fields they changed, so take the cursor
  // out of the box first.
  function commitFocus() {
    const el = document.activeElement;
    if (el && el.matches && el.matches('input, textarea, select') && el.closest('.main')) el.blur();
  }
  // Save everything now. Answers with the names of what could not be saved.
  // `quiet` is for the app's own errands: the cursor is left where it is.
  async function flush(quiet) {
    if (!quiet) commitFocus();
    const all = Promise.all(list().filter(unsaved).map(async j => {
      j.trouble = '';
      await run(j);
    }));
    await Promise.race([all, new Promise(r => setTimeout(r, 12000))]);
    return list().filter(unsaved).map(j => j.label);
  }
  // Save, and if something could not be, ask before going on without it.
  async function safeToLeave() {
    const left = (await flush()).concat(others());
    if (!left.length) return true;
    return confirmDialog(`Not saved: ${[...new Set(left)].join(', ')}. If you go on, what you typed there is lost.`,
      { title: 'Some of your work is not saved', okText: 'Go on without it', cancelText: 'Stay here', danger: true });
  }

  // ---- Somebody else changed it ---------------------------------------------
  // Kept in its own panel, not in the page, so showing it redraws nothing.
  let panel = null;
  function showConflict() {
    const j = list().find(x => x.conflict);
    if (panel && panel.job === j && j) return;
    if (panel) { panel.remove(); panel = null; }
    if (!j) return;
    const c = j.conflict;
    const el = panel = document.createElement('div');
    el.job = j;
    el.id = 'saveClash';
    el.setAttribute('role', 'alertdialog');
    el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;max-width:640px;margin:0 auto;z-index:70;max-height:62vh;overflow:auto;padding:14px 16px;border-radius:12px;border:2px solid #C47F17;background:var(--panel,#fff);color:inherit;box-shadow:0 8px 30px rgba(0,0,0,.25);';
    el.innerHTML = `<b>${esc(j.label)}</b>
      <p style="margin:4px 0 8px;font-size:13px;">${esc(c.error)} Your own is still on the page.</p>
      <details style="font-size:13px;margin-bottom:10px;"><summary>See what is saved now</summary>
        <div style="white-space:pre-wrap;margin-top:6px;">${esc(textOf(j, c.current) || 'Nothing.')}</div></details>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" data-do="theirs">Use what is saved</button>
        <button type="button" class="btn btn-secondary btn-sm" data-do="mine">Keep mine and replace it</button>
      </div>`;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-do]'); if (!b) return;
      if (b.dataset.do === 'mine') {
        setRev(j.docId, j.part, c.rev);
        j.conflict = null; j.dirty = true;
        showConflict();
        run(j);
        return;
      }
      const mine = textOf(j, valueSent(j));
      clearTimeout(j.timer);
      setRev(j.docId, j.part, c.rev);
      j.conflict = null; j.dirty = false;
      if (j.take) j.take(c.current);
      showConflict();
      note('');
      if (mine) showMine(j.label, mine);
    });
    document.body.appendChild(el);
  }
  const valueSent = j => (j.value ? j.value() : j.body());
  // What they had typed, to copy from, after taking the other version.
  function showMine(label, text) {
    const el = document.createElement('div');
    el.className = 'modal-overlay';
    el.style.display = 'flex';
    el.innerHTML = `<div class="modal"><h2>What you had typed</h2>
      <p class="sub">${esc(label)} now shows what is saved. This is your own copy — take anything you still need from it.</p>
      <textarea rows="10" readonly style="width:100%;"></textarea>
      <div class="modal-actions"><button type="button" class="btn btn-primary">Close</button></div></div>`;
    el.querySelector('textarea').value = text;
    el.querySelector('button').addEventListener('click', () => el.remove());
    document.body.appendChild(el);
  }
  // A part as plain reading, for the two boxes above.
  const FIELDS = ['subject', 'item', 'title', 'date', 'name', 'to', 'time', 'text', 'why', 'body', 'details', 'response', 'action', 'responsible',
    'readBy', 'movedBy', 'secondedBy', 'where', 'was', 'now', 'ledBy', 'reason', 'note'];
  function plain(v) {
    if (v == null) return '';
    if (typeof v !== 'object') return String(v);
    if (Array.isArray(v)) return v.map(plain).filter(Boolean).join('\n');
    const own = FIELDS.map(k => v[k]).filter(x => typeof x === 'string' && x.trim()).join(' — ');
    const kids = ['people', 'subItems', 'points', 'children', 'motions', 'corrections'].map(k => plain(v[k])).filter(Boolean).join('\n');
    return [own, kids].filter(Boolean).join('\n');
  }
  function textOf(j, v) { return (j.text ? j.text(v) : plain(v)).trim(); }

  // ---- Leaving the page ------------------------------------------------------
  // A link in the app waits for the save instead of racing it.
  document.addEventListener('click', e => {
    if (letThrough || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const el = e.target.closest && e.target.closest('a[href], .nav-link, .more-item, #pageBackBtn');
    if (!el) return;
    const href = el.getAttribute('href') || '';
    if (el.tagName === 'A' && (/^(#|javascript:|mailto:|tel:)/i.test(href) || !href)) return;
    commitFocus();
    if (!list().some(unsaved) && !others().length) return;
    if (el.target === '_blank') { flush(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    safeToLeave().then(ok => {
      if (!ok) return;
      leaving = true;                     // they have already been asked
      letThrough = true;
      try { el.click(); } finally { letThrough = false; }
      setTimeout(() => { leaving = false; }, 1500);
    });
  }, true);
  window.addEventListener('beforeunload', e => {
    if (leaving) return;
    commitFocus();
    if (!list().some(unsaved) && !others().length) return;
    list().filter(j => j.dirty).forEach(j => run(j));
    e.preventDefault();
    e.returnValue = '';
  });
  // A phone may put the page away without asking anything.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') list().filter(j => j.dirty && !j.trouble).forEach(j => run(j));
  });
  window.addEventListener('pagehide', () => {
    if (leaving) return;
    list().filter(j => j.dirty && !j.conflict).forEach(j => {
      j.dirty = false;
      request(j, j.body(), { keepalive: true }).catch(() => { j.dirty = true; });
    });
  });

  window.SessionSave = {
    page, begin, queue, setRev, busy, flush, safeToLeave,
    // The person has been asked (safeToLeave): the page may go without asking again.
    leave: () => { leaving = true; },
    // …and it is on screen again (the phone kept it): ask and save as before.
    stay: () => { leaving = false; },
    revOf: (docId, part) => (revs[docId] || {})[part] || '',
    // others(): names of anything open that is saved by its own button.
    init: o => { note = o.note; if (o.others) others = o.others; },
    // Everything saved, or an error saying what is not.
    must: async () => { const left = await flush(); if (left.length) throw new Error(`Not saved yet: ${[...new Set(left)].join(', ')}. Sort that out first.`); },
    // Anything unsaved is given up — only after the person has said so.
    forget: docId => begin(docId, revs[docId]),
  };
})();
