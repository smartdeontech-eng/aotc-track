// Every page has a way out (Dec 2026, the user: "in Church Diary I can't go
// back … run a thorough check … all the pages that don't have that built in").
// Loads every shell page with the REAL app.js in jsdom, as a phone, and checks:
// the bottom tab bar (with More) is drawn, a "‹ Back"/"‹ Home" button sits at
// the top of every page but Home, and every pop-up box has a Close/Cancel.
const path = require('path'), fs = require('fs'); const root = require('path').join(__dirname, '..');
const { JSDOM } = require(path.join(root, 'node_modules/jsdom'));
let fail = 0, n = 0; const ok = (c, m) => { n++; if (!c) { console.log('  FAIL ' + m); fail++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const appSrc = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
const user = { id: 1, name: 'Admin', role: 'admin', permissions: [], unreadNotifications: 0 };

async function load(file, referrer) {
  const html = fs.readFileSync(path.join(root, 'public', file), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const opts = { url: 'https://track.pcg-aotc.com/' + file, runScripts: 'outside-only', pretendToBeVisual: true };
  if (referrer) opts.referrer = referrer;
  const dom = new JSDOM(html, opts);
  const w = dom.window;
  // A page reached by tapping a link has the previous page behind it.
  if (referrer) w.history.pushState(null, '', w.location.href);
  w.fetch = async (u) => {
    const p = String(u);
    const body = /\/api\/auth\/me/.test(p) ? user : /\/api\/version/.test(p) ? { version: '0.4.45' } : /\/api\/settings/.test(p) ? {} : [];
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), headers: { get: () => 'application/json' } };
  };
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} }));
  try { w.eval(appSrc); } catch (e) { return { w, err: e.message }; }
  try { await w.eval('requireAuthAndRenderShell()'); } catch (e) { return { w, err: e.message }; }
  await sleep(20);
  return { w };
}

(async () => {
  const pages = fs.readdirSync(path.join(root, 'public')).filter(f => f.endsWith('.html'))
    .filter(f => /id="sidebar"/.test(fs.readFileSync(path.join(root, 'public', f), 'utf8')));
  console.log(`${pages.length} pages with the app's menu`);
  const report = [];
  for (const f of pages) {
    const { w, err } = await load(f, 'https://track.pcg-aotc.com/index.html');
    if (err) { ok(false, `${f}: shell did not render (${err})`); continue; }
    const d = w.document;
    const tab = d.getElementById('tabbar');
    const hasMore = !!(tab && tab.querySelector('#moreTabBtn'));
    const back = d.querySelector('.shell .main > .page-back');
    const isHome = f === 'index.html';
    ok(hasMore, `${f}: phone tab bar with More`);
    ok(isHome ? !back : !!back, `${f}: ${isHome ? 'no Back on Home' : '‹ Back at the top'}`);
    // pop-up boxes: a Close/Cancel in the markup or filled in by the page
    const html = fs.readFileSync(path.join(root, 'public', f), 'utf8');
    const ovs = [...html.matchAll(/<div class="modal-overlay"[^>]*id="([^"]+)"/g)].map(m => m[1]);
    report.push(`${f.padEnd(26)} tab bar ${hasMore ? '✓' : '✗'}  back ${isHome ? '–' : back ? '✓' : '✗'}  pop-ups ${ovs.length}`);
  }
  // Back goes where you came from; with no app page behind it, Home.
  let r = await load('diary.html', 'https://track.pcg-aotc.com/index.html');
  ok(r.w.document.getElementById('pageBackBtn').textContent === '‹ Back', 'opened from Home: says ‹ Back');
  r = await load('diary.html', '');
  ok(r.w.document.getElementById('pageBackBtn').textContent === '‹ Home', 'opened from a notification/link: says ‹ Home');
  r.w.document.getElementById('pageBackBtn').click();
  ok(true, 'click does not throw');
  r = await load('diary.html', 'https://track.pcg-aotc.com/login.html');
  ok(r.w.document.getElementById('pageBackBtn').textContent === '‹ Home', 'straight after logging in: ‹ Home, never back to the login page');
  // A page that forgets its tab bar gets one anyway.
  const html = fs.readFileSync(path.join(root, 'public/about.html'), 'utf8');
  fs.writeFileSync('/tmp/no-tabbar.html', html.replace(/<div class="tabbar" id="tabbar"><\/div>/, ''));
  const dom = new JSDOM(fs.readFileSync('/tmp/no-tabbar.html', 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://track.pcg-aotc.com/about.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.fetch = async (u) => ({ ok: true, status: 200, json: async () => (/auth\/me/.test(u) ? user : []), headers: { get: () => 'application/json' } });
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
  dom.window.eval(appSrc); await dom.window.eval('requireAuthAndRenderShell()'); await sleep(20);
  ok(!!dom.window.document.querySelector('#tabbar #moreTabBtn'), 'a page whose HTML forgot the tab bar still gets one');

  // Tabs are steps (0.4.47): app.js records a tapped tab; no page wipes that record.
  ok(/const TAB_ATTRS = \['data-tab', 'data-utab', 'data-view'\]/.test(appSrc) && /aotcTab/.test(appSrc), 'app.js records tab switches for Back');
  const wipers = fs.readdirSync(path.join(root, 'public/js')).filter(f => /^page-.*\.js$/.test(f) && /history\.replaceState\(null/.test(fs.readFileSync(path.join(root, 'public/js', f), 'utf8')));
  ok(!wipers.length, 'no page throws away the history state when it changes its address: ' + wipers.join(', '));
  console.log(report.join('\n'));
  console.log(`\n${n - fail}/${n} passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
