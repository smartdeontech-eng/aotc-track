// One description of a document, drawn as PDF or as Word, so the two cannot
// disagree. A document is a list of blocks:
//   { h: 1|2|3, text }   { p: text, bold, italic, center }   { list: [..], kind: 'num'|'alpha'|'dot' }
//   { table: { cols: [{ label, width }], rows: [[..]] } }    { gap: points }   { page: true }
//   { sign: [[label, name], ..] }
'use strict';
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const ROOT = path.join(__dirname, '..');
const CREST = path.join(ROOT, 'public', 'img', 'logo.png');
const FONT = path.join(__dirname, 'fonts', 'Carlito-Regular.ttf'), BOLD = path.join(__dirname, 'fonts', 'Carlito-Bold.ttf');
const A4 = { width: 595.28, height: 841.89 }, M = { top: 56, bottom: 62, left: 58, right: 58 }, W = A4.width - M.left - M.right;
const mark = (b, i) => (b.marks ? b.marks[i] : marked(b.kind, i));
const marked = (kind, i) => (kind === 'num' ? `${i + 1}.` : kind === 'alpha' ? `${i < 26 ? String.fromCharCode(65 + i) : i + 1}.` : '•');
// Pasted text carries characters no font draws and Word will not open.
const str = v => String(v == null ? '' : v).normalize('NFC').replace(/\r\n?|\x0B|\x0C/g, '\n').replace(/\t/g, ' ').replace(/[\x00-\x08\x0E-\x1F\x7F\u200B-\u200D\u2060\uFEFF\uFE0F]/g, '').replace(/\u2011/g, '-');
const plain = str;

// The least a table needs under its heading: its first row, or a good piece of a very tall one.
const firstRow = (cells, high, full) => { const h = high(cells, false); return h > full ? 130 : h; };

