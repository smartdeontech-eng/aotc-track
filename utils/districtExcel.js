// Fills the official PCG District Excel template ("2026 Quarterly Data Input")
// with the system's data for a chosen quarter, preserving the template's
// structure and formulas — the auto-generated sheets (Quarterly Report,
// Annual Report, For District Template) recalculate from these inputs.
const ExcelJS = require('exceljs');
const path = require('path');
const db = require('./db');
const RF = require('../public/js/report-figures');

const TEMPLATE = path.join(__dirname, '..', 'templates', 'tyrp-template.xlsx');
// The District's workbook is made for one year: its dates and old figures are that
// year's. Another year needs the District's own template for it.
const TEMPLATE_YEAR = 2026;
const QCOL = { 1: 4, 2: 5, 3: 6, 4: 7 }; // D,E,F,G

// What a cell SAYS. Most codes and units in the template are formulas onto the
// Annual Plan sheet, so .value is an object ({ formula, result }), not text.
function textOf(cell) {
  let v = cell.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) v = v.richText ? v.richText.map(t => t.text).join('') : v.result;
  return v === null || v === undefined || typeof v === 'object' ? '' : String(v).trim();
}

// A date as people type it here, day first: 05/03/2026 is 5 March. Also
// 2026-03-05, "5 March 2026" and "5th March" (this report's year). `new Date()`
// would read the first as 3 May. Midnight UTC, which is how Excel days are
// written. null when it is not a date.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function parseDay(v, year) {
  if (v instanceof Date) return isNaN(v) ? null : v;
  const s = String(v == null ? '' : v).trim().toLowerCase();
  let m, y, mo, d;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(t.*)?$/.exec(s))) [y, mo, d] = [m[1], m[2], m[3]];
  else if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})$/.exec(s))) [d, mo, y] = [m[1], m[2], m[3]];
  else if ((m = /^(?:[a-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?[\s\-]+([a-z]{3,9})\.?,?(?:[\s\-]+(\d{4}|\d{2}))?$/.exec(s))) [d, mo, y] = [m[1], MONTHS.indexOf(m[2].slice(0, 3)) + 1, m[3] || year];
  else if ((m = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?$/.exec(s))) [mo, d, y] = [MONTHS.indexOf(m[1].slice(0, 3)) + 1, m[2], m[3] || year];
  else return null;
  y = Number(y); if (y < 100) y += 2000;
  const out = new Date(Date.UTC(y, Number(mo) - 1, Number(d)));
  return out.getUTCMonth() === Number(mo) - 1 && out.getUTCDate() === Number(d) ? out : null;
}

async function fillDistrictExcel({ year, quarter }) {
  year = Number(year); quarter = Number(quarter);
  if (year !== TEMPLATE_YEAR) throw Object.assign(new Error(`The District Excel template in the app is for ${TEMPLATE_YEAR}. The ${year} return needs the District's ${year} template: ask the administrator to have it added.`), { status: 400 });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(TEMPLATE);
  const ws = wb.getWorksheet('2026 Quarterly Data Input');
  if (!ws) throw new Error('Template is missing the "2026 Quarterly Data Input" sheet.');

  // exceljs re-serialises some of the template's conditional-formatting rules
  // with invalid operators, producing a file strict readers reject. The rules
  // are purely cosmetic (cell highlighting), so strip them on output.
  wb.worksheets.forEach(sheet => {
    if (sheet.conditionalFormattings) sheet.conditionalFormattings = [];
    try { sheet.removeConditionalFormatting && sheet.removeConditionalFormatting(); } catch (e) {}
  });
  const col = QCOL[quarter];

  const { figuresFor, isParentOwner } = require('./goalRollup');
  // The same figure the quarterly report prints.
  const F = figuresFor(year);
  const goals = db.findAll('goals', g => g.year === year && (g.source === 'tyrp' || g.source === 'merged'));
  // A shared goal is stored once per owner, all under the same code. This map
  // used to take whichever copy sorted last, so ME-02 was being returned to the
  // District as the Bible Study and Prayer Group's figure and CLN-02 as the
  // Women's Fellowship's. The District wants the RESPONSIBLE COMMITTEE's row.
  const gmap = {};
  goals.forEach(g => {
    const key = g.code.replace(/\s/g, '');
    const prev = gmap[key];
    if (!prev || (!isParentOwner(prev) && isParentOwner(g))) gmap[key] = g;
  });

  // Writes only where the app has a value: a figure already typed in the
  // template is never cleared.
  function setVal(row, value, unit, target) {
    if (value === null || value === undefined || value === '') return;
    const cell = ws.getRow(row).getCell(col);
    const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
    if (RF.isDate(unit)) cell.value = parseDay(value, year) || value;
    else if (isNaN(n)) cell.value = value;
    else if (RF.isPercent(unit)) {
      // Excel keeps 80% as 0.8.
      cell.value = Math.round(RF.percentOf(n, target) * 1000) / 100000;
      if (!/%/.test(cell.numFmt || '')) cell.numFmt = '0.0%';
    } else cell.value = n;
  }

  // ---- CQDI-1: per-goal KPI rows (14–106): code in col A, KPI rows have a
  // unit in col C. The code cell is merged over all of a goal's rows, so it
  // reads the same on each: the count restarts only when the code CHANGES.
  // (One row, OG-05, has lost its code; the Annual Plan sheet, laid out row for
  // row the same, still has it.)
  const plan = wb.getWorksheet('2026 Annual Plan');
  let cur = null, curCode = '', kidx = -1;
  for (let r = 14; r <= 106; r++) {
    const code = (textOf(ws.getRow(r).getCell(1)) || (plan ? textOf(plan.getRow(r).getCell(1)) : '')).replace(/\s/g, '');
    if (code && code !== curCode) { curCode = code; cur = gmap[code] || null; kidx = -1; }
    if (!cur || !textOf(ws.getRow(r).getCell(3))) continue;
    kidx += 1;
    // The congregation's own extra KPIs ('so') have no row in the template.
    const at = (cur.kpis || []).map((k, i) => i).filter(i => cur.kpis[i].origin !== 'so')[kidx];
    if (at === undefined) continue;
    const kpi = cur.kpis[at];
    setVal(r, F.value(cur, at, quarter), kpi.unit, kpi.target);
  }

  // ---- CQDI-2: membership rows 111–115
  const mem = db.findOne('membership_quarterly', m => m.year === year && m.quarter === quarter);
  if (mem && mem.categories) {
    const order = ['children', 'juniorYouth', 'youth', 'youngAdults', 'adults'];
    // These cells hold formulas, some sharing the row above's. Give each its
    // own copy first, or replacing one breaks the ones that lean on it.
    order.forEach((k, i) => {
      const c = ws.getRow(111 + i).getCell(col);
      if (c.formula) c.value = { formula: c.formula, result: c.result };
    });
    order.forEach((k, i) => setVal(111 + i, mem.categories[k]));
  }

  // ---- CQDI-4/5: lands (187+) & properties (221+)
  const pd = db.findOne('pdbp_quarterly', p => p.year === year && p.quarter === quarter);
  if (pd) {
    (pd.lands || []).forEach((l, i) => { if (l.status) setVal(187 + i, l.status); });
    (pd.properties || []).forEach((x, i) => { if (x.insured) setVal(221 + i, x.insured); });
  }

  // ---- CQDI-3: weekly attendance rows (121–178) — date in col B;
  // C=Children's, D=JY, E=Adult in-person · F=Children's, G=JY, H=Adult online
  const services = db.findAll('service_attendance', s => s.year === year && s.quarter === quarter);
  if (services.length) {
    const byDate = {};
    services.forEach(s => {
      const k = s.date;
      byDate[k] = byDate[k] || { cs: 0, jy: 0, adult: 0, csOn: 0, jyOn: 0, adultOn: 0 };
      byDate[k].cs += (s.counts.cs.male + s.counts.cs.female);
      byDate[k].jy += (s.counts.jy.male + s.counts.jy.female);
      // Adults include CS teachers and JY leaders (they are adults serving
      // away from the main hall).
      byDate[k].adult += (s.counts.adult.male + s.counts.adult.female)
        + (s.counts.cs.teachersMale || 0) + (s.counts.cs.teachersFemale || 0)
        + (s.counts.jy.leadersMale || 0) + (s.counts.jy.leadersFemale || 0);
      byDate[k].csOn += s.counts.cs.online || 0;
      byDate[k].jyOn += s.counts.jy.online || 0;
      byDate[k].adultOn += s.counts.adult.online || 0;
    });
    for (let r = 121; r <= 178; r++) {
      const cellB = ws.getRow(r).getCell(2).value;
      if (!cellB) continue;
      const d2 = cellB instanceof Date ? cellB : new Date(cellB);
      if (isNaN(d2)) continue;
      const key = d2.toISOString().slice(0, 10);
      const v = byDate[key];
      if (!v) continue;
      ws.getRow(r).getCell(3).value = v.cs;
      ws.getRow(r).getCell(4).value = v.jy;
      ws.getRow(r).getCell(5).value = v.adult;
      ws.getRow(r).getCell(6).value = v.csOn;
      ws.getRow(r).getCell(7).value = v.jyOn;
      ws.getRow(r).getCell(8).value = v.adultOn;
    }
  }

  // ---- CQDI-6: earmarked (246–250) · CQDI-7: almanac (255–268)
  const fin = db.findOne('finance_quarterly', f => f.year === year && f.quarter === quarter);
  if (fin) {
    const e = fin.earmarked || {};
    setVal(246, e.missionsEvangelism); setVal(247, e.welfare); setVal(248, e.education);
    setVal(249, e.scholarship); setVal(250, e.totalAllExpenditure);
    (fin.almanac || []).forEach((a, i) => {
      const dateRow = 255 + i * 2;
      if (a.date) setVal(dateRow, a.date, 'date');
      if (a.amount !== null && a.amount !== undefined) setVal(dateRow + 1, a.amount);
    });
  }

  return wb.xlsx.writeBuffer();
}

module.exports = { fillDistrictExcel, parseDay };
