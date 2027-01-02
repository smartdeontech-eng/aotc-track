// The Session Clerk's annual report as a document (0.5.8): one layout, read by
// both writers below, so the Word and the PDF always say the same. Word keeps the
// look of the Clerk's own report (Calibri Light, 12 point) and its charts are real
// Word charts the Clerk can still change.
const path = require('path');
const fs = require('fs');
const C = require('./clerkReport');

const num = n => (n === null || n === undefined || n === '' ? '' : Number(n).toLocaleString('en-GB'));
// Older years lighter, the year of the report darkest.
const shades = n => [null, ['1D3F94'], ['9DB4DE', '1D3F94'], ['9DB4DE', '5F83C6', '1D3F94']][n] || ['C9D6EE', '9DB4DE', '5F83C6', '1D3F94'];
const plain = s => String(s || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');

// ---------- the layout ----------
function layout(d) {
  const o = [], district = d.edition === 'district', now = d.stats[d.year];
  const years = (district ? [d.year - 1, d.year] : [d.year - 3, d.year - 2, d.year - 1, d.year]);
  const add = (k, x) => o.push({ k, ...x });
  if (district) {
    add('title', { text: 'PRESBYTERIAN CHURCH OF GHANA – ADABRAKA OFFICIAL TOWN CONGREGATION (PCG – AOTC) Report' });
    add('title', { text: `PCG-AOTC ${d.year} ANNUAL REPORT` });
  } else add('title', { text: `SESSION CLERK’S ANNUAL REPORT, ${d.year}` });
  const todo = p => add('todo', { text: `[To be written: ${p.title}]` });
  const text = body => C.blocks(body).forEach(b => {
    if (b.t === 'head') add('h2', { text: b.text, bullet: true });
    else if (b.t === 'item') add('item', { text: b.text });
    else if (b.t === 'label') add('label', { label: b.label, text: b.text, subject: b.subject });
    else if (b.t === 'table') add('table', { rows: b.rows });
    else if (b.t === 'p') add('p', { text: b.text });
  });
  let group = '';
  d.parts.forEach(p => {
    if (p.key === 'theme') { if (p.empty) todo(p); else add('title', { text: `THEME: ${p.text.replace(/\s*\n\s*/g, ' ')}` }); return; }
    if (p.before) add('p', { text: p.before });
    if (p.group && p.group !== group) add('h1', { text: group = p.group });
    if (p.figures) {
      add('wide', { on: true });
      add('h1', { text: p.title });
      add('stats', { years, rows: years.map(y => d.stats[y]) });
      if (now.gaps.length) add('todo', { text: `[Still to be filled in for ${d.year}: ${now.gaps.join('; ')}]` });
      if (now.by) add('p', { text: `The membership figures for ${d.year} are as at the end of the ${['', 'first', 'second', 'third'][now.by]} quarter.` });
      const drawn = years.filter(y => d.stats[y].members !== null);
      if (drawn.length) {
        add('chart', { half: true, title: 'AOTC Membership', cats: C.CATS.map(([, label]) => label), series: drawn.map(y => ({ name: String(y), values: C.CATS.map(([k]) => d.stats[y].cats[k]) })) });
        add('chart', { half: true, title: 'AOTC Total Membership', cats: ['Total'], series: drawn.map(y => ({ name: String(y), values: [d.stats[y].members] })) });
      }
      add('wide', { on: false });
      return;
    }
    // The attendance stands under Sunday Services; with that left out it needs its own heading.
    const alone = p.key === 'attendance' && !d.parts.some(x => x.key === 'services');
    if (p.h || alone) add(p.h === 1 ? 'h1' : 'h2', { text: p.title });
    if (p.empty) { todo(p); return; }
    const lines = p.text.split('\n').map(x => x.trim()).filter(Boolean);
    if (p.people) add('people', { rows: lines.map(C.person) });
    else if (p.names) add('names', { names: lines });
    else text(p.text);
    if (p.chart) {
      const ys = [d.year - 3, d.year - 2, d.year - 1, d.year].filter(y => d.stats[y].attendance !== null);
      if (ys.length > 1) add('chart', { title: 'AVERAGE CHURCH SERVICE ATTENDANCE', cats: ['Children Service', 'JY Service', 'Adult Service', 'All three'], series: ys.map(y => { const s = d.stats[y]; return { name: String(y), values: [s.values.attCs, s.values.attJy, s.values.attAdult, s.attendance] }; }) });
    }
  });
  const who = d.signed;
  add('sign', { people: district ? [['Signed', who.clerk, 'Session Clerk, AOTC'], ['Approved', who.minister, 'Minister-in-Charge']] : [['Signed', who.clerk, 'Session Clerk, AOTC']] });
  return o;
}
const STAT_HEAD = ['YEAR', ...C.CATS.map(([, l]) => l.toUpperCase()), 'TOTAL', 'COMMUNICANTS', 'NON-COMMUNICANTS'];
function statCells(s) {
  const v = s.values, split = k => v[`${k}M`] !== undefined || v[`${k}F`] !== undefined;
  return [String(s.year), ...C.CATS.flatMap(([k]) => [split(k) ? num(v[`${k}M`] || 0) : '', split(k) ? num(v[`${k}F`] || 0) : '', num(s.cats[k])]), num(s.members), num(v.communicants), num(v.nonCommunicants)];
}
// Column widths for a table, and the size of type at which no word or amount is
// broken across lines. `total` in points; `wide(text, size)` is how wide it prints.
function fit(rows, total, wide, pad) {
  const cols = rows[0].map((_, i) => rows.map(r => String(r[i] || '')));
  for (let size = rows[0].length > 4 ? 10 : 11; ; size -= 0.5) {
    const least = cols.map(c => Math.max(18, ...c.flatMap(t => t.split(/\s+/)).map(w => wide(w, size))) + pad), need = least.reduce((a, b) => a + b, 0);
    if (need > total && size > 6.5) continue;
    if (need > total) return { size, ws: least.map(w => Math.floor(w / need * total)) };
    // What is left over goes to the columns with the most to say.
    const more = cols.map((c, i) => Math.max(0, Math.min(total * 0.45, Math.max(...c.map(t => wide(t, size))) + pad) - least[i])), sum = more.reduce((a, b) => a + b, 0), spare = total - need;
    return { size, ws: least.map((w, i) => Math.floor(w + (sum > spare ? more[i] / sum * spare : more[i] + (spare - sum) / least.length))) };
  }
}
const AMOUNT = /^(-|–|\(?-?[\d,]+(\.\d+)?%?\)?)$/;

// ---------- Word ----------
const PLAIN = plain;
const x = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => String.fromCharCode(65 + i);
function chartXml(c) {
  const n = c.cats.length, run = (sz, b) => `<a:defRPr sz="${sz}" b="${b}"><a:solidFill><a:srgbClr val="222222"/></a:solidFill></a:defRPr>`;
  const txPr = sz => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${run(sz, 0)}</a:pPr><a:endParaRPr lang="en-GB"/></a:p></c:txPr>`;
  const colours = shades(c.series.length);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${run(1300, 1)}</a:pPr><a:r><a:rPr lang="en-GB" sz="1300" b="1"/><a:t>${x(c.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${c.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>Sheet1!$${colName(i + 1)}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${x(s.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx><c:spPr><a:solidFill><a:srgbClr val="${colours[i]}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/><c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(800)}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls><c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${n + 1}</c:f><c:strCache><c:ptCount val="${n}"/>${c.cats.map((t, j) => `<c:pt idx="${j}"><c:v>${x(t)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>Sheet1!$${colName(i + 1)}$2:$${colName(i + 1)}$${n + 1}</c:f><c:numCache><c:formatCode>#,##0</c:formatCode><c:ptCount val="${n}"/>${s.values.map((v, j) => (v === null || v === undefined ? '' : `<c:pt idx="${j}"><c:v>${Number(v)}</c:v></c:pt>`)).join('')}</c:numCache></c:numRef></c:val></c:ser>`).join('')}<c:gapWidth val="80"/><c:axId val="111111"/><c:axId val="222222"/></c:barChart><c:catAx><c:axId val="111111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="999999"/></a:solidFill></a:ln></c:spPr>${txPr(800)}<c:crossAx val="222222"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="222222"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E3E3E3"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txPr(800)}<c:crossAx val="111111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx><c:spPr><a:noFill/></c:spPr></c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/>${txPr(900)}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="D0D0D0"/></a:solidFill></a:ln></c:spPr><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}
async function chartBook(c) {
  const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Sheet1');
  ws.addRow(['', ...c.series.map(s => s.name)]);
  c.cats.forEach((t, i) => ws.addRow([t, ...c.series.map(s => (s.values[i] === undefined ? null : s.values[i]))]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function buildClerkDocx(d) {
  const D = require('docx'), ops = layout(d), FONT = 'Calibri Light';
  const t = (text, o = {}) => new D.TextRun({ text: PLAIN(text), font: FONT, size: 24, ...o });
  const p = (runs, o = {}) => new D.Paragraph({ children: Array.isArray(runs) ? runs : [t(runs)], spacing: { after: 120 }, ...o });
  const line = { style: D.BorderStyle.SINGLE, size: 4, color: '808080' }, none = { style: D.BorderStyle.NONE, size: 0, color: 'auto' };
  const cell = (text, w, o = {}) => new D.TableCell({
    width: { size: w, type: D.WidthType.DXA }, columnSpan: o.span, rowSpan: o.down, verticalAlign: D.VerticalAlign.CENTER,
    shading: o.head ? { type: D.ShadingType.CLEAR, color: 'auto', fill: 'E8EDF7' } : undefined, margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [new D.Paragraph({ alignment: o.align, children: [t(text, { bold: !!o.head || !!o.bold, size: o.size || 22 })] })],
  });
  const table = (ws, rows) => new D.Table({ width: { size: ws.reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, columnWidths: ws, layout: D.TableLayoutType.FIXED,
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line }, rows });
  const row = (cells, head) => new D.TableRow({ children: cells, tableHeader: !!head, cantSplit: true });
  const gap = () => new D.Paragraph({ children: [], spacing: { after: 80 } });
  const PORT = 9026, charts = [], sections = [{ wide: false, kids: [] }];
  let chartRow = null;
  const put = (...els) => { sections[sections.length - 1].kids.push(...els); };
  ops.forEach((op, at) => {
    const next = (ops[at + 1] || {}).k;
    if (op.k !== 'chart') chartRow = null;
    if (op.k === 'title') put(p([t(op.text, { bold: true, size: 26 })], { alignment: D.AlignmentType.CENTER, spacing: { after: 160 } }));
    else if (op.k === 'h1') put(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, keepNext: true, spacing: { before: 240, after: 100 }, children: [t(op.text, { bold: true, size: 26, color: '000000' })] }));
    else if (op.k === 'h2') put(op.bullet
      ? new D.Paragraph({ numbering: { reference: 'marks', level: 0 }, keepNext: true, spacing: { before: 120, after: 60 }, children: [t(op.text, { bold: true })] })
      : new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 160, after: 80 }, children: [t(op.text, { bold: true, color: '000000' })] }));
    else if (op.k === 'p') put(p(op.text, { alignment: D.AlignmentType.JUSTIFIED, keepNext: next === 'sign' || next === 'h1' && /:$/.test(op.text) }));
    else if (op.k === 'todo') put(p([t(op.text, { italics: true, color: 'B00020' })], { keepNext: next === 'sign' }));
    else if (op.k === 'item') put(new D.Paragraph({ numbering: { reference: 'marks', level: 1 }, spacing: { after: 60 }, children: [t(op.text)] }));
    else if (op.k === 'label') put(p([t(op.label, { bold: true }), ...(op.text ? [t(` ${op.text}`, { bold: op.subject })] : [])], { spacing: { before: op.subject ? 160 : 0, after: 60 }, keepNext: op.subject || !op.text }));
    else if (op.k === 'people') put(table([800, 4013, 4213], [row([cell('', 800, { head: true }), cell('NAME', 4013, { head: true }), cell('POSITION', 4213, { head: true })], true),
      ...op.rows.map((r, i) => row([cell(`${i + 1}.`, 800), cell(r.name, 4013), cell(r.position, 4213)]))]), gap());
    else if (op.k === 'names') {
      const half = Math.ceil(op.names.length / 2), ws = [700, 3813, 700, 3813];
      put(table(ws, [row(['No.', 'NAME', 'No.', 'NAME'].map((h, i) => cell(h, ws[i], { head: true })), true),
        ...Array.from({ length: half }, (_, i) => row([`${i + 1}.`, op.names[i], op.names[i + half] ? `${i + half + 1}.` : '', op.names[i + half] || ''].map((v, j) => cell(v, ws[j]))))]), gap());
    } else if (op.k === 'table') {
      const f = fit(op.rows, PORT / 20, (w, size) => w.length * size * 0.56, 9), ws = f.ws.map(w => w * 20);
      put(table(ws, op.rows.map((r, i) => row(r.map((v, j) => cell(v, ws[j], { head: !i, size: Math.round(f.size * 2), bold: /^total$/i.test(r[0]), align: i && AMOUNT.test(v) ? D.AlignmentType.RIGHT : undefined })), !i))), gap());
    } else if (op.k === 'stats') {
      const C1 = 764, M = 600, last = [1000, 1650, 1850], ws = [C1, ...Array(15).fill(M), ...last], mid = D.AlignmentType.CENTER;
      const h = (v, w, o = {}) => cell(v, w, { head: true, align: mid, size: 17, ...o });
      put(table(ws, [
        row([h(STAT_HEAD[0], C1, { down: 2 }), ...STAT_HEAD.slice(1, 6).map(v => h(v, M * 3, { span: 3 })), ...last.map((w, i) => h(STAT_HEAD[6 + i], w, { down: 2 }))], true),
        row(Array.from({ length: 15 }, (_, i) => h('MFT'[i % 3], M)), true),
        ...op.rows.map(s => row(statCells(s).map((v, i) => cell(v, ws[i], { align: mid, size: 20, bold: !i || i === 16 })))),
      ]), gap());
    } else if (op.k === 'chart') {
      charts.push(op);
      const mark = t(`@@CHART${charts.length}@@`);
      if (op.half && chartRow) chartRow.push(mark);
      else if (op.half) { chartRow = [mark]; sections[sections.length - 1].kids.push({ later: chartRow }); } else put(p([mark], { alignment: D.AlignmentType.CENTER }));
    } else if (op.k === 'wide') sections.push({ wide: op.on, kids: [] });
    else if (op.k === 'sign') {
      const w = Math.floor(PORT / op.people.length);
      put(new D.Paragraph({ children: [], spacing: { before: 400 }, keepNext: true }), new D.Table({ width: { size: w * op.people.length, type: D.WidthType.DXA }, columnWidths: op.people.map(() => w), layout: D.TableLayoutType.FIXED,
        borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
        rows: [new D.TableRow({ cantSplit: true, children: op.people.map(([how, name, post]) => new D.TableCell({ width: { size: w, type: D.WidthType.DXA }, children: [p([t(how, { italics: true })], { keepNext: true }), p([t('……………………………………')], { spacing: { before: 360, after: 40 }, keepNext: true }), p([t(name || ' ', { bold: true })], { spacing: { after: 20 }, keepNext: true }), p([t(post, { bold: true })])] })) })] }));
    }
  });
  const footer = new D.Footer({ children: [new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [new D.TextRun({ children: ['Page ', D.PageNumber.CURRENT], font: FONT, size: 18 })] })] });
  const doc = new D.Document({
    title: `PCG-AOTC ${d.year} Annual Report`, creator: 'PCG AOTC', styles: { default: { document: { run: { font: FONT, size: 24 } } } },
    numbering: { config: [{ reference: 'marks', levels: [
      { level: 0, format: D.LevelFormat.BULLET, text: '•', alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 360 } } } },
      { level: 1, format: D.LevelFormat.BULLET, text: '-', alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 300 } } } }] }] },
    sections: sections.filter(s => s.kids.length).map(s => ({
      properties: { type: D.SectionType.NEXT_PAGE, page: { size: { width: 11906, height: 16838, orientation: s.wide ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT }, margin: s.wide ? { top: 1100, bottom: 900, left: 1134, right: 1440 } : { top: 1080, bottom: 1200, left: 1440, right: 1440 } } },
      footers: { default: footer }, children: s.kids.map(k => (k.later ? p(k.later, { alignment: D.AlignmentType.CENTER }) : k)),
    })),
  });
  const buf = await D.Packer.toBuffer(doc);
  if (!charts.length) return buf;
  // The charts go in once the document is packed: a drawing where each mark stands.
  const JSZip = require(require.resolve('jszip', { paths: [require.resolve('docx')] }));
  const zip = await JSZip.loadAsync(buf);
  let body = await zip.file('word/document.xml').async('string'), rels = await zip.file('word/_rels/document.xml.rels').async('string'), types = await zip.file('[Content_Types].xml').async('string');
  if (!/Extension="xlsx"/.test(types)) types = types.replace(/(<Types[^>]*>)/, '$1<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>');
  for (let i = 0; i < charts.length; i++) {
    const n = i + 1, c = charts[i], [cx, cy] = c.half ? [n % 2 ? 4900000 : 3700000, 3000000] : [5700000, 3100000];
    const drawing = `<w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${9000 + n}" name="Chart ${n}" descr="${x(c.title)}"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rIdChart${n}"/></a:graphicData></a:graphic></wp:inline></w:drawing>`;
    body = body.replace(new RegExp(`<w:t(?: [^>]*)?>@@CHART${n}@@</w:t>`), () => drawing);
    rels = rels.replace('</Relationships>', `<Relationship Id="rIdChart${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart${n}.xml"/></Relationships>`);
    types = types.replace('</Types>', `<Override PartName="/word/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
    zip.file(`word/charts/chart${n}.xml`, chartXml(c));
    zip.file(`word/charts/_rels/chart${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="../embeddings/chart${n}.xlsx"/></Relationships>`);
    zip.file(`word/embeddings/chart${n}.xlsx`, await chartBook(c));
  }
  zip.file('word/document.xml', body); zip.file('word/_rels/document.xml.rels', rels); zip.file('[Content_Types].xml', types);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ---------- PDF ----------
function buildClerkPdf(d) {
  return new Promise((resolve, reject) => {
    const PDFDocument = require('pdfkit'), ops = layout(d);
    let PLAIN = plain;
    const M = { top: 54, bottom: 58, left: 62, right: 62 };
    const doc = new PDFDocument({ size: 'A4', margins: M, bufferPages: true, info: { Title: `PCG-AOTC ${d.year} Annual Report`, Author: 'PCG AOTC' } });
    const out = []; doc.on('data', b => out.push(b)); doc.on('end', () => resolve(Buffer.concat(out))); doc.on('error', reject);
    const F = n => path.join(__dirname, 'fonts', n);
    const fonts = { R: 'Carlito-Regular.ttf', B: 'Carlito-Bold.ttf', DR: 'DejaVuSans.ttf', DB: 'DejaVuSans-Bold.ttf' };
    Object.entries(fonts).forEach(([k, f]) => doc.registerFont(k, fs.readFileSync(F(f))));
    doc.font('B'); const probe = { B: doc._font.font }; doc.font('R'); probe.R = doc._font.font;
    // Carlito first; a word with a letter it lacks goes to DejaVu, which has the Twi letters.
    // A sign in neither (some emoji) is left out of the PDF; it would print as a box.
    doc.font('DR'); const wide2 = doc._font.font;
    PLAIN = s => [...plain(s)].filter(ch => ch < ' ' || probe.R.hasGlyphForCodePoint(ch.codePointAt(0)) || wide2.hasGlyphForCodePoint(ch.codePointAt(0))).join('').replace(/[\ufe0f\u200d]/g, '');
    const use = (text, b, size) => { const k = b ? 'B' : 'R', ok = [...PLAIN(text)].every(ch => ch < ' ' || probe[k].hasGlyphForCodePoint(ch.codePointAt(0))); return doc.font(ok ? k : `D${k}`).fontSize(ok ? size : size * 0.88); };
    let wide = false;
    const W = () => doc.page.width - M.left - M.right, foot = () => doc.page.height - M.bottom;
    const page = () => doc.addPage({ size: 'A4', layout: wide ? 'landscape' : 'portrait', margins: M });
    const room = h => { if (doc.y + h > foot()) page(); };
    const say = (text, o = {}) => {
      text = PLAIN(text); use(text, o.b, o.size || 11.5);
      const at = { width: W() - (o.in || 0), align: o.align || 'left', lineGap: 1.5 };
      if (o.keep) room(Math.min(doc.heightOfString(text, at), 60) + o.keep);
      doc.fillColor(o.color || '#111').text(text, M.left + (o.in || 0), doc.y, at);
      doc.moveDown(o.after === undefined ? 0.45 : o.after);
    };
    // rows of cells { text, b, align, span, down }; the first `heads` rows repeat on a new page.
    const grid = (ws, rows, heads, size) => {
      const pad = 4, x0 = M.left;
      // A row taller than a good part of a page goes on as more rows, or its end would be cut off.
      const most = (doc.page.height - M.top - M.bottom) * 0.55;
      rows = rows.flatMap((r, i) => {
        if (i < heads || r.some(cl => cl.span || cl.down)) return [r];
        const parts = r.map((cl, c) => {
          use(cl.text, cl.b, size);
          const tall = t => doc.heightOfString(t || ' ', { width: ws[c] - pad * 2 }) > most, out = [];
          let words = PLAIN(cl.text).split(/(?<=\s)/);
          while (words.length && tall(words.join(''))) {
            let lo = 1, hi = words.length;
            while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tall(words.slice(0, mid).join(''))) hi = mid - 1; else lo = mid; }
            out.push(words.slice(0, lo).join('').trim()); words = words.slice(lo);
          }
          return [...out, words.join('').trim()];
        });
        return Array.from({ length: Math.max(...parts.map(t => t.length)) }, (_, n) => r.map((cl, c) => ({ ...cl, text: parts[c][n] || '' })));
      });
      const at = (r, skip) => { let c = 0; return r.map(cl => { while (skip && skip.has(c)) c++; const o = { ...cl, c, w: ws.slice(c, c + (cl.span || 1)).reduce((a, b) => a + b, 0) }; c += cl.span || 1; return o; }); };
      const down = r => { const s = new Set(); at(r).forEach(cl => { if (cl.down) s.add(cl.c); }); return s; };
      const placed = rows.map((r, i) => at(r, i && rows[i - 1].some(cl => cl.down) ? down(rows[i - 1]) : null));
      const high = placed.map(r => Math.max(size + pad * 2, ...r.filter(cl => !cl.down).map(cl => { use(cl.text, cl.b, size); return doc.heightOfString(PLAIN(cl.text) || ' ', { width: cl.w - pad * 2 }) + pad * 2; })));
      placed.forEach((r, i) => r.filter(cl => cl.down).forEach(cl => { use(cl.text, cl.b, size); const need = doc.heightOfString(PLAIN(cl.text) || ' ', { width: cl.w - pad * 2 }) + pad * 2; if (need > high[i] + high[i + 1]) high[i] = need - high[i + 1]; }));
      const draw = i => {
        const y = doc.y;
        placed[i].forEach(cl => {
          const cx = x0 + ws.slice(0, cl.c).reduce((a, b) => a + b, 0), h = cl.down ? high[i] + high[i + 1] : high[i];
          doc.rect(cx, y, cl.w, h).lineWidth(0.6);
          if (i < heads) doc.fillAndStroke('#E8EDF7', '#808080'); else doc.stroke('#808080');
          use(cl.text, cl.b, size); const th = doc.heightOfString(PLAIN(cl.text) || ' ', { width: cl.w - pad * 2 });
          doc.fillColor('#111').text(PLAIN(cl.text), cx + pad, y + (h - th) / 2 + 1, { width: cl.w - pad * 2, height: h, align: cl.align || 'left' });
        });
        doc.x = x0; doc.y = y + high[i];
      };
      room(high.slice(0, heads + 1).reduce((a, b) => a + b, 0) + 2);
      rows.forEach((_, i) => {
        if (i >= heads && doc.y + high[i] > foot()) { page(); for (let h = 0; h < heads; h++) draw(h); }
        draw(i);
      });
      doc.moveDown(0.8);
    };
    const th = text => ({ text, b: true });
    const chart = (c, x0, w, h) => {
      const y0 = doc.y, colours = shades(c.series.length).map(v => `#${v}`);
      doc.rect(x0, y0, w, h).lineWidth(0.5).stroke('#D0D0D0');
      use(c.title, true, 11.5); doc.fillColor('#111').text(c.title, x0, y0 + 8, { width: w, align: 'center', lineBreak: false });
      const top = y0 + 40, base = y0 + h - 52, max = Math.max(1, ...c.series.flatMap(s => s.values.map(v => Number(v) || 0))), step = w - 24, cw = step / c.cats.length, bw = Math.min(46, cw * 0.82 / c.series.length);
      for (let g = 1; g <= 4; g++) doc.moveTo(x0 + 12, base - (base - top) * g / 4).lineTo(x0 + w - 12, base - (base - top) * g / 4).lineWidth(0.4).stroke('#E3E3E3');
      c.cats.forEach((cat, i) => {
        const left = x0 + 12 + cw * i + (cw - bw * c.series.length) / 2;
        c.series.forEach((s, j) => {
          const v = s.values[i]; if (v === null || v === undefined) return;
          const bh = (base - top) * Number(v) / max;
          doc.rect(left + bw * j, base - bh, bw - 1, bh).fill(colours[j]);
          doc.font('R').fontSize(7.5).fillColor('#111').text(num(v), left + bw * j - 8, base - bh - 10, { width: bw + 15, align: 'center', lineBreak: false });
        });
        if (c.cats.length > 1) doc.font('R').fontSize(8).fillColor('#111').text(cat, x0 + 12 + cw * i + 2, base + 4, { width: cw - 4, align: 'center', height: 26 });
      });
      doc.moveTo(x0 + 12, base).lineTo(x0 + w - 12, base).lineWidth(0.7).stroke('#999');
      let lx = x0 + w / 2 - c.series.length * 24;
      c.series.forEach((s, j) => { doc.rect(lx, y0 + h - 15, 8, 8).fill(colours[j]); doc.font('R').fontSize(9).fillColor('#111').text(s.name, lx + 11, y0 + h - 16.5, { lineBreak: false }); lx += 48; });
      doc.x = M.left;
    };
    let pairAt = null;
    ops.forEach((op, at) => {
      const next = (ops[at + 1] || {}).k, end = next === 'sign' ? 135 : 0;
      if (op.k === 'title') say(op.text, { b: true, size: 13, align: 'center', after: 0.6 });
      else if (op.k === 'h1') { if (doc.y > M.top + 4) doc.moveDown(0.4); say(op.text, { b: true, size: 13, keep: next === 'h2' ? 135 : 95, after: 0.3 }); }
      else if (op.k === 'h2') { if (!op.bullet && doc.y > M.top + 4) doc.moveDown(0.35); say(op.bullet ? `• ${op.text}` : op.text, { b: true, size: 11.5, keep: 95, after: 0.25 }); }
      else if (op.k === 'p') say(op.text, { align: 'justify', keep: end || (next === 'h1' && /:$/.test(op.text) ? 110 : 0) });
      else if (op.k === 'todo') say(op.text, { color: '#B00020', keep: end });
      else if (op.k === 'item') { use('-', false, 11.5); room(doc.currentLineHeight() + 2); const y = doc.y; doc.fillColor('#111').text('-', M.left + 14, y, { lineBreak: false }); doc.y = y; say(op.text, { in: 26, after: 0.2 }); }
      else if (op.k === 'label') {
        if (op.subject) doc.moveDown(0.3);
        room(op.subject ? 60 : 30);
        use(op.label, true, 11.5); doc.fillColor('#111').text(op.label + (op.text ? ' ' : ''), M.left, doc.y, { continued: !!op.text, width: W(), lineGap: 1.5 });
        if (op.text) { const s = PLAIN(op.text); use(s, op.subject, 11.5); doc.text(s, { width: W(), lineGap: 1.5 }); }
        doc.moveDown(0.25);
      } else if (op.k === 'people') grid([30, (W() - 30) * 0.5, (W() - 30) * 0.5], [[th(''), th('NAME'), th('POSITION')], ...op.rows.map((r, i) => [{ text: `${i + 1}.` }, { text: r.name }, { text: r.position }])], 1, 11);
      else if (op.k === 'names') {
        const half = Math.ceil(op.names.length / 2), n = W() / 2 - 30;
        grid([30, n, 30, n], [['No.', 'NAME', 'No.', 'NAME'].map(th), ...Array.from({ length: half }, (_, i) => [`${i + 1}.`, op.names[i], op.names[i + half] ? `${i + half + 1}.` : '', op.names[i + half] || ''].map(text => ({ text })))], 1, 11);
      } else if (op.k === 'table') {
        const f = fit(op.rows, Math.floor(W()), (w, size) => { use(w, true, size); return doc.widthOfString(PLAIN(w)); }, 10);
        grid(f.ws, op.rows.map((r, i) => r.map(v => ({ text: v, b: !i || /^total$/i.test(r[0]), align: i && AMOUNT.test(v) ? 'right' : 'left' }))), 1, f.size);
      }
      else if (op.k === 'stats') {
        const last = [48, 72, 78], m = (W() - 36 - 198) / 15, ws = [36, ...Array(15).fill(m), ...last], mid = text => ({ text, align: 'center' });
        grid(ws, [[{ ...th('YEAR'), down: true, align: 'center' }, ...STAT_HEAD.slice(1, 6).map(v => ({ ...th(v), span: 3, align: 'center' })), ...STAT_HEAD.slice(6).map(v => ({ ...th(v), down: true, align: 'center' }))],
          Array.from({ length: 15 }, (_, i) => ({ ...th('MFT'[i % 3]), align: 'center' })),
          ...op.rows.map(s => statCells(s).map((v, i) => ({ ...mid(v), b: !i || i === 16 })))], 2, 8.5);
      } else if (op.k === 'chart' && op.half) {
        const h = 235, w1 = W() * 0.62;
        if (pairAt === null) { room(h); pairAt = doc.y; chart(op, M.left, w1 - 8, h); doc.y = pairAt; } else { doc.y = pairAt; chart(op, M.left + w1, W() - w1, h); doc.y = pairAt + h + 8; pairAt = null; }
      } else if (op.k === 'chart') { room(235); const y = doc.y; chart(op, M.left, W(), 220); doc.y = y + 232; }
      else if (op.k === 'wide') { wide = op.on; page(); }
      else if (op.k === 'sign') {
        room(110); doc.moveDown(1.2); const y = doc.y, w = W() / op.people.length;
        op.people.forEach(([how, name, post], i) => {
          const at = M.left + w * i, o = { width: w - 10 };
          doc.font('R').fontSize(11.5).fillColor('#111').text(how, at, y, o); doc.text('……………………………………', at, y + 38, o);
          use(name, true, 11.5).text(PLAIN(name || ' '), at, y + 54, o); doc.font('B').fontSize(11.5).text(post, at, doc.y, o);
        });
      }
    });
    const r = doc.bufferedPageRange();
    for (let i = 0; i < r.count; i++) {
      doc.switchToPage(i); const b = doc.page.margins.bottom; doc.page.margins.bottom = 0;
      doc.font('R').fontSize(9).fillColor('#555').text(`Page ${i + 1}`, M.left, doc.page.height - 36, { width: doc.page.width - M.left - M.right, align: 'center', lineBreak: false });
      doc.page.margins.bottom = b;
    }
    doc.end();
  });
}

module.exports = { buildClerkDocx, buildClerkPdf, layout };