function pdf(title, blocks, { masthead = true, numbers = true, footer = '' } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: M, bufferPages: true, info: { Title: title, Author: 'AOTC Track' } });
    const out = []; doc.on('data', c => out.push(c)); doc.on('end', () => resolve(Buffer.concat(out))); doc.on('error', reject);
    doc.registerFont('R', FONT); doc.registerFont('B', BOLD);
    const BOTTOM = A4.height - M.bottom;
    // A letter the font cannot draw would print as a box: an emoji, a rare accent.
    doc.font('B'); const fb = doc._font.font; doc.font('R'); const fr = doc._font.font;
    const str = v => [...plain(v)].filter(c => c === '\n' || (fr.hasGlyphForCodePoint(c.codePointAt(0)) && fb.hasGlyphForCodePoint(c.codePointAt(0)))).join('');
    const room = n => { if (doc.y + n > BOTTOM) doc.addPage(); };
    const say = (text, o = {}) => {
      doc.font(o.bold ? 'B' : 'R').fontSize(o.size || 11).fillColor(o.color || '#000')
        .text(str(text), M.left + (o.in || 0), doc.y, { width: W - (o.in || 0), align: o.center ? 'center' : 'left', lineGap: 1.5, oblique: !!o.italic });
      doc.x = M.left;
    };
    if (masthead) {
      try { if (fs.existsSync(CREST)) { doc.image(CREST, (A4.width - 54) / 2, doc.y, { fit: [54, 62] }); doc.y += 68; } } catch (e) { /* no crest, still a document */ }
      say('PRESBYTERIAN CHURCH OF GHANA', { bold: true, center: true, size: 13 });
      say('ADABRAKA OFFICIAL TOWN CONGREGATION', { bold: true, center: true, size: 11.5 });
      doc.moveDown(0.3); doc.moveTo(M.left, doc.y).lineTo(A4.width - M.right, doc.y).lineWidth(1.1).stroke('#1D3F94'); doc.y += 10;
    }
    const table = ({ cols, rows }) => {
      const total = cols.reduce((n, c) => n + c.width, 0), w = cols.map(c => c.width / total * W), pad = 4, size = 9.5;
      const high = (cells, bold) => { doc.font(bold ? 'B' : 'R').fontSize(size); return Math.max(...cells.map((c, i) => doc.heightOfString(str(c) || ' ', { width: w[i] - pad * 2 }))) + pad * 2; };
      const draw = (cells, head, h) => {
        const y = doc.y; let x = M.left;
        cells.forEach((c, i) => {
          if (head) doc.rect(x, y, w[i], h).fill('#E6EBF7');
          doc.rect(x, y, w[i], h).lineWidth(0.5).stroke('#667');
          doc.font(head ? 'B' : 'R').fontSize(size).fillColor('#000').text(str(c), x + pad, y + pad, { width: w[i] - pad * 2, height: h - pad });
          x += w[i];
        });
        doc.x = M.left; doc.y = y + h;
      };
      const head = cols.map(c => c.label), hh = high(head, true), full = BOTTOM - M.top - hh;
      if (rows.length) room(hh + firstRow(rows[0].map(str), high, full)); draw(head, true, hh);
      rows.forEach(cells => {
        // A cell taller than a page is carried on in rows of its own.
        let left = cells.map(str);
        while (left) {
          let now = left, rest = null;
          // It starts in the space that is left rather than leave most of a page empty.
          const space = BOTTOM - doc.y, lim = high(left, false) > full && space > 120 ? space : full;
          if (high(left, false) > lim) {
            rest = left.map(() => ''); now = left.map((c, i) => {
              doc.font('R').fontSize(size);
              if (doc.heightOfString(c || ' ', { width: w[i] - pad * 2 }) + pad * 2 <= lim) return c;
              const words = c.split(/(?<=\s)/); let a = 0, b = words.length;
              while (a < b) { const m = (a + b + 1) >> 1; if (doc.heightOfString(words.slice(0, m).join(''), { width: w[i] - pad * 2 }) + pad * 2 <= lim) a = m; else b = m - 1; }
              const k = Math.max(1, a); rest[i] = words.slice(k).join(''); return words.slice(0, k).join('');
            });
            if (!rest.some(Boolean)) rest = null;
          }
          const h = Math.min(high(now, false), lim);
          if (doc.y + h > BOTTOM) { doc.addPage(); draw(head, true, hh); }
          draw(now, false, h); left = rest;
        }
      });
      doc.y += 8;
    };
    // How much a heading must have under it, so it never ends a page alone.
    const all = blocks.filter(Boolean);
    const under = i => {
      const b = all[i]; if (!b || b.page) return 0;
      if (b.h) { const size = [0, 14, 12, 11][b.h]; doc.font('B').fontSize(size); return doc.heightOfString(str(b.text), { width: W }) + 16 + under(i + 1); }
      if (b.table) { const t = b.table.cols.reduce((n, c) => n + c.width, 0); doc.font('R').fontSize(9.5); return 30 + ((h => (h > BOTTOM - M.top - 40 ? 130 : h))(b.table.rows.length ? Math.max(...b.table.rows[0].map((c, k) => doc.heightOfString(str(c) || ' ', { width: b.table.cols[k].width / t * W - 8 }))) + 8 : 0)); }
      return 36;
    };
    all.forEach((b, at) => {
      if (b.page) { doc.addPage(); return; }
      if (b.gap) { doc.y += b.gap; return; }
      if (b.h) { const size = [0, 14, 12, 11][b.h]; room(Math.min(under(at), BOTTOM - M.top - 10)); doc.moveDown(b.h === 1 ? 0.2 : 0.5); say(b.text, { bold: true, size, center: b.h === 1, color: b.h === 2 ? '#1D3F94' : '#000' }); doc.moveDown(0.15); return; }
      if (b.list) {
        b.list.forEach((t, i) => {
          doc.font('R').fontSize(11); room(Math.min(40, doc.heightOfString(str(t), { width: W - 28 })) + 2);
          const y = doc.y, pg = doc.bufferedPageRange().count;
          doc.fillColor('#000').text(mark(b, i), M.left + 6, y, { width: 22, lineBreak: false });
          if (doc.bufferedPageRange().count === pg) doc.y = y;
          say(t, { in: 28 }); doc.y += 2;
        });
        doc.moveDown(0.25); return;
      }
      if (b.table) { table(b.table); return; }
      if (b.sign) { doc.font('R').fontSize(11); room(75 + Math.max(...b.sign.map(([, n]) => doc.heightOfString(str(n) || ' ', { width: W / b.sign.length - 12 })))); doc.moveDown(1.6); const y = doc.y, cw = W / b.sign.length; let low = y; b.sign.forEach(([l, n], i) => { doc.font('B').fontSize(11).fillColor('#000').text(l, M.left + cw * i, y, { width: cw - 12 }); doc.font('R').text(str(n) || '\n', { width: cw - 12 }); doc.text('\n.......................................'); low = Math.max(low, doc.y); }); doc.x = M.left; doc.y = low; return; }
      str(b.p).split('\n').forEach(line => { if (line.trim()) say(line, b); else doc.moveDown(0.4); });
      doc.moveDown(0.35);
    });
    if (numbers) {
      const { start, count } = doc.bufferedPageRange();
      for (let i = start; i < start + count; i++) {
        doc.switchToPage(i); const keep = doc.page.margins.bottom; doc.page.margins.bottom = 0;
        doc.font('R').fontSize(8.5).fillColor('#555').text(`${footer ? `${footer}  |  ` : ''}Page ${i + 1} of ${count}`, M.left, A4.height - 36, { width: W, align: 'center', lineBreak: false });
        doc.page.margins.bottom = keep;
      }
    }
    doc.end();
  });
}

