// Congregational Conference: before the day (delegates, workshop groups, papers),
// on it (register, motions, workshop reports on the screen) and after it (minutes,
// recommendations, the Session's answers). The server decides what each person gets.
(function () {
  const $ = id => document.getElementById(id);
  const host = $('cc');
  let year = null, v = null, tab = 'overview', openGroup = null, group = null, seq = 0, find = '';
  const url = p => `/congconf/${year}${p || ''}`;
  const doc = (p, title) => window.openDocViewer(`/api${url(p)}`, title);
  const long = d => (d ? fmtDateLong(d) : '');
  const clock = t => (/^\d\d:\d\d$/.test(t || '') ? fmtTime12(t) : '');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  const btn = (act, label, more = '', kind = 'secondary') => `<button type="button" class="btn btn-${kind}${/big/.test(more) ? '' : ' btn-sm'}" data-do="${act}" ${more.replace('big', '')}>${esc(label)}</button>`;
  const opt = (list, chosen, blank) => `${blank === undefined ? '' : `<option value="">${esc(blank)}</option>`}${list.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(chosen ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('')}`;
  const run = async (fn, said) => { try { const r = await fn(); if (said) toast(typeof said === 'function' ? said(r) : said); return r || true; } catch (e) { toast(e.status || !/fetch|network|load failed/i.test(e.message) ? e.message : 'No connection. Try again in a moment.', true); return null; } };
  const put = (p, body, method = 'PUT') => api(url(p), { method, body });
  const inGroup = id => v.delegates.filter(d => Number(d.workshopId) === Number(id));

  // ---- Saving what is typed, by itself ----------------------------------------------
  // Each box belongs to a form with one address. A form saves a moment after typing
  // stops, one save at a time, and says so; a refusal keeps the words on the page.
  const forms = new Map();
  function auto(el, { path, read, rev, after }) {
    const f = { el, rev, timer: null, busy: null, dirty: false, stopped: false };
    const state = el.querySelector('[data-state]');
    const say = (t, bad) => { if (state) { state.textContent = t; state.classList.toggle('bad', !!bad); } };
    f.save = () => {
      clearTimeout(f.timer);
      if (f.stopped) return Promise.resolve(false);
      if (f.busy) return f.busy.then(() => (f.dirty ? f.save() : true));
      if (!f.dirty) return Promise.resolve(true);
      f.dirty = false; say('Saving…');
      f.busy = put(path, { ...read(), rev: f.rev }).then(r => { f.rev = r.rev; if (!f.dirty) say('Saved'); if (after) after(r); return true; })
        .catch(e => { f.dirty = true; if ([409, 423, 403, 404].includes(e.status)) f.stopped = true; else f.timer = setTimeout(f.save, 8000); say(e.status ? `Not saved. ${e.message}` : 'No connection. It will be saved when you are back online.', true); return false; })
        .finally(() => { f.busy = null; });
      return f.busy.then(ok => (ok && f.dirty ? f.save() : ok));
    };
    el.addEventListener('input', () => { f.dirty = true; if (!f.stopped) { say('Not saved yet'); clearTimeout(f.timer); f.timer = setTimeout(f.save, 1200); } });
    el.addEventListener('change', () => { if (f.dirty && !f.stopped) f.save(); });
    forms.set(path, f);
  }
  const saveAll = async () => { const r = await Promise.all([...forms.values()].map(f => f.save())); return r.every(Boolean); };
  window.pageUnsaved = () => [...forms.values()].some(f => f.dirty || f.busy);
  window.addEventListener('beforeunload', e => { if (window.pageUnsaved() && !window.leaveAsked) { e.preventDefault(); e.returnValue = ''; } });
  // Before the page is drawn again: save, and if that fails ask.
  async function settle() {
    if (!forms.size) return true;
    if (await saveAll()) return true;
    if (!await confirmDialog('Something you typed could not be saved. Leave it?', { okText: 'Leave it', danger: true })) return false;
    forms.forEach(f => { clearTimeout(f.timer); f.stopped = true; }); forms.clear(); return true;
  }

  // ---- A form in a box. Stays open, with the reason, when the server refuses ----------
  function ask(title, fields, { okText = 'Save', note = '', send }) {
    return new Promise(done => {
      const o = document.createElement('div'); o.className = 'modal-overlay app-dialog';
      const one = f => {
        const id = `ask-${f.name}`, val = f.value ?? '';
        if (f.type === 'check') return `<label class="cc-check"><input type="checkbox" id="${id}"${val ? ' checked' : ''}><span>${esc(f.label)}</span></label>`;
        const box = f.type === 'area' ? `<textarea id="${id}" rows="${f.rows || 3}">${esc(val)}</textarea>` : f.type === 'pick' ? `<select id="${id}">${opt(f.options, val, f.blank)}</select>`
          : `<input id="${id}" type="${f.type || 'text'}" value="${esc(val)}"${f.names ? ' list="ccNames" autocomplete="off"' : ''}${f.min ? ` min="${f.min}"` : ''}${f.max ? ` max="${f.max}"` : ''}>`;
        return `<div class="field"><label for="${id}">${esc(f.label)}</label>${box}${f.hint ? `<div class="sub" style="margin-top:4px;">${esc(f.hint)}</div>` : ''}</div>`;
      };
      o.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${note ? `<p class="confirm-body">${esc(note)}</p>` : ''}<form>${fields.map(one).join('')}<p class="cc-state bad" role="alert" data-err></p><div class="modal-actions"><button type="button" class="btn btn-secondary" data-x>Cancel</button><button type="submit" class="btn btn-primary">${esc(okText)}</button></div></form></div>`;
      document.body.appendChild(o);
      const back = document.activeElement;
      let shut = false;
      const close = r => { if (shut) return; shut = true; gone.disconnect(); document.removeEventListener('keydown', key); o.remove(); if (back && back.focus && back.isConnected) back.focus(); done(r); };
      const read = () => Object.fromEntries(fields.map(f => { const el = o.querySelector(`#ask-${f.name}`); return [f.name, f.type === 'check' ? el.checked : el.value.trim()]; }));
      const first = JSON.stringify(read());
      let asking = false;
      const leave = async () => { if (asking) return; asking = true; try { if (JSON.stringify(read()) === first || await confirmDialog('Leave without saving what you typed?', { okText: 'Leave it' })) close(null); } finally { asking = false; } };
      o.askClose = leave; // a swipe down or a tap outside on the phone (app.js)
      const gone = new MutationObserver(() => { if (!o.isConnected) close(null); }); gone.observe(document.body, { childList: true });
      const key = e => { if (e.key === 'Escape' && document.body.lastElementChild === o) { e.preventDefault(); leave(); } };
      document.addEventListener('keydown', key);
      o.querySelector('[data-x]').onclick = leave;
      o.querySelector('form').onsubmit = async e => {
        e.preventDefault(); const b = o.querySelector('[type=submit]'); b.disabled = true; o.querySelector('[data-err]').textContent = '';
        try { const r = await send(read()); close(r || true); } catch (err) { o.querySelector('[data-err]').textContent = err.status || !/fetch|network|load failed/i.test(err.message) ? err.message : 'No connection. Nothing is lost: try again in a moment.'; b.disabled = false; }
      };
      const f = o.querySelector('input:not([type=checkbox]), select, textarea'); if (f) f.focus();
    });
  }

  // ---- Loading ------------------------------------------------------------------------
  async function load() {
    const mine = ++seq;
    let got, one; const back = () => { if (drawn) { tab = drawn; openGroup = group ? group.id : null; } };
    try {
      // Typing that began while this was on its way is saved first, never drawn over.
      for (let i = 0; ; i++) {
        got = await api(url()); if (mine !== seq) return;
        one = openGroup ? await api(url(`/workshops/${openGroup}`)).catch(e => { toast(e.message, true); openGroup = null; return null; }) : null; if (mine !== seq) return;
        if (!typed()) break;
        if (i > 4 || !await saveAll()) { back(); return; } if (mine !== seq) return;
      }
      v = got; group = one;
      if (progTyped && drawn === 'programme') { back(); return; } // typed while it was on its way
    } catch (e) { if (mine === seq) { if (drawn && (typed() || progTyped)) { back(); toast('No connection, so the page was not brought up to date. What you typed is still here.', true); return; } drawn = ''; forms.clear(); $('ccTabs').hidden = true; host.innerHTML = `<div class="card"><p class="sub">The Conference could not be shown: ${esc(e.message)}</p>${btn('reload', 'Try again')}</div>`; } return; }
    draw();
  }
  const again = async () => { if (await settle()) await load(); };
  function tabs() {
    const m = v.me, t = [['overview', 'Overview'], ['delegates', v.sat && m.arrivals ? 'Register' : 'Delegates']];
    if (m.manager || m.arrivals || m.minutes) t.push(['roll', 'Roll call']);
    if (m.manager || (v.workshops || []).some(w => w.canRead)) t.push(['workshops', m.manager || v.workshops.filter(w => w.canRead).length > 1 ? 'Workshop groups' : 'My workshop group']);
    if (m.manager || m.overseer || v.papers.some(p => p.canOpen || p.mine)) t.push(['papers', 'Papers']);
    t.push(['programme', 'Order of proceedings']);
    if (m.minutes) t.push(['minutes', 'Minutes']);
    if (m.minutes || v.decisions.length || v.matters.length) t.push(['decisions', 'Decisions']);
    return t;
  }
  // Drawn again with what was open still open, and the cursor where it was.
  function draw() {
    const open = [...host.querySelectorAll('details[open]')].map(d => ['sec', 'pres', 'review'].map(k => d.dataset[k] && `[data-${k}="${d.dataset[k]}"]`).find(Boolean)).filter(Boolean), at = document.activeElement, was = at && host.contains(at) && at.id ? { id: at.id, a: at.selectionStart, b: at.selectionEnd } : null;
    paint();
    open.forEach(q => { const d = host.querySelector(q); if (d) d.open = true; });
    const el = was && $(was.id); if (el) { el.focus({ preventScroll: true }); try { if (was.a != null) el.setSelectionRange(was.a, was.b); } catch (e) { /* not a text box */ } }
  }
  let drawn = ''; // the tab that is on the screen
  function paint() {
    forms.clear(); drawn = '';
    $('countLabel').textContent = v.conf ? `${v.name}, ${long(v.conf.date)}` : '';
    if (!v.conf) { $('ccTabs').hidden = true; host.innerHTML = setUp(); return; }
    const t = tabs(); if (!t.some(([k]) => k === tab)) tab = 'overview';
    $('ccTabs').hidden = false;
    $('ccTabs').innerHTML = t.map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}" class="${k === tab ? 'active' : ''}">${esc(l)}</button>`).join('');
    $('ccNames').innerHTML = v.delegates.map(d => `<option value="${esc(d.name)}"></option>`).join('');
    host.innerHTML = { overview, delegates, roll: rollCard, workshops, papers, programme, minutes, decisions }[tab]();
    drawn = tab;
    if (tab === 'workshops' && group) wireGroup();
    if (tab === 'minutes') wireMinutes();
    if (tab === 'delegates') filterList();
    if (tab === 'roll') wireRoll();
  }
  const setUp = () => (v.me.manager ? `<div class="card"><div class="section-title"><h3>The Conference for ${year} is not set up yet</h3></div><p class="sub">Give its date. The order of proceedings, the headings of the minutes and the list of papers start as last year’s, and you can change all of them.</p>${btn('setup', 'Set it up', 'big', 'primary')}</div>`
    : emptyState({ icon: 'calendar', title: 'Nothing to show yet', text: `The Session Clerk has not set up the ${year} Conference in the app yet.` }));

  // ---- Overview ------------------------------------------------------------------------
  function overview() {
    const c = v.conf, m = v.me, days = Math.round((toLocalDate(c.date) - toLocalDate(v.today)) / 86400000);
    const when = days > 1 ? `${days} days to go` : days === 1 ? 'Tomorrow' : days === 0 ? 'Today' : 'Held';
    const g = v.workshops.find(w => w.id === m.workshopId);
    let h = `<div class="card"><div class="section-title"><h3>${esc(v.name)}</h3><span class="badge ${days < 0 ? 'badge-done' : 'badge-info'}">${when}</span></div>
      ${c.theme ? `<p style="font-family:var(--serif); font-size:19px; margin:0 0 6px;">${esc(c.theme)}${c.scripture ? ` <span class="sub">(${esc(c.scripture)})</span>` : ''}</p>` : ''}
      <p class="sub">${esc([long(c.date), clock(c.startTime), c.venue].filter(Boolean).join(', '))}</p>
      <div class="cc-bar">${v.canReadBrochure ? btn('brochure', 'Conference brochure', '', m.manager ? 'secondary' : 'primary') : ''}${btn('progpdf', 'Order of proceedings')}${v.canReadMinutes && !m.minutes ? btn('minpdf', 'Minutes') + btn('recpdf', 'Recommendations') : ''}${m.manager ? btn('details', 'Change the details') + btn('helpers', 'Who helps') : ''}</div></div>`;
    if (m.delegate || g) h += `<div class="card"><div class="section-title"><h3>Your part</h3></div><p>You are a delegate for ${esc(m.delegate.bodyName)}.${g ? ` Your workshop group is <b>${esc(g.name)}</b>${m.delegate.workshopRole ? `, and you are its ${m.delegate.workshopRole === 'chair' ? 'chairperson' : 'secretary'}` : ''}.` : c.groupsShared ? '' : ' The workshop groups have not been shared yet.'}</p>
      ${g ? `<p class="sub">${g.status === 'submitted' ? 'Your group’s report has been sent in.' : `${g.reviewed} of ${plural(g.papers, 'paper')} reviewed${c.reviewsDue ? `. The report is due by ${esc(long(c.reviewsDue))}` : ''}.`}</p>${btn('group', g.canWrite ? 'Read the papers and write the report' : 'Open the report', `data-id="${g.id}"`, 'primary')}` : ''}</div>`;
    if (!m.manager && m.bodies.length && m.bodies.length <= 6) h += m.bodies.map(b => { const acc = v.papers.find(p => p.kind === 'accounts' && p.bodyType === b.type && p.bodyId === b.id);
      return `<div class="card"><div class="section-title"><h3>${esc(b.name)}</h3></div><ul class="cc-list">
        <li><span class="who"><b>Delegates</b><span>${b.delegates} of ${b.type === 'committee' ? c.perCommittee || c.perBody : c.perBody} named${c.delegatesDue ? `. Due by ${esc(long(c.delegatesDue))}` : ''}</span></span>${btn('go', 'Name delegates', 'data-tab-to="delegates"')}</li>
        <li><span class="who"><b>Annual report</b><span>${b.annual === 'submitted' ? 'Submitted' : 'Not submitted yet'}</span></span><a class="btn btn-secondary btn-sm" href="/annual-reports.html">Open</a></li>
        ${acc ? `<li><span class="who"><b>Accounts</b><span>${acc.state === 'in' ? 'In' : 'Not in yet'}</span></span>${btn('go', 'Put in the accounts', 'data-tab-to="papers"')}</li>` : ''}</ul></div>`; }).join('');
    if (m.manager) h += left();
    return h;
  }
  // What stands between now and the Conference, each with the place to do it.
  function left() {
    const c = v.conf, rep = v.papers.filter(p => p.kind === 'report'), repIn = rep.filter(p => p.state === 'in').length, acc = v.papers.filter(p => p.kind === 'accounts'), accIn = acc.filter(p => p.state === 'in').length;
    const addr = v.papers.filter(p => p.kind === 'address' && p.state !== 'in'), none = v.me.bodies.filter(b => !b.delegates), ws = v.workshops, sent = ws.filter(w => w.status === 'submitted').length;
    const noHead = ws.filter(w => !inGroup(w.id).some(d => d.workshopRole === 'chair') || !inGroup(w.id).some(d => d.workshopRole === 'secretary'));
    const noLogin = ws.filter(w => w.status !== 'submitted' && inGroup(w.id).length && !inGroup(w.id).some(d => d.login));
    const lastPapers = v.papers.filter(p => p.kind === 'minutes' && p.state === 'waiting');
    const row = (ok, title, text, to, label = 'Open', by = '') => `<li><span class="badge ${ok ? 'badge-done' : 'badge-attention'}">${ok ? 'Done' : 'To do'}</span><span class="who"><b>${esc(title)}</b><span>${esc(text)}${by ? `. Due by ${esc(long(by))}` : ''}</span></span>${to ? btn('go', label, `data-tab-to="${to}"`) : ''}</li>`;
    const names = l => l.slice(0, 6).map(x => x.name || x.title).join(', ') + (l.length > 6 ? ` and ${l.length - 6} more` : '');
    return `<div class="card"><div class="section-title"><h3>What is left</h3></div><ul class="cc-list">
      ${row(v.delegates.length && !none.length, 'Delegates', none.length ? `${plural(v.delegates.length, 'person', 'people')} on the list. Nobody yet for ${names(none)}` : `${plural(v.delegates.length, 'person', 'people')} on the list`, 'delegates', 'Open', c.delegatesDue)}
      ${row(ws.length && !noHead.length && !noLogin.length && c.groupsShared, 'Workshop groups', !ws.length ? 'Not made yet' : [noHead.length ? `No chairperson or secretary yet: ${names(noHead)}` : '', noLogin.length ? `Nobody with a login: ${names(noLogin)}` : '', c.groupsShared ? 'Shared with the members' : 'Not shared with the members yet'].filter(Boolean).join('. '), 'workshops')}
      ${row(rep.length && repIn === rep.length, 'Annual reports', `${repIn} of ${rep.length} submitted`, 'papers')}
      ${row(acc.length && accIn === acc.length, 'Accounts', `${accIn} of ${acc.length} in`, 'papers')}
      ${row(!addr.length, 'Addresses', addr.length ? `Not in yet: ${names(addr)}` : 'In', 'papers')}
      ${row(!lastPapers.length && v.matters.length > 0, 'The last Conference', [lastPapers.length ? `Not in yet: ${names(lastPapers)}` : 'Its minutes are in', v.matters.length ? plural(v.matters.length, 'matter') + ' arising' : 'No matters arising listed yet'].join('. '), lastPapers.length ? 'papers' : 'decisions')}
      ${row(ws.length && sent === ws.length, 'Workshop reports', `${sent} of ${ws.length} sent in`, 'workshops', 'Open', c.reviewsDue)}
    </ul></div>
    <div class="card"><div class="section-title"><h3>What others can see</h3></div><p class="sub">Each person with a login gets a notice in the app when you share something. Nothing is texted or emailed.</p><ul class="cc-list">
      ${[['groups', c.groupsShared, 'Workshop groups and their papers', 'Each member sees their group, its papers and its report'], ['reports', c.reportsShared || v.sat, 'Workshop reports', v.sat ? 'Open to every delegate since the day of the Conference' : 'Every delegate can read the reports that have been sent in'], ['brochure', c.brochureShared, 'Conference brochure', 'Every delegate can read the brochure and its papers'], ['minutes', c.minutesShared, 'Minutes and decisions', 'Every delegate can read them, once they are final']]
        .map(([k, on, t, s]) => `<li><span class="who"><b>${t}</b><span>${s}</span></span><span class="badge ${on ? 'badge-done' : 'badge-idle'}">${on ? 'Shared' : 'Not shared'}</span>${k === 'reports' && v.sat ? '' : btn('share', on ? 'Stop sharing' : 'Share', `data-what="${k}" data-on="${on ? '' : '1'}" aria-label="${on ? 'Stop sharing' : 'Share'}: ${t}"`)}</li>`).join('')}</ul></div>`;
  }

  // ---- Delegates, and the register on the day -----------------------------------------------
  function delegates() {
    const m = v.me, fin = v.conf.minutesStatus === 'final', register = v.sat && m.arrivals && !fin, here = v.delegates.filter(d => d.present).length;
    const mine = new Set(m.bodies.map(b => `${b.type}:${b.id}`)), closed = !m.manager && (v.conf.groupsShared || v.sat || (v.conf.delegatesDue && v.today > v.conf.delegatesDue));
    const may = !fin && (m.manager || register || (m.bodies.length && !closed));
    const row = d => `<li data-name="${esc(`${d.name} ${d.bodyName} ${d.position}`.toLowerCase())}"><span class="who"><b>${esc(d.name)}</b><span>${esc([d.bodyName, d.position, d.designation !== 'Delegate' ? d.designation : ''].filter((x, i, a) => x && a.indexOf(x) === i).join(', '))}</span></span>
      ${m.manager && !register ? `<span class="badge ${d.login ? 'badge-info' : 'badge-idle'}">${d.login ? 'Has a login' : 'No login'}</span>` : ''}${register ? `<button type="button" class="btn ${d.present ? 'btn-secondary' : 'btn-primary'} cc-big" data-do="arrive" data-id="${d.id}" data-on="${d.present ? '' : '1'}" aria-pressed="${d.present}">${d.present ? 'Here ✓' : 'Mark here'}</button>` : v.sat && d.present ? '<span class="badge badge-done">Present</span>' : ''}
      ${m.manager && !fin ? btn('editdel', 'Change', `data-id="${d.id}" aria-label="Change ${esc(d.name)}"`) : ''}${!m.manager && !fin && !closed && mine.has(`${d.bodyType}:${d.bodyId}`) ? btn('deldel', 'Remove', `data-id="${d.id}" aria-label="Remove ${esc(d.name)}"`) : ''}</li>`;
    return `<div class="card"><div class="section-title"><h3>${register || v.sat ? `${here} of ${v.delegates.length} here` : plural(v.delegates.length, 'person', 'people')}</h3></div>
      ${!v.sat ? `<p class="sub">${closed && m.bodies.length ? 'The list is closed. Ask the Session Clerk to change it.' : `Each group sends ${v.conf.perBody} and each committee ${v.conf.perCommittee || v.conf.perBody}${v.conf.delegatesDue ? `, named by ${esc(long(v.conf.delegatesDue))}` : ''}.`}${m.arrivals ? ' On the day, this page becomes the register of arrivals.' : ''}</p>` : ''}
      <div class="cc-bar"><input class="grow" type="search" id="ccFind" placeholder="Find a name, committee or group" aria-label="Find a delegate" value="${esc(find)}">${may ? btn('adddel', register ? 'Add somebody' : m.manager ? 'Add a person' : 'Name a delegate', '', 'primary') : ''}${m.manager && !fin ? btn('filldel', 'Bring in the Session and the heads') : ''}</div>${fin ? FINAL : ''}
      <ul class="cc-list" id="ccPeople" style="margin-top:10px;">${v.delegates.map(row).join('') || `<li class="sub">Nobody is on the list yet.${m.manager ? ' “Bring in the Session and the heads” adds the ministers, catechists and presbyters, and the chairperson, secretary and other officers of each committee and group.' : ''}</li>`}</ul><p class="sub" id="ccNone" hidden>Nobody on the list matches.</p></div>`;
  }
  // The roll call: a number for each body, typed while it is being called.
  const mayRoll = () => v.sat && (v.me.arrivals || v.me.minutes) && v.conf.minutesStatus !== 'final';
  function rollCard() {
    const may = mayRoll(), rc = v.conf.rollCall || {};
    return `<div class="card" id="ccRoll"><div class="section-title"><h3>Roll of delegates</h3><span class="cc-state" data-state role="status"></span></div>
      <p class="sub">${may ? 'As each name is called, type the number present. It is saved as you go. “Registered” is counted from the register, so it grows as people arrive. The minutes show both.' : v.sat ? '' : 'On the day, each name below gets a box to type the number present as it is called.'}</p>
      <div class="cc-bar">${may ? `<label for="ccRollTime">Time of the roll call</label><input type="time" id="ccRollTime" value="${esc(rc.time || '')}" style="width:auto;">` : rc.time ? `<span class="sub">Taken at ${clock(rc.time)}</span>` : ''}</div>
      <ul class="cc-list cc-roll">${v.roll.map(r => `<li><span class="who"><b>${esc(r.name)}</b><span>${r.expected} expected, ${r.present} registered</span></span>${may ? `<input type="number" inputmode="numeric" min="0" max="9999" data-roll="${esc(r.key)}" aria-label="Number present: ${esc(r.name)}" value="${r.called ?? ''}">` : v.sat ? `<b class="mono">${r.called ?? 'Not called'}</b>` : ''}</li>`).join('')}
        <li><span class="who"><b>Total</b><span>${v.roll.reduce((n, r) => n + r.expected, 0)} expected, ${v.roll.reduce((n, r) => n + r.present, 0)} registered</span></span>${v.sat ? `<b class="mono" id="ccCalled">${v.roll.reduce((n, r) => n + (r.called || 0), 0)}</b>` : ''}</li></ul></div>`;
  }
  function wireRoll() {
    const card = $('ccRoll'); if (!card || !mayRoll()) return;
    const saved = new Map(v.roll.map(r => [r.key, String(r.called ?? '')])), boxes = [...card.querySelectorAll('[data-roll]')];
    let timeWas = (v.conf.rollCall || {}).time || '', byItself = false;
    const fill = r => { // what others typed meanwhile comes in; what is being typed here stays
      boxes.forEach(b => { const now = String(r.rollCall.counts[b.dataset.roll] ?? ''); if (b.value === (sent.counts[b.dataset.roll] ?? saved.get(b.dataset.roll))) b.value = now; saved.set(b.dataset.roll, now); });
      const t = $('ccRollTime'), time = r.rollCall.time || ''; if (t.value === (sent.time ?? timeWas)) { t.value = time; byItself = false; } timeWas = time; total();
    };
    let sent = { counts: {} };
    const total = () => { $('ccCalled').textContent = boxes.reduce((n, b) => n + (Number(b.value) || 0), 0); };
    card.addEventListener('input', e => {
      total(); const t = $('ccRollTime'); if (e.target === t) byItself = false;
      // The first number typed sets the time, unless somebody has given it.
      if (e.target.dataset.roll && !t.value && ![...saved.values()].some(Boolean)) { const n = new Date(); t.value = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; byItself = true; }
    });
    auto(card, { path: '/roll', rev: 0, read: () => (sent = { ...($('ccRollTime').value !== timeWas ? { time: $('ccRollTime').value, autoTime: byItself } : {}), counts: Object.fromEntries(boxes.filter(b => b.value !== saved.get(b.dataset.roll)).map(b => [b.dataset.roll, b.value])) }),
      after: r => { fill(r); v.roll.forEach(x => { x.called = r.rollCall.counts[x.key] ?? null; }); v.conf.rollCall = r.rollCall; } });
  }
  const FINAL = '<p class="sub" style="margin-top:10px;">The minutes are final, so this can no longer be changed. To change it, open the minutes again.</p>';
  function filterList() {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
    document.querySelectorAll('#ccPeople [data-name]').forEach(li => { const on = words.every(w => li.dataset.name.includes(w)); li.style.display = on ? '' : 'none'; if (on) n++; });
    if ($('ccNone')) $('ccNone').hidden = n > 0 || !v.delegates.length;
  }
  async function addPerson() {
    const m = v.me, all = m.manager || (v.sat && m.arrivals);
    const places = [...(all && !m.manager ? [...new Map(v.delegates.filter(d => d.bodyId).map(d => [`${d.bodyType}:${d.bodyId}`, d.bodyName]))] : m.bodies.map(b => [`${b.type}:${b.id}`, b.name])), ...(all ? [['presbyter:', 'Presbyters'], ['agent:', 'Agents (ministers and catechists)'], ['office:', 'Another office (Internal Auditor, Legal Adviser, Choir Master…)'], ['administration:', 'Church Administration'], ['guest:', 'In attendance (guest)']] : [])];
    let place = places.length === 1 ? places[0][0] : '';
    if (!place) { const r = await ask('Who are they there for?', [{ name: 'place', label: 'Committee, group or office', type: 'pick', options: places, blank: 'Choose' }], { okText: 'Next', send: async x => { if (!x.place) throw new Error('Choose one.'); return x; } }); if (!r) return; place = r.place; }
    const [bodyType, bodyId] = place.split(':'), b = m.bodies.find(x => x.type === bodyType && String(x.id) === bodyId);
    const taken = new Set(v.delegates.map(d => d.name.toLowerCase())), list = ((b && b.members) || []).filter(x => !taken.has(x.name.toLowerCase()));
    const ok = await ask(`Add a person${b ? ` for ${b.name}` : ''}`, [...(list.length ? [{ name: 'memberId', label: 'From the list of members', type: 'pick', options: list.map(x => [x.id, `${x.name}${x.position && x.position !== 'Member' ? `, ${x.position}` : ''}`]), blank: 'Somebody not on the list' }] : []),
      { name: 'name', label: list.length ? 'Or type the name' : 'Name' }, { name: 'position', label: bodyType === 'office' ? 'Office' : 'Position', hint: bodyType === 'office' ? '' : 'Left empty, it is the one on the list' }], { okText: 'Add', send: async x => {
      const body = { ...x, bodyType, bodyId, present: v.sat && m.arrivals };
      try { return await put('/delegates', body, 'POST'); } catch (e) {
        if (!(e.data && e.data.similar) || !await confirmDialog(`${e.message} Is this somebody else?`, { title: 'The names are alike', okText: 'Yes, add them' })) throw e;
        return put('/delegates', { ...body, force: true }, 'POST');
      }
    } });
    if (ok) { toast('Added'); again(); }
  }
  async function changePerson(d) {
    const ok = await ask(d.name, [{ name: 'name', label: 'Name', value: d.name }, { name: 'position', label: 'Position', value: d.position }, { name: 'designation', label: 'Comes as', type: 'pick', options: v.kinds.designations.map(x => [x, x]), value: d.designation },
      { name: 'userId', label: 'Login', type: 'pick', options: v.accounts.map(a => [a.id, a.name]), blank: 'No login', value: d.userId || '', hint: 'With a login they can read their group’s papers in the app and help write its report' },
      { name: 'workshopId', label: 'Workshop group', type: 'pick', options: v.workshops.map(w => [w.id, w.name]), blank: 'None', value: d.workshopId || '' }, { name: 'remove', label: 'Take this person off the list', type: 'check' }],
    { send: async x => { const { remove, ...rest } = x; if (remove) return put(`/delegates/${d.id}`, undefined, 'DELETE'); return put(`/delegates/${d.id}`, rest); } });
    if (ok) again();
  }

  // ---- Workshop groups ------------------------------------------------------------------------
  const STATUS = w => (w.status === 'submitted' ? '<span class="badge badge-done">Sent in</span>' : w.reviewed ? `<span class="badge badge-progress">${w.reviewed} of ${w.papers} reviewed</span>` : '<span class="badge badge-idle">Not started</span>');
  function workshops() {
    if (group) return groupPage();
    const fin = v.conf.minutesStatus === 'final';
    const m = v.me, list = m.manager ? v.workshops : v.workshops.filter(w => w.canRead).sort((a, b) => (b.id === m.workshopId) - (a.id === m.workshopId));
    if (!m.manager) return `<div class="cc-groups">${list.map(w => `<div class="card"><div class="section-title"><h3>${esc(w.name)}</h3>${STATUS(w)}</div>${btn('group', w.canWrite ? 'Write the report' : 'Open the report', `data-id="${w.id}"`, 'primary')}</div>`).join('')}</div>`;
    const spare = v.delegates.filter(d => !d.workshopId && d.designation === 'Delegate' && d.bodyType !== 'agent' && !/session clerk/i.test(d.position)), loose = v.papers.filter(p => !p.workshopId && (['report', 'accounts', 'clerk'].includes(p.kind) || p.slot === 'district-minister'));
    return `<div class="card"><div class="section-title"><h3>${list.length ? plural(list.length, 'group') : 'Make the workshop groups'}</h3></div>
      <p class="sub">The app can share out the delegates and the papers. One group takes all the accounts, the sizes are kept even, and nobody is put with their own committee’s or group’s report if it can be avoided. You then move anybody you like and choose who leads.</p>
      <div class="cc-bar">${fin ? '' : `${btn('suggest', list.length ? 'Share out whoever is left' : 'Suggest the groups', '', 'primary')}${list.length ? btn('restart', 'Start again') + btn('addgroup', 'Add a group') : ''}${list.length && !v.conf.groupsShared ? btn('share', 'Share with the members', 'data-what="groups" data-on="1"') : ''}`}${list.some(w => w.status === 'submitted') ? btn('show', 'Show the reports on a screen') : ''}</div>${fin ? FINAL : ''}
      ${spare.length && list.length ? `<div class="cc-warn">${plural(spare.length, 'delegate')} not in a group: ${esc(spare.slice(0, 8).map(d => d.name).join(', '))}${spare.length > 8 ? ' and others' : ''}.</div>` : ''}${loose.length && list.length ? `<div class="cc-warn">${plural(loose.length, 'paper')} nobody is reviewing: ${esc(loose.slice(0, 8).map(p => p.title).join(', '))}${loose.length > 8 ? ' and others' : ''}.</div>` : ''}
      ${(v.clashes || []).length ? `<div class="cc-warn">Reviewing a report of a body they belong to: ${esc([...new Set(v.clashes.map(c => `${c.name} (${c.paper})`))].slice(0, 10).join('; '))}${v.clashes.length > 10 ? '; and others' : ''}.</div>` : ''}</div>
      <div class="cc-groups">${list.map(w => { const people = inGroup(w.id), pick = role => `<select data-lead="${role}" data-id="${w.id}" aria-label="${role === 'chair' ? 'Chairperson' : 'Secretary'} of ${esc(w.name)}"${fin ? ' disabled' : ''}>${opt(people.map(d => [d.id, d.name]), (people.find(d => d.workshopRole === role) || {}).id, 'Choose')}</select>`;
        return `<div class="card"><div class="section-title"><h3>${esc(w.name)}</h3>${STATUS(w)}</div>
          <div class="field"><label>Chairperson</label>${pick('chair')}</div><div class="field"><label>Secretary</label>${pick('secretary')}</div>${people.length && !people.some(d => d.login) ? '<div class="cc-warn">Nobody here has a login, so nobody can write the report in the app. Link a login under Delegates, or type it for them.</div>' : ''}
          <p class="cc-mini">${plural(people.length, 'member')}</p><ul>${people.map(d => `<li><span>${esc(d.name)} <span class="sub">${esc(d.bodyName)}</span></span>${fin ? '' : btn('editdel', 'Move', `data-id="${d.id}" aria-label="Move ${esc(d.name)}"`)}</li>`).join('')}</ul>
          <p class="cc-mini">${plural(w.papers, 'paper')}</p><ul>${v.papers.filter(p => p.workshopId === w.id).map(p => `<li><span>${esc(p.title)}</span>${p.state === 'waiting' ? '<span class="badge badge-attention">Not in</span>' : ''}</li>`).join('')}</ul>
          <div class="cc-bar" style="margin-top:12px;">${btn('group', 'Report', `data-id="${w.id}"`, 'primary')}${btn('pack', 'Papers in one PDF', `data-id="${w.id}"`)}${btn('wa', 'Copy a message', `data-id="${w.id}"`)}${fin ? '' : btn('namegroup', 'Rename', `data-id="${w.id}"`)}${fin || w.reviewed || w.status === 'submitted' ? '' : btn('delgroup', 'Remove', `data-id="${w.id}"`)}</div></div>`; }).join('')}</div>`;
  }
  function groupPage() {
    const g = group, edit = g.canWrite, lead = v.me.manager || (v.me.delegate && v.me.workshopId === g.id && v.me.delegate.workshopRole);
    const box = (id, label, val, rows) => (edit ? `<div class="field cc-q"><label for="${id}">${esc(label)}</label><textarea id="${id}" rows="${rows}">${esc(val)}</textarea></div>` : `<p class="cc-mini">${esc(label)}</p><p style="white-space:pre-wrap; margin:0 0 12px;">${esc(val) || '<span class="sub">Nothing written</span>'}</p>`);
    const who = role => (g.members.find(x => x.role === role) || {}).name || 'not chosen yet';
    return `<div class="card"><div class="cc-bar">${v.me.manager || v.workshops.filter(w => w.canRead).length > 1 ? btn('groups', 'All the groups') : ''}<span class="grow"></span>${btn('grouppdf', 'PDF')}${btn('groupword', 'Word')}${v.me.manager || v.me.workshopId === g.id ? btn('pack', 'Papers in one PDF', `data-id="${g.id}"`) : ''}${btn('show', 'Show on a screen', `data-id="${g.id}"`)}</div>
      <div class="section-title" style="margin-top:14px;"><h3>${esc(g.name)} workshop group</h3>${STATUS(g)}</div><p class="sub">Chairperson: ${esc(who('chair'))}. Secretary: ${esc(who('secretary'))}. Members: ${esc(g.members.filter(x => !x.role).map(x => x.name).join(', ')) || 'none'}.</p>
      ${g.status === 'submitted' ? `<p class="sub">Sent in by ${esc(g.submittedBy)} on ${fmtDate(g.submittedAt)}.</p>` : `<p class="sub">Read each paper, then answer the questions. Write each point on a line of its own; the app numbers them. Where there is nothing to say, write Nil. What you type is saved as you go.${v.conf.reviewsDue ? ` Due by ${esc(long(v.conf.reviewsDue))}.` : ''}</p>`}</div>
      <div class="card">${g.reviews.length ? g.reviews.map(r => `<details class="cc-fold" data-review="${r.paperId}"><summary><b>${esc(r.title)}</b><span class="badge ${r.state === 'waiting' ? 'badge-attention' : Object.values(r.answers).some(Boolean) ? 'badge-done' : 'badge-idle'}" data-badge>${r.state === 'waiting' ? 'Not in yet' : Object.values(r.answers).some(Boolean) ? 'Written' : 'To do'}</span></summary><div class="in">
        <div class="cc-bar" style="margin-bottom:12px;">${r.canOpen ? btn('paper', 'Read the paper', `data-id="${r.paperId}" data-title="${esc(r.title)}"`, 'primary') : '<span class="sub">This paper is not in yet. It will open here when it is.</span>'}<span class="cc-state" data-state role="status"></span></div>${r.questions.map(([k, q], i) => box(`r${r.paperId}-${k}`, `${i + 1}. ${q}`, r.answers[k] || '', 3)).join('')}</div></details>`).join('') : '<p class="sub">No papers have been given to this group yet.</p>'}</div>
      <div class="card" id="ccWords"><div class="section-title"><h3>For the whole Conference</h3><span class="cc-state" data-state role="status"></span></div>${box('ccGeneral', 'General recommendations', g.general, 4)}${box('ccDecisions', 'Decisions the group wants the Conference to take (for example, that an account be accepted)', g.decisions, 4)}
      ${edit ? (lead ? btn('submit', 'Send the report in', 'big', 'primary') : '<p class="sub">When it is finished, the chairperson or secretary sends it in.</p>') : g.status === 'submitted' && v.me.manager && v.conf.minutesStatus !== 'final' ? btn('reopen', 'Open it again for changes') : ''}</div>`;
  }
  function wireGroup() {
    if (!group.canWrite) return;
    group.reviews.forEach(r => { const el = host.querySelector(`[data-review="${r.paperId}"]`);
      auto(el, { path: `/workshops/${group.id}/reviews/${r.paperId}`, rev: r.rev, read: () => ({ answers: Object.fromEntries(r.questions.map(([k]) => [k, $(`r${r.paperId}-${k}`).value])) }),
        after: () => { const b = el.querySelector('[data-badge]'), on = r.questions.some(([k]) => $(`r${r.paperId}-${k}`).value.trim()); if (r.state !== 'waiting') { b.textContent = on ? 'Written' : 'To do'; b.className = `badge ${on ? 'badge-done' : 'badge-idle'}`; } } }); });
    auto($('ccWords'), { path: `/workshops/${group.id}/words`, rev: group.rev, read: () => ({ general: $('ccGeneral').value, decisions: $('ccDecisions').value }) });
  }
  // The reports on the hall's screen, a few points at a time.
  async function show(ids) {
    const lines = t => String(t || '').split('\n').map(s => s.trim().replace(/^(?:[-•*]|\(?\d{1,2}[.)]|\(?[A-Za-z][.)])\s+/, '')).filter(s => s && !/^(nil|none|n\/a)\.?$/i.test(s));
    const slides = [], got = [];
    for (const id of ids) { const g = await run(() => api(url(`/workshops/${id}`))); if (!g) return; got.push(g); }
    got.forEach(g => {
      const who = r => (g.members.find(x => x.role === r) || {}).name;
      slides.push({ top: `${v.name}`, h: `${g.name} workshop group`, p: [who('chair') && `Chairperson: ${who('chair')}`, who('secretary') && `Secretary: ${who('secretary')}`].filter(Boolean) });
      const add = (h, sub, list) => { for (let i = 0; i < list.length;) { const from = i; let size = 0; while (i < list.length && i - from < 5 && (i === from || size + list[i].length < 420)) size += list[i++].length; slides.push({ top: `${g.name} workshop group`, h, sub, list: list.slice(from, i), start: from + 1 }); } };
      g.reviews.forEach(r => r.questions.forEach(([k, , short]) => add(r.title, short, lines(r.answers[k]))));
      add('General recommendations', '', lines(g.general)); add('Decisions for the Conference', '', lines(g.decisions));
    });
    const o = document.createElement('div'); o.className = 'cc-show'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Workshop reports'); let n = 0;
    const back = document.activeElement;
    o.innerHTML = '<div class="top"></div><div class="mid" aria-live="polite"></div><div class="foot"><span></span><button type="button" data-s="x">Close</button><button type="button" data-s="-1">Back</button><button type="button" data-s="1">Next</button></div>';
    const paint = () => { const s = slides[n]; o.querySelector('.top').textContent = s.top; o.querySelector('.mid').innerHTML = `<div><h2>${esc(s.h)}</h2>${s.sub ? `<h4>${esc(s.sub)}</h4>` : ''}${(s.p || []).map(x => `<p>${esc(x)}</p>`).join('')}${s.list ? `<ol start="${s.start}">${s.list.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}</div>`; o.querySelector('.mid').scrollTop = 0; o.querySelector('.foot span').textContent = `${n + 1} of ${slides.length}`; o.querySelector('[data-s="-1"]').disabled = !n; o.querySelector('[data-s="1"]').disabled = n === slides.length - 1; };
    const go = d => { n = Math.max(0, Math.min(slides.length - 1, n + d)); paint(); };
    const close = () => { document.removeEventListener('keydown', key, true); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); o.remove(); if (back && back.isConnected) back.focus(); };
    const key = e => { if (e.key === 'Escape') close(); else if (['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && e.target.tagName !== 'BUTTON')) go(1); else if (['ArrowLeft', 'PageUp'].includes(e.key)) go(-1); else if (e.key === 'Tab') { const b = [...o.querySelectorAll('button:not(:disabled)')], i = b.indexOf(document.activeElement); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); } else return; e.preventDefault(); e.stopPropagation(); };
    o.shut = close;
    o.onclick = e => { const s = e.target.closest('[data-s]'); if (s) { if (s.dataset.s === 'x') close(); else go(Number(s.dataset.s)); } };
    document.addEventListener('keydown', key, true); document.body.appendChild(o); paint(); o.querySelector('[data-s="1"]').focus();
    if (o.requestFullscreen) o.requestFullscreen().catch(() => {});
  }

  // ---- Papers -------------------------------------------------------------------------------
  function papers() {
    const m = v.me, list = m.manager ? v.papers : v.papers.filter(p => p.canOpen || p.mine);
    const fin = v.conf.minutesStatus === 'final', shut = p => fin && p.workshopId;
    const row = (p, i) => `<li><span class="who"><b>${esc(p.title)}</b><span>${esc(v.kinds.papers[p.kind])}${p.fileName ? `, ${esc(p.fileName)}` : ''}${m.manager && !p.inBrochure ? ', left out of the brochure' : ''}</span></span>
      <span class="badge ${p.state === 'waiting' ? 'badge-attention' : 'badge-done'}">${p.state === 'waiting' ? (p.kind === 'report' ? 'Not submitted' : 'Not in') : p.state === 'page' ? 'From the app' : 'In'}</span>
      ${m.manager && v.workshops.length ? `<select data-paper="${p.id}" aria-label="Group reviewing ${esc(p.title)}" style="max-width:150px;"${fin ? ' disabled' : ''}>${opt(v.workshops.map(w => [w.id, w.name]), p.workshopId, 'No group')}</select>` : ''}
      ${p.canOpen ? btn('paper', 'Read', `data-id="${p.id}" data-title="${esc(p.title)}" aria-label="Read ${esc(p.title)}"`) : ''}${p.kind === 'clerk' && m.manager ? '<a class="btn btn-secondary btn-sm" href="/clerk-report.html">Write it</a>' : ''}
      ${(m.manager && !shut(p)) || (p.kind === 'accounts' && p.mine && !v.conf.brochureShared && !v.sat) ? btn('file', p.source === 'file' ? 'Change the PDF' : 'Put in a PDF', `data-id="${p.id}" aria-label="PDF for ${esc(p.title)}"`) : ''}${m.manager ? (shut(p) ? '' : btn('editpaper', 'More', `data-id="${p.id}" aria-label="More for ${esc(p.title)}"`)) + `<span class="cc-acts"><button type="button" data-do="up" data-id="${p.id}" aria-label="Move ${esc(p.title)} up"${i ? '' : ' disabled'}>↑</button><button type="button" data-do="down" data-id="${p.id}" aria-label="Move ${esc(p.title)} down"${i === list.length - 1 ? ' disabled' : ''}>↓</button></span>` : ''}</li>`;
    return `<div class="card"><div class="section-title"><h3>${m.manager ? 'Papers for the Conference' : 'Papers open to you'}</h3></div>${m.manager ? `<p class="sub">This is the brochure, in order. A committee’s or group’s annual report comes in by itself when it submits it. Put in accounts and addresses as PDF, or type an address under “More”. Each group’s secretary can put in its own accounts.</p><div class="cc-bar">${btn('brochure', 'Make the brochure', '', 'primary')}${btn('addpaper', 'Add a paper')}${btn('fillpapers', 'Add any committee or group missing')}</div>${fin ? '<p class="sub" style="margin-top:10px;">The minutes are final. Papers a workshop group reviewed are part of them, so those can no longer be changed.</p>' : ''}` : ''}<ul class="cc-list" style="margin-top:10px;">${list.map(row).join('') || '<li class="sub">Nothing is open to you yet.</li>'}</ul></div>`;
  }
  function pickFile(p) {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf,.pdf';
    i.onchange = async () => {
      if (!i.files[0]) return; const f = new FormData(); f.append('file', i.files[0]);
      loaderStart();
      await run(async () => { const r = await fetch(`/api${url(`/papers/${p.id}/file`)}`, { method: 'POST', body: f, credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The file could not be sent.'); }, 'It is in');
      loaderStop(); again();
    };
    i.click();
  }
  async function morePaper(p) {
    const ok = await ask(p.title, [{ name: 'title', label: 'Title', value: p.title }, { name: 'inBrochure', label: 'Put it in the brochure', type: 'check', value: p.inBrochure },
      ...(['address', 'other'].includes(p.kind) ? [...(p.source === 'file' ? [] : [{ name: 'author', label: 'By', value: p.author || '' }]), { name: 'text', label: 'Type or paste it here, if there is no PDF', type: 'area', rows: 9, value: p.text || '', hint: p.source === 'file' ? 'Typing here takes the place of the PDF' : '' }] : []),
      ...(p.source === 'file' ? [{ name: 'unfile', label: 'Take the PDF out', type: 'check' }] : []), { name: 'remove', label: 'Remove this paper from the list', type: 'check' }],
    { send: async x => { const { remove, unfile, ...rest } = x; if (remove) return put(`/papers/${p.id}`, undefined, 'DELETE'); if (p.source === 'file' && !rest.text) delete rest.text; const r = await put(`/papers/${p.id}`, rest); if (unfile && !rest.text) await put(`/papers/${p.id}/file`, undefined, 'DELETE'); return r; } });
    if (ok) again();
  }

  // ---- Order of proceedings --------------------------------------------------------------------
  function programme() {
    const c = v.conf, rows = c.programme || [];
    if (!v.me.manager) return `<div class="card"><div class="cc-bar" style="margin-bottom:10px;">${btn('progpdf', 'PDF')}</div><table><thead><tr><th>Time</th><th>Item</th><th>Responsible</th></tr></thead><tbody>${rows.map(r => `<tr><td class="mono">${clock(r.time)}</td><td>${esc(r.item)}</td><td>${esc(r.who)}</td></tr>`).join('')}</tbody></table></div>`;
    return `<div class="card"><div class="section-title"><h3>Order of proceedings</h3></div><p class="sub">Started from last year’s. Leave the time empty where items follow one another.</p><div id="ccProg">${rows.map(progRow).join('')}</div><div class="cc-bar" style="margin-top:12px;">${btn('progsave', 'Save', '', 'primary')}${btn('progadd', 'Add an item')}${btn('progpdf', 'PDF')}${btn('progword', 'Word')}</div></div>`;
  }
  const progRow = r => `<div class="cc-prog"><input type="time" aria-label="Time" value="${esc(r.time)}"><input class="se" aria-label="Part" placeholder="Part (optional)" value="${esc(r.section)}"><input class="it" aria-label="Item" placeholder="Item" value="${esc(r.item)}"><input class="wh" aria-label="Responsible" placeholder="Responsible" value="${esc(r.who)}" list="ccNames"><span class="acts cc-acts"><button type="button" data-do="pup" aria-label="Move up">↑</button><button type="button" data-do="pdown" aria-label="Move down">↓</button><button type="button" data-do="pdel" aria-label="Remove">×</button></span></div>`;
  const readProg = () => [...document.querySelectorAll('#ccProg .cc-prog')].map(el => ({ time: el.querySelector('[type=time]').value, section: el.querySelector('.se').value, item: el.querySelector('.it').value, who: el.querySelector('.wh').value }));
  let progTyped = false;
  const typed = window.pageUnsaved; // what saves itself
  window.pageUnsaved = () => typed() || (progTyped && tab === 'programme');
  const leaveProg = async () => { if (!progTyped || tab !== 'programme') return true; if (!await confirmDialog('The order of proceedings is not saved. Leave it?', { okText: 'Leave it' })) return false; progTyped = false; return true; };

  // ---- Minutes ---------------------------------------------------------------------------------
  const AUTO = { roll: 'The app adds the roll as it was typed under Roll call, with the time, beside the number who had registered by the end.', matters: 'The app adds the table of matters arising and their responses, from Decisions.', workshops: 'The app adds each group’s chairperson and secretary, and the motions recorded under it in Decisions. The full reports go in Appendix B.', motions: 'The app adds the motions that did not come from a workshop group, from Decisions.', remission: 'The app adds the motions marked for the District Session, from Decisions.', recommendations: 'The app adds the numbered list of recommendations the Conference accepted, from Decisions. Read them back here, and record who moved and seconded them.' };
  function minutes() {
    const c = v.conf, locked = c.minutesStatus === 'final', dis = locked ? ' disabled' : '';
    const people = (id, s) => `<div class="field-row"><div class="field"><label for="${id}-m">Moved by</label><input id="${id}-m" list="ccNames" autocomplete="off" value="${esc(s.movedBy || '')}"${dis}></div><div class="field"><label for="${id}-s">Seconded by</label><input id="${id}-s" list="ccNames" autocomplete="off" value="${esc(s.secondedBy || '')}"${dis}></div></div>`;
    const sec = (s, i) => { const on = s.body || s.movedBy || s.time; return `<details class="cc-fold" data-sec="${s.id}"><summary><b>${esc(s.title)}</b><span class="badge ${on ? 'badge-done' : 'badge-idle'}">${on ? 'Written' : s.auto ? 'Fills itself' : 'Empty'}</span></summary><div class="in">
      ${s.auto === 'departed' ? `<p class="sub">${v.departed ? `The app adds the ${plural(v.departed, 'name')} on the register of the departed for ${year}.` : 'Names of members who died in the year are taken from the church registers.'}</p>` : AUTO[s.auto] ? `<p class="sub">${AUTO[s.auto]}</p>` : ''}
      <div class="field" style="max-width:190px;"><label for="s${s.id}-t">Time</label><input type="time" id="s${s.id}-t" value="${esc(s.time)}"${dis}></div><div class="field"><label for="s${s.id}-b">What happened</label><textarea id="s${s.id}-b" rows="5"${dis}>${esc(s.body)}</textarea></div>${s.motion ? people(`s${s.id}`, s) : ''}
      <div class="cc-bar"><span class="cc-state grow" data-state role="status"></span>${locked ? '' : `<span class="cc-acts"><button type="button" data-do="secup" data-id="${s.id}" aria-label="Move ${esc(s.title)} up"${i ? '' : ' disabled'}>↑</button><button type="button" data-do="secdown" data-id="${s.id}" aria-label="Move ${esc(s.title)} down"${i === v.sections.length - 1 ? ' disabled' : ''}>↓</button></span>${btn('secadd', 'Add a heading below', `data-id="${s.id}"`)}${String(s.key).startsWith('own-') ? btn('secdel', 'Remove', `data-id="${s.id}"`) : ''}`}</div></div></details>${s.auto === 'workshops' ? v.workshops.map(w => { const p = w.presentation || {}; return `<details class="cc-fold" data-pres="${w.id}" style="margin-left:22px;"><summary><b>${esc(w.name)} group’s presentation</b><span class="badge ${p.presenter || p.comments ? 'badge-done' : 'badge-idle'}">${p.presenter || p.comments ? 'Written' : 'Empty'}</span></summary><div class="in"><div class="field"><label for="p${w.id}-p">Presented by</label><input id="p${w.id}-p" list="ccNames" autocomplete="off" value="${esc(p.presenter || '')}"${dis}></div>${people(`p${w.id}`, p)}<div class="field"><label for="p${w.id}-c">Comments and discussion</label><textarea id="p${w.id}-c" rows="5"${dis}>${esc(p.comments || '')}</textarea></div><span class="cc-state" data-state role="status"></span></div></details>`; }).join('') : ''}`; };
    return `<div class="card"><div class="section-title"><h3>Minutes</h3><span class="badge ${locked ? 'badge-done' : 'badge-progress'}">${locked ? 'Final' : 'Draft'}</span></div><p class="sub">${locked ? 'The minutes are final, so nothing in them can be changed until they are opened again.' : 'Write under the headings as the Conference goes on. What you type is saved as you go.'} A heading with nothing under it is left out. Appendix A (who attended) and Appendix B (the workshop reports) are added by the app.</p>
      <div class="cc-bar">${btn('minpdf', 'PDF', '', 'primary')}${btn('minword', 'Word')}${v.me.manager ? (locked ? btn('mindraft', 'Open again for changes') + btn('share', c.minutesShared ? 'Stop sharing' : 'Share with the delegates', `data-what="minutes" data-on="${c.minutesShared ? '' : '1'}"`) : v.sat ? btn('minfinal', 'Mark as final') : '') : ''}</div></div>
      <div class="card">${v.sections.map(sec).join('')}</div>
      <div class="card" id="ccSign"><div class="section-title"><h3>Signatures</h3><span class="cc-state" data-state role="status"></span></div><div class="field"><label for="ccRec">Recorded by (one name on each line)</label><textarea id="ccRec" rows="3"${dis}>${esc(c.recordedBy)}</textarea></div><div class="field"><label for="ccConf">Confirmed by</label><input id="ccConf" list="ccNames" value="${esc(c.confirmedBy)}"${dis}></div></div>`;
  }
  function wireMinutes() {
    if (v.conf.minutesStatus === 'final') return;
    v.sections.forEach(s => auto(host.querySelector(`[data-sec="${s.id}"]`), { after: () => { const b = host.querySelector(`[data-sec="${s.id}"] summary .badge`); const on = ['t', 'b', 'm'].some(k => $(`s${s.id}-${k}`) && $(`s${s.id}-${k}`).value.trim()); b.textContent = on ? 'Written' : s.auto ? 'Fills itself' : 'Empty'; b.className = `badge ${on ? 'badge-done' : 'badge-idle'}`; }, path: `/sections/${s.id}`, rev: s.rev || 0, read: () => ({ time: $(`s${s.id}-t`).value, body: $(`s${s.id}-b`).value, ...(s.motion ? { movedBy: $(`s${s.id}-m`).value, secondedBy: $(`s${s.id}-s`).value } : {}) }) }));
    v.workshops.forEach(w => auto(host.querySelector(`[data-pres="${w.id}"]`), { path: `/workshops/${w.id}/presentation`, rev: (w.presentation || {}).rev || 0, read: () => ({ presenter: $(`p${w.id}-p`).value, movedBy: $(`p${w.id}-m`).value, secondedBy: $(`p${w.id}-s`).value, comments: $(`p${w.id}-c`).value }) }));
    const had = { recordedBy: v.conf.recordedBy || '', confirmedBy: v.conf.confirmedBy || '' }, now = () => ({ recordedBy: $('ccRec').value, confirmedBy: $('ccConf').value });
    let sent = {}; // only the box that changed goes, so two people can fill one each
    auto($('ccSign'), { path: '/minutes', rev: 0, read: () => (sent = Object.fromEntries(Object.entries(now()).filter(([k, x]) => x !== had[k]))), after: () => Object.assign(had, sent) });
  }

  // ---- Decisions ---------------------------------------------------------------------------------
  const TONE = { pending: 'badge-idle', carried: 'badge-done', amended: 'badge-done', lost: 'badge-critical', withdrawn: 'badge-idle', upheld: 'badge-done', declined: 'badge-critical', deferred: 'badge-attention' };
  function decisions() {
    const m = v.me, locked = v.conf.minutesStatus === 'final', edit = m.minutes && !locked, fresh = (v.fromGroups || []).filter(r => !r.taken), gname = id => (v.workshops.find(w => w.id === Number(id)) || {}).name;
    const dec = (d, i) => `<div class="cc-dec"><p><b>${i + 1}.</b> ${esc(d.text)}</p>${d.amendment ? `<p class="sub">As amended: ${esc(d.amendment)}</p>` : ''}<p class="sub">${esc([d.workshopId && gname(d.workshopId) ? `From the ${gname(d.workshopId)} group${d.about ? ` (${d.about})` : ''}` : '', d.movedBy && `moved by ${d.movedBy}`, d.secondedBy && `seconded by ${d.secondedBy}`, d.votesFor !== '' && d.votesFor != null && `${plural(Number(d.votesFor), 'vote')} for`, d.votesAgainst !== '' && d.votesAgainst != null && `${d.votesAgainst} against`].filter(Boolean).join(', '))}</p>
      ${d.answer ? `<p>Session: ${esc(d.sessionText || '')} ${d.response ? `<span class="sub">${esc(d.response)}</span>` : ''}${d.owner ? ` <span class="sub">${esc(d.owner)}${d.due ? `, by ${fmtDate(d.due)}` : ''}</span>` : ''}</p>` : ''}
      <div class="cc-bar"><span class="badge ${TONE[d.outcome]}">${esc(v.kinds.outcomes[d.outcome])}</span>${d.answer ? `<span class="badge ${TONE[d.answer]}">Session: ${esc(v.kinds.answers[d.answer])}</span>` : ''}${d.forDistrict ? '<span class="badge badge-info">To the District Session</span>' : ''}${d.matterId ? '<span class="badge badge-info">On the Session’s outstanding matters</span>' : ''}
      ${edit ? btn('editdec', d.outcome === 'pending' ? 'Record the decision' : 'Change', `data-id="${d.id}"`, d.outcome === 'pending' ? 'primary' : 'secondary') : ''}${m.manager && v.sat && d.forSession && ['carried', 'amended'].includes(d.outcome) ? btn('answer', d.answer ? 'Session’s answer' : 'Record the Session’s answer', `data-id="${d.id}"`) + (d.matterId ? '' : btn('tomatter', 'Put on outstanding matters', `data-id="${d.id}"`)) : ''}${edit ? `<span class="cc-acts"><button type="button" data-do="decup" data-id="${d.id}" aria-label="Move up"${i ? '' : ' disabled'}>↑</button><button type="button" data-do="decdown" data-id="${d.id}" aria-label="Move down"${i === v.decisions.length - 1 ? ' disabled' : ''}>↓</button></span>` : ''}</div></div>`;
    return `${fresh.length && edit ? `<div class="card"><div class="section-title"><h3>Recommendations from the workshop groups</h3></div><p class="sub">Tick the ones the Conference will decide on. They move to the list below, where you record what was decided.</p><div id="ccFresh">${fresh.map(r => `<label class="cc-check"><input type="checkbox" value="${esc(r.from)}"><span>${esc(r.text)}<span class="sub" style="display:block;">${esc(r.group)}, ${esc(r.about)}</span></span></label>`).join('')}</div>${btn('take', 'Take to the Conference', '', 'primary')}</div>` : ''}
      <div class="card"><div class="section-title"><h3>Motions and decisions</h3></div><div class="cc-bar">${edit ? btn('adddec', 'Record a motion', '', 'primary') : ''}${v.canReadMinutes ? btn('recpdf', 'Recommendations to Session, PDF') + btn('recword', 'Word') : ''}${v.decisions.some(d => d.forDistrict) ? btn('distpdf', 'To the District Session, PDF') + btn('distword', 'Word') : ''}</div>${v.decisions.map(dec).join('') || `<p class="sub" style="margin-top:12px;">${v.canReadMinutes ? 'None recorded yet.' : 'They open here when the Session Clerk shares the minutes.'}</p>`}</div>
      <div class="card"><div class="section-title"><h3>Matters arising out of the last Conference</h3></div><p class="sub">What the last Conference recommended, and what has been done about each.</p>${edit ? `<div class="cc-bar">${btn('addmat', 'Type or paste them', '', v.matters.length ? 'secondary' : 'primary')}${v.lastConference || (year === 2026 && !v.matters.some(x => x.from)) ? btn('carry', 'Bring in last year’s recommendations') : ''}</div>` : ''}
      ${v.matters.map((x, i) => `<div class="cc-dec"><p><b>${i + 1}.</b> ${esc(x.issue)}</p><p class="sub" style="white-space:pre-wrap;">${esc(x.response) || 'No response written yet'}</p>${x.discussion ? `<p class="sub" style="white-space:pre-wrap;">Discussion: ${esc(x.discussion)}</p>` : ''}${x.agreed ? `<p>Agreed: ${esc(x.agreed)} <span class="sub">${esc([x.owner, x.due && `by ${fmtDate(x.due)}`].filter(Boolean).join(', '))}</span></p>` : ''}${edit ? btn('editmat', x.response ? 'Change' : 'Write the response', `data-id="${x.id}"`) : ''}</div>`).join('') || '<p class="sub" style="margin-top:12px;">None listed yet.</p>'}</div>`;
  }
  async function editDecision(d) {
    const ok = await ask(d ? 'What the Conference decided' : 'Record a motion', [{ name: 'text', label: 'The motion', type: 'area', rows: 4, value: d ? d.text : '', hint: 'Start with “That …”' }, ...(d ? [] : [{ name: 'workshopId', label: 'It came out of', type: 'pick', options: v.workshops.map(w => [w.id, `${w.name} group’s report`]), blank: 'The floor' }]),
      { name: 'movedBy', label: 'Moved by', names: 1, value: d ? d.movedBy : '' }, { name: 'secondedBy', label: 'Seconded by', names: 1, value: d ? d.secondedBy : '' }, { name: 'votesFor', label: 'Votes for (if counted)', type: 'number', min: '0', value: d ? d.votesFor : '' }, { name: 'votesAgainst', label: 'Votes against (if counted)', type: 'number', min: '0', value: d ? d.votesAgainst : '' },
      { name: 'outcome', label: 'Decision', type: 'pick', options: Object.entries(v.kinds.outcomes), value: d ? d.outcome : 'pending' }, { name: 'amendment', label: 'The words as amended, if they were', type: 'area', value: d ? d.amendment : '' }, { name: 'owner', label: 'Who will do it', names: 1, value: d ? d.owner : '' }, { name: 'due', label: 'By when', type: 'date', value: d ? d.due : '' }, { name: 'forSession', label: 'It goes to the Session as a recommendation', type: 'check', value: d ? d.forSession : true }, { name: 'forDistrict', label: 'It is remitted to the District Session', type: 'check', value: d ? d.forDistrict : false }, ...(d ? [{ name: 'remove', label: 'Remove this from the list', type: 'check' }] : [])],
    { send: x => { const { remove, ...rest } = x; if (remove) return put(`/decisions/${d.id}`, undefined, 'DELETE'); if (rest.outcome === 'amended' && !rest.amendment) throw new Error('Write the words as amended.'); return d ? put(`/decisions/${d.id}`, { ...rest, rev: d.rev || 0 }) : put('/decisions', rest, 'POST'); } });
    if (ok) again();
  }
  async function answer(d) {
    const ok = await ask('The Session’s answer', [{ name: 'answer', label: 'The Session', type: 'pick', options: Object.entries(v.kinds.answers), blank: 'Has not considered it yet', value: d.answer }, { name: 'sessionText', label: 'The recommendation as amended by the Session', type: 'area', value: d.sessionText, hint: 'Only if the Session changed the words' }, { name: 'owner', label: 'Who sees to it', value: d.owner, names: 1 }, { name: 'due', label: 'By', type: 'date', value: d.due }, { name: 'response', label: 'What has been done', type: 'area', value: d.response, hint: 'This becomes the response under Matters Arising at the next Conference' }, { name: 'done', label: 'It has been done', type: 'check', value: d.progress === 'done' }],
      { note: d.text, send: x => { const { done, ...rest } = x; return put(`/decisions/${d.id}/session`, { ...rest, progress: done ? 'done' : 'open', rev: d.rev || 0 }); } });
    if (ok) again();
  }
  function details() {
    const c = v.conf;
    return ask('The Conference', [{ name: 'date', label: 'Date', type: 'date', value: c.date }, { name: 'startTime', label: 'Starts', type: 'time', value: c.startTime }, { name: 'venue', label: 'Place', value: c.venue }, { name: 'theme', label: 'Theme', value: c.theme }, { name: 'scripture', label: 'Scripture', value: c.scripture }, { name: 'number', label: 'Which Conference (36 for the 36th)', type: 'number', value: c.number }, { name: 'delegatesDue', label: 'Delegates named by', type: 'date', value: c.delegatesDue }, { name: 'perBody', label: 'Delegates from each group', type: 'number', value: c.perBody, min: '1', max: '10' }, { name: 'perCommittee', label: 'Delegates from each committee', type: 'number', value: c.perCommittee || c.perBody, min: '1', max: '10' }, { name: 'reviewsDue', label: 'Workshop reports sent in by', type: 'date', value: c.reviewsDue }], { send: x => put('', x) });
  }
  function helpers() {
    const staff = (v.conf.staff || []).slice();
    const list = () => staff.map(s => `${(v.accounts.find(a => a.id === s.userId) || {}).name || 'Somebody'}: ${s.duties.map(d => v.kinds.duties[d].toLowerCase()).join(' and ')}`).join('. ');
    return ask('Who helps', [{ name: 'userId', label: 'Person', type: 'pick', options: v.accounts.map(a => [a.id, a.name]), blank: 'Choose' }, { name: 'arrivals', label: 'Takes the register of arrivals on the day', type: 'check' }, { name: 'minutes', label: 'Writes the minutes and records the decisions', type: 'check' }], { note: staff.length ? `Now: ${list()}. To change somebody, choose them and tick what they do. To take them off, choose them and tick nothing.` : 'Give somebody the register or the minutes, for this Conference only.',
      send: x => { if (!x.userId) throw new Error('Choose a person.'); const duties = ['arrivals', 'minutes'].filter(k => x[k]); if (!duties.length && !staff.some(s => s.userId === Number(x.userId))) throw new Error('Tick what this person does.'); return put('', { helper: { userId: Number(x.userId), duties } }); } });
  }

  // ---- Buttons ------------------------------------------------------------------------------------
  const by = (list, el) => list.find(x => x.id === Number(el.dataset.id));
  const DO = {
    reload: () => load(),
    setup: async () => { const s = v.suggest; if (await ask(`The ${s.number}${['th', 'st', 'nd', 'rd'][(s.number % 100 > 10 && s.number % 100 < 14) ? 0 : s.number % 10] || 'th'} Congregational Conference`, [{ name: 'date', label: 'Date', type: 'date', value: s.date }, { name: 'startTime', label: 'Starts', type: 'time', value: '07:00' }, { name: 'venue', label: 'Place', value: 'AOTC Chapel' }, { name: 'theme', label: 'Theme' }, { name: 'scripture', label: 'Scripture' }], { okText: 'Set it up', send: x => put('', x, 'POST') })) load(); },
    go: el => openTab(el.dataset.tabTo),
    details: async () => { if (await details()) again(); }, helpers: async () => { if (await helpers()) { toast('Saved'); again(); } },
    share: async el => {
      const on = !!el.dataset.on, what = el.dataset.what;
      if (on && what === 'groups') { const n = v.delegates.filter(d => d.workshopId && !d.login).length; if (!await confirmDialog(`Each member with a login will be told which group they are in, and can open its papers.${n ? ` ${n === 1 ? 'One person has' : `${n} people have`} no login; send them their papers on WhatsApp instead.` : ''} After this, committees and groups can no longer change their delegates themselves.`, { title: 'Share the workshop groups?', okText: 'Share' })) return; }
      if (await run(() => put('/share', { what, on }, 'POST'), r => (on ? `Shared${r.told ? `. ${plural(r.told, 'person', 'people')} told` : ''}` : 'No longer shared'))) again();
    },
    adddel: addPerson, editdel: el => changePerson(by(v.delegates, el)),
    deldel: async el => { const d = by(v.delegates, el); if (await confirmDialog(`Take ${d.name} off the list?`, { okText: 'Take off' }) && await run(() => put(`/delegates/${d.id}`, undefined, 'DELETE'))) again(); },
    filldel: async () => { const r = await run(() => put('/delegates/fill', {}, 'POST'), x => (x.added ? `${plural(x.added, 'person', 'people')} added` : 'Everybody is already on the list')); if (!r) return; await again(); if (r.similar && r.similar.length) await infoDialog(`Left out because the names are alike: ${r.similar.join('; ')}. If one of them is somebody else, use “Add a person”.`, { title: 'Check these names' }); },
    arrive: async el => {
      const d = by(v.delegates, el), on = !!el.dataset.on;
      if (!on && !await confirmDialog(`Undo ${d.name}’s arrival?`, { okText: 'Undo' })) return;
      el.disabled = true; const r = await run(() => put(`/delegates/${d.id}/arrive`, { present: on }, 'POST')); el.disabled = false; if (!r) return;
      // Only this row changes, so the list stays where it is for the next person.
      d.present = on; Object.assign(el.dataset, { on: on ? '' : '1' }); el.textContent = on ? 'Here ✓' : 'Mark here'; el.className = `btn ${on ? 'btn-secondary' : 'btn-primary'} cc-big`; el.setAttribute('aria-pressed', on);
      const t = host.querySelector('.section-title h3'); if (t) t.textContent = `${v.delegates.filter(x => x.present).length} of ${v.delegates.length} here`;
    },
    suggest: async () => { let count; if (!v.workshops.length) { if (!v.delegates.length) { toast('Put the delegates on the list first.', true); return; } const r = await ask('Suggest the workshop groups', [{ name: 'count', label: 'How many groups', type: 'number', min: '2', max: '12', value: 6, hint: 'The last Conference had six' }], { okText: 'Suggest', send: async x => x }); if (!r) return; count = Number(r.count); } if (await run(() => put('/workshops/suggest', { count }, 'POST'), r => `${plural(r.placed, 'person', 'people')} placed in ${plural(r.groups, 'group')}`)) again(); },
    restart: async () => { const r = await ask('Share everybody out again?', [{ name: 'count', label: 'How many groups', type: 'number', min: '2', max: '12', value: v.workshops.length }], { okText: 'Start again', note: 'Everybody comes out of their group, and the chairpersons and secretaries have to be chosen again.', send: x => put('/workshops/suggest', { count: Number(x.count), restart: true }, 'POST') }); if (r) again(); },
    addgroup: async () => { if (await ask('Add a workshop group', [{ name: 'name', label: 'Name' }], { okText: 'Add', send: x => put('/workshops', x, 'POST') })) again(); },
    namegroup: async el => { const w = by(v.workshops, el); if (await ask('Rename the group', [{ name: 'name', label: 'Name', value: w.name }], { send: x => put(`/workshops/${w.id}`, x) })) again(); },
    delgroup: async el => { const w = by(v.workshops, el); if (await confirmDialog(`Remove the ${w.name} group? Its members and papers will be without a group.`, { okText: 'Remove', danger: true }) && await run(() => put(`/workshops/${w.id}`, undefined, 'DELETE'))) again(); },
    group: async el => { await openOne(Number(el.dataset.id)); if (openGroup) pageView.opened(openGroup); },
    groups: () => pageView.leave(),
    grouppdf: async () => { await saveAll(); doc(`/workshops/${group.id}/report.pdf`, `${group.name} workshop group`); }, groupword: async () => { await saveAll(); doc(`/workshops/${group.id}/report.docx`, `${group.name} workshop group`); },
    pack: el => doc(`/workshops/${el.dataset.id}/pack.pdf`, 'Papers for the group'),
    wa: async el => {
      const w = by(v.workshops, el), people = inGroup(w.id), name = r => (people.find(d => d.workshopRole === r) || {}).name;
      const text = [`*${v.name}, ${long(v.conf.date)}*`, `*${w.name} workshop group*`, name('chair') && `Chairperson: ${name('chair')}`, name('secretary') && `Secretary: ${name('secretary')}`, `Members: ${people.filter(d => !d.workshopRole).map(d => d.name).join(', ')}`, `Papers to review: ${v.papers.filter(p => p.workshopId === w.id).map(p => p.title).join(', ')}`, v.conf.reviewsDue && `Please finish the report by ${long(v.conf.reviewsDue)}, in AOTC Track under Congregational Conference: ${location.origin}/conference.html`].filter(Boolean).join('\n');
      try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in WhatsApp, with the papers PDF.'); } catch (e) { await promptDialog('Copy this message', { title: w.name, defaultValue: text, multiline: true, okText: 'Done' }); }
    },
    show: async el => { await saveAll(); const ids = el.dataset.id ? [Number(el.dataset.id)] : v.workshops.filter(w => w.status === 'submitted').map(w => w.id); show(ids); },
    submit: async () => { if (!await saveAll()) { toast('Something is not saved yet. Look for the red words.', true); return; } if (!await confirmDialog('After this the report is locked. The Session Clerk can open it again.', { title: 'Send the report in?', okText: 'Send it in' })) return; if (await run(() => put(`/workshops/${group.id}/submit`, {}, 'POST'), 'Sent in')) load(); },
    reopen: async () => { if (await confirmDialog(`Open the ${group.name} group’s report again? They will have to send it in once more.`, { okText: 'Open again' }) && await run(() => put(`/workshops/${group.id}/reopen`, {}, 'POST'))) load(); },
    paper: el => doc(`/papers/${el.dataset.id}/file`, el.dataset.title), file: el => pickFile(by(v.papers, el)), editpaper: el => morePaper(by(v.papers, el)),
    addpaper: async () => { if (await ask('Add a paper', [{ name: 'title', label: 'Title' }, { name: 'kind', label: 'What it is', type: 'pick', options: [['address', 'An address'], ['accounts', 'Accounts'], ['other', 'Something else']], value: 'other' }], { okText: 'Add', send: x => put('/papers', x, 'POST') })) again(); },
    fillpapers: async () => { if (await run(() => put('/papers/fill', {}, 'POST'), r => (r.added ? `${plural(r.added, 'paper')} added` : 'Nothing is missing'))) again(); },
    up: el => movePaper(el, -1), down: el => movePaper(el, 1),
    brochure: () => { const out = v.me.manager ? v.papers.filter(p => p.inBrochure && p.state === 'waiting') : []; if (out.length) toast(`${plural(out.length, 'paper is', 'papers are')} not in yet, so the brochure leaves ${out.length === 1 ? 'it' : 'them'} out.`); doc('/brochure.pdf', `${v.name} brochure`); },
    progpdf: async () => { if (await leaveProg()) doc('/programme.pdf', 'Order of proceedings'); }, progword: async () => { if (await leaveProg()) doc('/programme.docx', 'Order of proceedings'); },
    progadd: () => { $('ccProg').insertAdjacentHTML('beforeend', progRow({ time: '', section: '', item: '', who: '' })); progTyped = true; $('ccProg').lastElementChild.querySelector('.it').focus(); },
    pup: el => { const r = el.closest('.cc-prog'); if (r.previousElementSibling) { r.parentElement.insertBefore(r, r.previousElementSibling); progTyped = true; el.focus(); } }, pdown: el => { const r = el.closest('.cc-prog'); if (r.nextElementSibling) { r.parentElement.insertBefore(r.nextElementSibling, r); progTyped = true; el.focus(); } }, pdel: el => { el.closest('.cc-prog').remove(); progTyped = true; },
    progsave: async () => { const rows = readProg(); if (rows.some(r => !r.item.trim() && (r.time || r.who.trim()))) { toast('One line has a time or a name but no item.', true); return; } if (await run(() => put('', { programme: rows, rev: v.conf.programmeRev || 0 }), 'Saved')) { progTyped = false; load(); } },
    minpdf: async () => { await saveAll(); doc('/minutes.pdf', 'Minutes of the Conference'); }, minword: async () => { await saveAll(); doc('/minutes.docx', 'Minutes of the Conference'); },
    minfinal: async () => { if (!await saveAll()) { toast('Something is not saved yet. Look for the red words.', true); return; } const p = v.decisions.filter(d => d.outcome === 'pending').length; if (await confirmDialog(`The minutes, motions and matters arising are locked until you open them again.${p ? ` ${plural(p, 'motion has', 'motions have')} no decision recorded and will be left out.` : ''}`, { title: 'Mark the minutes final?', okText: 'Mark as final' }) && await run(() => put('/minutes', { status: 'final' }))) load(); },
    mindraft: async () => { if (await confirmDialog('Open the minutes again? If they are shared, the delegates will not see them until you mark them final and share them again.', { okText: 'Open again' }) && await run(() => put('/minutes', { status: 'draft' }))) load(); },
    secup: el => moveRow('/sections/', el, -1), secdown: el => moveRow('/sections/', el, 1), decup: el => moveRow('/decisions/', el, -1), decdown: el => moveRow('/decisions/', el, 1),
    secadd: async el => { if (await ask('Add a heading', [{ name: 'title', label: 'Heading' }, { name: 'motion', label: 'It is accepted on a motion (moved and seconded)', type: 'check' }], { okText: 'Add', send: x => put('/sections', { ...x, after: Number(el.dataset.id) }, 'POST') })) again(); },
    secdel: async el => { const s = by(v.sections, el); if (await confirmDialog(`Remove “${s.title}” and what is written under it?`, { okText: 'Remove', danger: true }) && await settle() && await run(() => put(`/sections/${s.id}`, undefined, 'DELETE'))) load(); },
    take: async () => { const from = [...document.querySelectorAll('#ccFresh input:checked')].map(i => i.value); if (!from.length) { toast('Tick at least one.', true); return; } if (await run(() => put('/decisions', { from }, 'POST'), r => `${r.added} added`)) again(); },
    adddec: () => editDecision(null), editdec: el => editDecision(by(v.decisions, el)), answer: el => answer(by(v.decisions, el)),
    tomatter: async el => { if (await run(() => put(`/decisions/${el.dataset.id}/to-matters`, {}, 'POST'), 'On the Session’s outstanding matters')) again(); },
    recpdf: () => doc('/recommendations.pdf', 'Recommendations to Session'), recword: () => doc('/recommendations.docx', 'Recommendations to Session'),
    distpdf: () => doc('/remission.pdf', 'Remission to the District Session'), distword: () => doc('/remission.docx', 'Remission to the District Session'),
    addmat: async () => { if (await ask('Matters arising', [{ name: 'text', label: 'One recommendation on each line', type: 'area', rows: 10, hint: 'You can paste the numbered list from the last Conference. Put each one on a single line.' }], { okText: 'Add', send: x => put('/matters', x, 'POST') })) again(); },
    carry: async () => { if (await run(() => put('/matters', { carry: true }, 'POST'), r => (r.added ? `${r.added} brought in` : 'They are all here already'))) again(); },
    editmat: async el => { const x = by(v.matters, el); if (await ask('Matter arising', [{ name: 'issue', label: 'What the Conference recommended', type: 'area', value: x.issue }, { name: 'response', label: 'Response', type: 'area', rows: 4, value: x.response, hint: 'What has been done since the last Conference' }, { name: 'discussion', label: 'What was said on the day', type: 'area', rows: 4, value: x.discussion || '' }, { name: 'agreed', label: 'What was agreed', type: 'area', value: x.agreed || '' }, { name: 'owner', label: 'Who will do it', names: 1, value: x.owner || '' }, { name: 'due', label: 'By when', type: 'date', value: x.due || '' }, { name: 'remove', label: 'Remove this from the list', type: 'check' }], { send: y => (y.remove ? put(`/matters/${x.id}`, undefined, 'DELETE') : put(`/matters/${x.id}`, { issue: y.issue, response: y.response, discussion: y.discussion, agreed: y.agreed, owner: y.owner, due: y.due, rev: x.rev || 0 })) })) again(); },
  };
  async function moveRow(path, el, move) { if (await settle() && await run(() => put(path + el.dataset.id, { move }))) { await load(); const b = host.querySelector(`[data-do="${el.dataset.do}"][data-id="${el.dataset.id}"]`); if (b) { const d = b.closest('details'); if (d) d.open = true; b.focus(); } } }
  async function movePaper(el, move) { const ids = v.papers.map(p => p.id), i = ids.indexOf(Number(el.dataset.id)); [ids[i], ids[i + move]] = [ids[i + move], ids[i]]; if (await run(() => put('/papers/order', { ids }))) { await load(); const b = host.querySelector(`[data-do="${el.dataset.do}"][data-id="${el.dataset.id}"]`); if (b) b.focus(); } }
  async function openTab(t) { if (!await settle() || !await leaveProg()) return; openGroup = group = null; tab = t; await load(); }

  let cameFrom = 'workshops';
  async function openOne(id) { if (!await settle() || !await leaveProg()) return; if (!openGroup) cameFrom = tab; openGroup = Number(id); tab = 'workshops'; await load(); window.scrollTo(0, 0); }
  async function closeOne() { if (!openGroup || !await settle()) return; openGroup = group = null; tab = cameFrom; await load(); }
  window.addEventListener('popstate', () => { const s = document.querySelector('.cc-show'); if (s) s.shut(); });

  let working = false;
  host.addEventListener('click', async e => {
    const el = e.target.closest('[data-do]'); if (!el || el.disabled || working) return;
    const fn = DO[el.dataset.do]; if (!fn) return;
    working = true; try { await fn(el); } catch (err) { toast(err.message, true); } finally { working = false; }
  });
  $('ccTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b && b.dataset.tab !== tab) openTab(b.dataset.tab); else if (b && openGroup && v.me.manager) openTab(tab); });
  host.addEventListener('input', e => { if (e.target.id === 'ccFind') { find = e.target.value; filterList(); } if (e.target.closest('#ccProg')) progTyped = true; });
  host.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.paper) { if (!await run(() => put(`/papers/${t.dataset.paper}`, { workshopId: t.value || null }), 'Saved')) again(); else { const p = v.papers.find(x => x.id === Number(t.dataset.paper)); p.workshopId = Number(t.value) || null; } }
    if (t.dataset.lead) { const w = Number(t.dataset.id), was = inGroup(w).find(d => d.workshopRole === t.dataset.lead); await run(() => (t.value ? put(`/delegates/${t.value}`, { workshopRole: t.dataset.lead }) : was ? put(`/delegates/${was.id}`, { workshopRole: '' }) : Promise.resolve()), 'Saved'); again(); }
  });
  $('yearFilter').onchange = async e => { const y = Number(e.target.value); if (!await settle() || !await leaveProg()) { e.target.value = String(year); return; } year = y; openGroup = group = null; load(); };
  window.pageCameBack = () => (window.pageUnsaved() ? null : load());

  requireAuthAndRenderShell().then(async u => {
    if (!u) return;
    try {
      const r = await api('/congconf'), years = [...new Set([...r.years, ...r.list.map(c => c.year)])].sort((a, b) => b - a);
      year = r.suggested; if (!years.includes(year)) years.unshift(year);
      $('yearFilter').innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join(''); $('yearFilter').value = String(year);
      await load();
      pageView.register({ open: openOne, close: closeOne, current: () => openGroup });
    } catch (e) { host.innerHTML = `<div class="card"><p class="sub">The Conference could not be shown: ${esc(e.message)}</p></div>`; }
  });
})();
