// The Conference's documents, as blocks (utils/congConferencePrint.js draws them):
// order of proceedings, a workshop group's report and its pack of papers, the
// recommendations to Session, the minutes with Appendix A and B, and the brochure.
'use strict';
const fs = require('fs');
const path = require('path');
const db = require('./db');
const K = require('./congConference');
const Print = require('./congConferencePrint');
const { toLocalDate } = require('./dates');
const { C, points, isNil, ofYear } = K;
const FILES_DIR = process.env.AOTC_FILES_DIR || path.join(__dirname, '..', 'document-files'); // never touched by a release, and backed up

const longDay = d => (d ? toLocalDate(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '');
const time = t => { const m = /^(\d{2}):(\d{2})$/.exec(t || ''); if (!m) return ''; const h = Number(m[1]); return `${h % 12 || 12}:${m[2]}${h < 12 ? 'am' : 'pm'}`; };
const stop = t => { const s = String(t || '').trim(); return !s || /[.!?:;”"']$/.test(s) ? s : `${s}.`; };
const safe = s => String(s).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
const said = text => points(text).filter(t => !isNil(t));
const bullets = text => (said(text).length ? { list: said(text), kind: 'alpha' } : null);
// Typed prose: lines starting with a dash or a number become a list, the rest paragraphs.
function prose(text) {
  const out = []; let run = null;
  String(text || '').split('\n').forEach(line => {
    const s = line.trim(); if (!s) { run = null; return; }
    const m = /^([-–•▪*\uF0B7§]|o(?=\t)|\d{1,2}[.)])\s+(.*)$/.exec(s);
    if (!m) { run = null; out.push({ p: s }); return; }
    const kind = /\d/.test(m[1]) ? 'num' : 'dot';
    if (!run || run.kind !== kind) out.push(run = kind === 'num' ? { list: [], kind, marks: [] } : { list: [], kind });
    run.list.push(m[2]); if (run.marks) run.marks.push(m[1]); // the number they typed, never a new one
  });
  return out;
}
const members = (year, ws) => K.delegatesInOrder(year).filter(d => Number(d.workshopId) === Number(ws.id)).sort((a, b) => ({ chair: 0, secretary: 1 }[a.workshopRole] ?? 2) - ({ chair: 0, secretary: 1 }[b.workshopRole] ?? 2));
const withRole = d => `${d.name}${d.workshopRole ? ` (${d.workshopRole === 'chair' ? 'Chairperson' : 'Secretary'})` : ''}`;
const head = (year, ws, role) => (members(year, ws).find(d => d.workshopRole === role) || {}).name || '';
const papersOf = (year, ws) => ofYear(C.pap, year).filter(p => Number(p.workshopId) === Number(ws.id));

// ---- Order of proceedings ----
function programmeRows(conf) { return (conf.programme || []).map(r => [time(r.time), (r.section ? `${r.section}: ` : '') + r.item, r.who || '']); }
const programme = conf => [{ h: 1, text: 'ORDER OF PROCEEDINGS' }, { p: [K.conferenceName(conf), longDay(conf.date), conf.venue].filter(Boolean).join('  |  '), center: true }, conf.theme && { p: `Theme: ${conf.theme}${conf.scripture ? ` (${conf.scripture})` : ''}`, center: true, italic: true },
  { table: { cols: [{ label: 'Time', width: 70 }, { label: 'Item', width: 290 }, { label: 'Responsible', width: 140 }], rows: programmeRows(conf) } }];

// ---- A workshop group's report (Appendix B) ----
function workshop(conf, ws, { level = 1 } = {}) {
  const year = conf.year, out = [{ h: level, text: `${ws.name.toUpperCase()} WORKSHOP GROUP REPORT` }, level === 1 && { p: `${year} Congregational Conference`, center: true }, { h: 3, text: 'Group members' }, { list: members(year, ws).map(withRole), kind: 'num' }];
  papersOf(year, ws).forEach(p => {
    const a = (K.reviewOf(ws.id, p.id) || {}).answers || {};
    out.push({ h: 2, text: `${p.kind === 'accounts' ? 'Financial statement' : 'Report'} under review: ${p.title}` });
    const state = (conf.minutesStatus === 'final' && ((conf.frozen || {}).papers || {})[p.id]) || K.paperState(year, p);
    if (state === 'waiting' && !Object.values(a).some(t => String(t || '').trim())) { out.push({ p: 'This was not received in time to be reviewed.', italic: true }); return; }
    K.questionsFor(p).forEach(([key, q], i) => { out.push({ h: 3, text: `${i + 1}. ${q}` }); out.push(bullets(a[key]) || { p: 'Nil' }); });
  });
  if (said(ws.general).length) out.push({ h: 2, text: 'General recommendations' }, { list: said(ws.general), kind: 'num' });
  if (said(ws.decisions).length) out.push({ h: 2, text: 'Recommended decisions' }, { list: said(ws.decisions), kind: 'num' });
  return out;
}

// ---- Recommendations to Session ----
function recommendations(conf) {
  const rows = K.recommendations(conf.year), answered = rows.some(d => d.answer), kept = answered ? rows.filter(d => ['upheld', 'amended'].includes(d.answer)) : rows;
  const other = (key, text) => { const l = rows.filter(d => d.answer === key); return l.length ? [{ h: 3, text }, { list: l.map(d => K.finalText(d) + (d.response ? ` (${d.response})` : '')), kind: 'num' }] : []; };
  return [{ h: 1, text: `RECOMMENDATIONS OF THE ${K.ordinal(conf.number).toUpperCase()} AOT CONGREGATIONAL CONFERENCE TO THE AOTC SESSION${answered ? ', UPHELD AND AMENDED' : ''}` }, { p: `Conference held on ${longDay(conf.date)}`, center: true },
    kept.length ? { list: kept.map(d => stop(K.finalText(d))), kind: 'num' } : { p: rows.length ? 'None upheld so far.' : 'No recommendation has been recorded yet.' }, ...(answered && rows.some(d => !d.answer) ? [{ h: 3, text: 'Not yet answered by the Session' }, { list: rows.filter(d => !d.answer).map(d => stop(K.finalText(d))), kind: 'num' }] : []), ...other('deferred', 'Deferred by the Session'), ...other('declined', 'Not upheld by the Session')];
}

// ---- Minutes ----
const moved = (s, what) => (s.movedBy || s.secondedBy ? { p: s.movedBy && s.secondedBy ? `${s.movedBy} moved ${what} and was seconded by ${s.secondedBy}.` : s.movedBy ? `${s.movedBy} moved ${what}.` : `The motion ${what} was seconded by ${s.secondedBy}.` } : null);
const MOTION_WORDS = { programme: 'for the acceptance of the order of proceedings', lastminutes: 'for the acceptance of the previous minutes as corrected', sessional: 'for the acceptance of the Sessional Address', clerkreport: 'for the acceptance of the report', recommendations: 'for the acceptance of these recommendations', closing: 'for the closure of the Conference' };
function motionLine(d) {
  const whole = stop(d.text), n = v => v !== '' && v != null, second = d.secondedBy ? ` It was seconded by ${d.secondedBy}.` : '';
  // "moved that ..." only reads rightly when the motion is one sentence beginning with "That".
  const that = /^that\s/i.test(whole) && !/[.?!]\s+\S/.test(whole) && !whole.includes('\n') && whole.endsWith('.'), text = whole.replace(/^that\s+/i, '').replace(/\.$/, '');
  const first = !that ? `${d.movedBy ? `${d.movedBy} moved the following motion: “${whole}”` : `“${whole}”`}${second}`
    : d.movedBy ? `${d.movedBy} moved that ${text}${d.secondedBy ? `, and this was seconded by ${d.secondedBy}` : ''}.` : `That ${text}.${second}`;
  const count = k => `${d[k]} vote${Number(d[k]) === 1 ? '' : 's'}`;
  const votes = n(d.votesFor) ? ` The motion received ${count('votesFor')}${n(d.votesAgainst) ? `, with ${d.votesAgainst} against` : ''}.` : n(d.votesAgainst) ? ` There ${Number(d.votesAgainst) === 1 ? 'was' : 'were'} ${count('votesAgainst')} against it.` : '';
  const end = { carried: ' It was accepted.', amended: ` It was accepted as amended${d.amendment ? `: ${stop(d.amendment)}` : '.'}`, lost: ' It was not accepted.', withdrawn: ' The motion was withdrawn.' }[d.outcome] || '';
  return first + votes + end;
}
function departed(year) { try { return require('./churchRegister').departedRoll(Number(year)) || []; } catch (e) { return []; } }
function departedTable(year) {
  const short = d => (d ? toLocalDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const rows = departed(year);
  return rows.length ? [{ table: { cols: [{ label: 'No.', width: 30 }, { label: 'Name', width: 190 }, { label: 'Date of death', width: 100 }, { label: 'Place of burial', width: 110 }, { label: 'Date buried', width: 100 }], rows: rows.map((r, i) => [i + 1, r.name, short(r.date), r.buriedAt || '', short(r.buriedOn)]) } }] : [];
}
// To the District Session: each motion with who moved it, so it stands alone.
const remission = conf => [{ h: 1, text: `REMISSION OF THE ${K.ordinal(conf.number).toUpperCase()} AOT CONGREGATIONAL CONFERENCE TO THE DISTRICT SESSION` }, { p: `Conference held on ${longDay(conf.date)}`, center: true },
  K.remissions(conf.year).length ? { list: K.remissions(conf.year).map(motionLine), kind: 'num' } : { p: 'Nothing has been recorded for the District Session yet.' }, { sign: [['Session Clerk', ''], ['District Minister', '']] }];
// `inBrochure`: next year's brochure prints the recommendations on their own, after the minutes.
function minutes(conf, { inBrochure = false } = {}) {
  const year = conf.year, secs = ofYear(C.sec, year), decs = ofYear(C.dec, year), mats = ofYear(C.mat, year), out = [];
  const groups = ofYear(C.ws, year);
  out.push({ h: 1, text: `MINUTES OF THE ${K.ordinal(conf.number).toUpperCase()} ANNUAL CONGREGATIONAL CONFERENCE HELD ON ${longDay(conf.date).toUpperCase()}${conf.venue ? ` AT THE ${conf.venue.replace(/^the\s+/i, '').toUpperCase()}` : ''}` }, conf.minutesStatus !== 'final' && { p: 'DRAFT', center: true, bold: true });
  const timeOf = k => time((secs.find(s => s.key === k) || {}).time), called = K.roll(year).reduce((n, r) => n + (r.called || 0), 0), came = ofYear(C.del, year).filter(d => d.present).length;
  const facts = [['Theme', conf.theme && `${conf.theme}${conf.scripture ? ` (${conf.scripture})` : ''}`], ['Constituted at', timeOf('constitution')], ['Closed at', timeOf('closing')], ['Present at the roll call', called || ''], ['Attended in all', came || ''], ['Recommendations to the Session', K.recommendations(year).length || ''], ['Remitted to the District Session', K.remissions(year).length || '']].filter(r => r[1]);
  if (facts.length) out.push({ table: { cols: [{ label: 'At a glance', width: 170 }, { label: '', width: 330 }], rows: facts } });
  let no = 0; // headings are numbered, so a later meeting can point at one
  secs.forEach(s => {
    const body = [];
    if (s.key === 'arrival' && ofYear(C.del, year).some(d => d.present)) body.push({ p: 'Those who attended the Conference are listed in Appendix A.' });
    if (s.auto === 'departed') body.push(...departedTable(year));
    if (s.auto === 'roll') {
      // Called and registered side by side, so a later arrival is not a mistake in the minutes.
      const rows = K.roll(year), called = rows.some(r => r.called != null), at = time((conf.rollCall || {}).time), sum = k => rows.reduce((n, r) => n + (r[k] || 0), 0);
      if (called) body.push({ p: `The roll of delegates was taken${at ? ` at ${at}` : ''}, and ${sum('called')} were present. The last column counts all who attended, including those who came after the roll was taken. Their names are in Appendix A.` },
        { table: { cols: [{ label: 'No.', width: 34 }, { label: 'Group / Committee', width: 250 }, { label: 'Present at the roll call', width: 100 }, { label: 'Attended in all', width: 100 }], rows: [...rows.map((r, i) => [i + 1, r.name, r.called == null ? 'Not taken' : r.called, r.present]), ['', 'Total', sum('called'), sum('present')]] } });
      else body.push({ table: { cols: [{ label: 'No.', width: 34 }, { label: 'Group / Committee', width: 330 }, { label: 'Number present', width: 110 }], rows: [...rows.map((r, i) => [i + 1, r.name, r.present]), ['', 'Total', sum('present')]] } });
    }
    if (s.auto === 'matters' && mats.length) body.push({ table: { cols: [{ label: 'No.', width: 30 }, { label: 'Issue', width: 240 }, { label: 'Response', width: 230 }], rows: mats.map((m, i) => [i + 1, m.issue, [m.response, m.discussion && `Discussion: ${m.discussion}`, m.agreed && `Agreed: ${m.agreed}`].filter(Boolean).join('\n')]) } });
    if (s.auto === 'workshops') groups.forEach((w, i) => {
      const p = w.presentation || {}, chair = head(year, w, 'chair'), sec = head(year, w, 'secretary');
      const own = decs.filter(d => Number(d.workshopId) === Number(w.id) && d.outcome !== 'pending');
      if (!p.presenter && !p.movedBy && !p.comments && !own.length && w.status !== 'submitted') return;
      body.push({ h: 3, text: `Group ${i + 1} Report (${w.name})` }, { p: [`Chairperson: ${chair || 'not recorded'}`, `Secretary: ${sec || 'not recorded'}`].join('\n') });
      if (p.presenter) body.push({ p: `${p.presenter} presented the group’s report.` });
      body.push(moved(p, 'for its acceptance'), p.comments && { p: 'Comments', bold: true }, ...prose(p.comments), ...own.map(d => ({ p: motionLine(d) })), w.status === 'submitted' && { p: 'Refer to Appendix B for the full workshop report.' });
    });
    if (s.auto === 'motions') body.push(...decs.filter(d => !d.workshopId && d.outcome !== 'pending' && !K.remissions(year).some(x => x.id === d.id)).map(d => ({ p: motionLine(d) })));
    if (s.auto === 'recommendations' && K.recommendations(year).length) body.push({ p: 'The Session Clerk presented the following as the recommendations of the Conference to the Session:' }, { list: K.recommendations(year).map(d => stop((d.outcome === 'amended' && d.amendment) || d.text)), kind: 'num' });
    if (s.auto === 'remission' && K.remissions(year).length) body.push({ p: 'The Conference resolved to put the following before the District Session:' }, { list: K.remissions(year).map(motionLine), kind: 'num' });
    const typed = prose(s.body), m = s.motion ? moved(s, MOTION_WORDS[s.key] || 'for its acceptance') : null;
    if (!typed.length && !m && !body.filter(Boolean).length && !s.time) return; // nothing was done under it
    out.push({ h: 2, text: `${++no}. ${s.title.toUpperCase()}${s.time ? ` (${time(s.time)})` : ''}` }, ...typed, ...body, m);
  });
  // Everything agreed, with who does it and by when, in one place.
  const todo = [...decs.filter(d => ['carried', 'amended'].includes(d.outcome) && (d.owner || d.due)).map(d => [(d.outcome === 'amended' && d.amendment) || d.text, d.owner, d.due]), ...mats.filter(m => m.agreed).map(m => [m.agreed, m.owner, m.due])];
  if (todo.length) out.push({ h: 2, text: `${++no}. WHAT WAS AGREED, AND WHO WILL DO IT` }, { table: { cols: [{ label: 'No.', width: 30 }, { label: 'Agreed', width: 270 }, { label: 'Who', width: 110 }, { label: 'By when', width: 90 }], rows: todo.map(([t, o, d], i) => [i + 1, t, o || 'Not named', d ? toLocalDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'No date']) } });
  out.push({ sign: [['Recorded by', conf.recordedBy], ['Confirmed by', conf.confirmedBy]] });
  const here = K.delegatesInOrder(year).filter(d => d.present);
  out.push({ page: true }, { h: 1, text: 'APPENDIX A: CONFERENCE ATTENDANCE' }, here.length ? { table: { cols: [{ label: 'No.', width: 30 }, { label: 'Group / Committee', width: 140 }, { label: 'Name', width: 170 }, { label: 'Position', width: 100 }, { label: 'Designation', width: 70 }], rows: here.map((d, i) => [i + 1, d.bodyName, d.name, d.position, d.designation]) } } : { p: 'No arrival has been recorded.' });
  const sent = groups.filter(w => w.status === 'submitted');
  if (sent.length) out.push({ page: true }, { h: 1, text: 'APPENDIX B: WORKSHOP GROUP REPORTS' });
  sent.forEach((w, i) => out.push(i ? { page: true } : null, ...workshop(conf, w, { level: 2 })));
  // As last year's brochure: after the appendices, as the Session upheld and amended them.
  if (!inBrochure && K.recommendations(year).some(d => d.answer)) out.push({ page: true }, ...recommendations(conf));
  return out;
}

// ---- One paper as a PDF, or null when it is not in ----
async function paperPdf(conf, p) {
  const opts = { numbers: false };
  if (p.source === 'file') { const fp = path.join(FILES_DIR, path.basename(p.filename || '')); return fs.existsSync(fp) ? fs.readFileSync(fp) : null; }
  if (p.source === 'text') return Print.pdf(p.title, [{ h: 1, text: p.title.toUpperCase() }, p.author && { p: p.author, center: true, bold: true }, ...prose(p.text)], opts);
  if (p.kind === 'report') {
    if (K.paperState(conf.year, p) !== 'in') return null;
    const data = require('./conferenceData').assembleConference({ year: conf.year, entityType: p.bodyType, entityId: p.bodyId });
    return data ? require('./reportPdf').buildConferencePdf(data) : null;
  }
  if (p.kind === 'clerk') { let R = null; try { R = require('./clerkReport'); } catch (e) { return null; } return R.conferencePdf ? (await R.conferencePdf(conf.year)) || null : null; }
  const last = K.conference(Number(conf.year) - 1);
  if (K.paperState(conf.year, p) === 'waiting') return null;
  if (last && p.slot === 'last-minutes') return Print.pdf(p.title, minutes(last, { inBrochure: true }), opts);
  if (last && p.slot === 'last-recommendations' && K.recommendations(last.year).length) return Print.pdf(p.title, recommendations(last), opts);
  if (p.slot === 'last-recommendations' && K.lastTyped(conf.year).length) return Print.pdf(p.title, [{ h: 1, text: `RECOMMENDATIONS OF THE ${K.ordinal(conf.number - 1).toUpperCase()} AOT CONGREGATIONAL CONFERENCE TO THE AOTC SESSION` }, { list: K.lastTyped(conf.year).map(m => stop(m.issue)), kind: 'num' }], opts);
  return null;
}
// PDFs one after another. Returns where each began, and which could not be read.
async function join(parts) {
  const { PDFDocument } = require('pdf-lib');
  const out = await PDFDocument.create(), at = [], bad = new Set(), files = new Set(); // pages people uploaded
  for (const [i, part] of parts.entries()) {
    at.push(out.getPageCount());
    try { const src = await PDFDocument.load(part.buf); /* a locked file would copy as blank pages, so it is refused here */ (await out.copyPages(src, src.getPageIndices())).forEach(pg => { if (part.file) files.add(out.getPageCount()); out.addPage(pg); }); } catch (e) { bad.add(i); }
  }
  return { out, at, bad, files };
}
async function stampPages({ out, files }, label, from) {
  const { StandardFonts, rgb, degrees } = require('pdf-lib');
  const font = await out.embedFont(StandardFonts.Helvetica);
  out.getPages().forEach((pg, i) => {
    if (i < from) return;
    const turn = ((pg.getRotation().angle % 360) + 360) % 360;
    const { width, height } = pg.getSize(), text = `${label}  |  Page ${i - from + 1}`, size = 8.5;
    const box = pg.getCropBox ? pg.getCropBox() : { x: 0, y: 0, width, height };
    // The app's own reports carry "Page 2 of 5" here; the brochure has one
    // numbering. An uploaded page may have words there, so nothing is covered.
    if (!files.has(i)) pg.drawRectangle({ x: box.x, y: box.y + 26, width: box.width, height: 18, color: rgb(1, 1, 1) });
    // A page scanned sideways carries a turn; the number goes along the edge the reader sees as the foot.
    const vx = ((turn % 180 ? box.height : box.width) - font.widthOfTextAtSize(text, size)) / 2, vy = files.has(i) ? 12 : 31;
    const [x, y] = { 0: [vx, vy], 90: [box.width - vy, vx], 180: [box.width - vx, box.height - vy], 270: [vy, box.height - vx] }[turn] || [vx, vy];
    pg.drawText(text, { x: box.x + x, y: box.y + y, size, font, color: rgb(0.3, 0.3, 0.3), rotate: degrees(turn) });
  });
}
async function gather(conf, papers) {
  const parts = [], missing = [];
  for (const p of papers) { let buf = null; try { buf = await paperPdf(conf, p); } catch (e) { console.error('[conference] paper', p.id, e.message); } if (buf) parts.push({ title: p.title, kind: p.kind, buf, id: p.id, file: p.source === 'file' }); else missing.push(p); }
  return { parts, missing };
}
async function brochure(conf) {
  const papers = ofYear(C.pap, conf.year).filter(p => p.inBrochure !== false);
  const { parts, missing } = await gather(conf, papers);
  const cover = await Print.pdf(K.conferenceName(conf), [{ gap: 90 }, { h: 1, text: `${K.ordinal(conf.number).toUpperCase()} CONGREGATIONAL CONFERENCE` }, { p: String(conf.year), center: true, bold: true, size: 20 }, { gap: 26 }, conf.theme && { p: 'THEME', center: true, bold: true }, conf.theme && { p: conf.theme, center: true, size: 16 }, conf.scripture && { p: conf.scripture, center: true, italic: true }, { gap: 40 }, { p: longDay(conf.date), center: true, bold: true, size: 13 }, conf.venue && { p: conf.venue, center: true }], { numbers: false });
  const all = [{ title: 'Order of Proceedings', kind: 'programme', buf: await Print.pdf('Order of Proceedings', programme(conf), { numbers: false }) }, ...parts];
  const first = await join(all), good = all.map((p, i) => ({ ...p, at: first.at[i], i })).filter(p => !first.bad.has(p.i));
  const rows = []; let kind = '';
  const heading = k => (k === 'report' ? 'Groups and committees: reports' : k === 'accounts' ? 'Accounts and budget statements' : '');
  good.forEach((p, i) => { if (p.kind !== kind && heading(p.kind)) rows.push(['', heading(p.kind).toUpperCase(), '']); kind = p.kind; rows.push([i + 1, p.title, p.at + 1]); });
  const contents = await Print.pdf('Contents', [{ h: 1, text: 'TABLE OF CONTENTS' }, { table: { cols: [{ label: 'No.', width: 34 }, { label: 'Paper', width: 380 }, { label: 'Page', width: 50 }], rows } }], { numbers: false, masthead: false });
  const book = await join([{ buf: cover, title: 'cover' }, { buf: contents, title: 'contents' }, ...good]);
  const { out } = book;
  await stampPages(book, K.conferenceName(conf), out.getPageCount() - good.reduce((n, p, i) => n + ((i + 1 < good.length ? good[i + 1].at : first.out.getPageCount()) - p.at), 0));
  out.setTitle(`${K.conferenceName(conf)} brochure`);
  return { buf: Buffer.from(await out.save()), missing: [...missing.map(p => p.title), ...[...first.bad].map(i => `${all[i].title} (the file could not be read)`)] };
}
// Everything one group needs, to send on WhatsApp to members without a login:
// who is in it, what it reviews, the questions, and the papers themselves.
async function pack(conf, ws) {
  const papers = papersOf(conf.year, ws), { parts, missing } = await gather(conf, papers), test = await join(parts);
  const out_ = new Set([...missing.map(p => p.id), ...[...test.bad].map(i => parts[i].id)]);
  const kinds = [...new Set(papers.map(p => (p.kind === 'accounts' ? 'accounts' : 'report')))];
  const front = await Print.pdf(`${ws.name} workshop group`, [{ h: 1, text: `${ws.name.toUpperCase()} WORKSHOP GROUP` }, { p: `${K.conferenceName(conf)}, ${longDay(conf.date)}`, center: true }, conf.reviewsDue && { p: `The group’s report is due by ${longDay(conf.reviewsDue)}.`, center: true, bold: true },
    { h: 2, text: 'Members' }, { list: members(conf.year, ws).map(withRole), kind: 'num' }, { h: 2, text: 'What the group reviews' }, { list: papers.map(p => `${p.title}${out_.has(p.id) ? (missing.includes(p) ? ' (not in yet)' : ' (the file could not be read)') : ''}`), kind: 'num' },
    ...kinds.flatMap(k => [{ h: 2, text: k === 'accounts' ? 'For each financial statement' : 'For each report' }, { list: K.QUESTIONS[k].map(q => q[1]), kind: 'num' }]), { p: 'Then the group’s general recommendations, and any decision it wants the Conference to take. The chairperson or secretary enters the answers in AOTC Track, under Congregational Conference.' }], { numbers: false });
  const book = await join([{ buf: front, title: 'front' }, ...parts]);
  await stampPages(book, `${ws.name} workshop group`, 0);
  return Buffer.from(await book.out.save());
}
module.exports = { FILES_DIR, programme, workshop, recommendations, remission, minutes, paperPdf, brochure, pack, members, papersOf, longDay, time, safe, motionLine, departed };