async function docx(title, blocks) {
  const D = require('docx');
  const F = 'Calibri', side = { style: D.BorderStyle.SINGLE, size: 4, color: '666677' };
  const run = (t, o = {}) => new D.TextRun({ text: str(t), font: F, size: (o.size || 11) * 2, bold: !!o.bold, italics: !!o.italic, color: o.color });
  const para = (t, o = {}) => new D.Paragraph({ alignment: o.center ? D.AlignmentType.CENTER : D.AlignmentType.LEFT, spacing: { before: o.before || 0, after: o.after == null ? 100 : o.after }, keepNext: !!o.next, heading: o.heading, pageBreakBefore: !!o.page, indent: o.hang ? { left: 560, hanging: 380 } : undefined, tabStops: o.hang ? [{ type: D.TabStopType.LEFT, position: 560 }] : undefined, children: [].concat(t).map(x => (x instanceof D.TextRun ? x : run(x, o))) });
  const kids = [];
  try { kids.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [new D.ImageRun({ type: 'png', data: fs.readFileSync(CREST), transformation: { width: 62, height: 70 } })] })); } catch (e) { /* no crest */ }
  kids.push(para('PRESBYTERIAN CHURCH OF GHANA', { bold: true, center: true, size: 13, after: 0 }), para('ADABRAKA OFFICIAL TOWN CONGREGATION', { bold: true, center: true, size: 11.5, after: 160 }));
  let page = false;
  const add = (t, o = {}) => { kids.push(para(t, { ...o, page })); page = false; };
  blocks.filter(Boolean).forEach(b => {
    if (b.page) { page = true; return; }
    if (b.gap) { add('', { after: b.gap * 20 }); return; }
    if (b.h) { add(b.text, { bold: true, size: [0, 14, 12, 11][b.h], center: b.h === 1, before: b.h === 1 ? 60 : 200, after: 80, next: true, color: b.h === 2 ? '1D3F94' : '000000', heading: D.HeadingLevel[`HEADING_${b.h}`] }); return; }
    if (b.list) { b.list.forEach((t, i) => add([new D.TextRun({ text: `${mark(b, i)}\t`, font: F, size: 22 }), ...str(t).split('\n').map((x, k) => new D.TextRun({ text: x, font: F, size: 22, break: k ? 1 : 0 }))], { hang: true, after: 50 })); return; }
    if (b.table) {
      if (page) add('', { after: 0 });
      const total = b.table.cols.reduce((n, c) => n + c.width, 0);
      const cell = (t, i, head) => new D.TableCell({ width: { size: Math.round(b.table.cols[i].width / total * 9600), type: D.WidthType.DXA }, shading: head ? { type: D.ShadingType.CLEAR, fill: 'E6EBF7' } : undefined, margins: { top: 50, bottom: 50, left: 90, right: 90 }, borders: { top: side, bottom: side, left: side, right: side }, children: str(t).split('\n').map(x => para(x, { bold: head, size: 10, after: 0 })) });
      kids.push(new D.Table({ width: { size: 9600, type: D.WidthType.DXA }, columnWidths: b.table.cols.map(c => Math.round(c.width / total * 9600)), rows: [new D.TableRow({ tableHeader: true, children: b.table.cols.map((c, i) => cell(c.label, i, true)) }), ...b.table.rows.map(r => new D.TableRow({ cantSplit: str(r.join('')).length < 1500, children: r.map((t, i) => cell(t, i, false)) }))] }), para('', { after: 80 }));
      return;
    }
    if (b.sign) { const none = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' }, edge = { top: none, bottom: none, left: none, right: none }; kids.push(para('', { after: 200 }), new D.Table({ width: { size: 9600, type: D.WidthType.DXA }, rows: [new D.TableRow({ children: b.sign.map(([l, n]) => new D.TableCell({ borders: edge, width: { size: Math.round(9600 / b.sign.length), type: D.WidthType.DXA }, children: [para(l, { bold: true, after: 40 }), ...(str(n) || ' ').split('\n').map(x => para(x, { after: 0 })), para('.......................................', { before: 400 })] })) })] })); return; }
    str(b.p).split('\n').forEach(line => add(line, { bold: b.bold, italic: b.italic, center: b.center }));
  });
  return D.Packer.toBuffer(new D.Document({ title, creator: 'AOTC Track', sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1100, bottom: 1100, left: 1150, right: 1150 } } }, footers: { default: new D.Footer({ children: [new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: [new D.TextRun({ font: F, size: 17, children: ['Page ', D.PageNumber.CURRENT, ' of ', D.PageNumber.TOTAL_PAGES] })] })] }) }, children: kids }] }));
}
module.exports = { pdf, docx };
