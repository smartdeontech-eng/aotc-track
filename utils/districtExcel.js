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
const ACTIVITY_ROWS = 20; // on each committee's AQT and QAR sheet
// Where the days of training are added up, by the goal's row and the quarter:
// [column of the total, first and last activity, row of "No. of Persons"].
const TRAINING = {
  33: [[14, 10, 13, 35], [19, 15, 18, 35], [24, 20, 23, 35], [29, 25, 28, 35]],
  34: [[14, 10, 13, 40], [19, 15, 18, 40], [24, 20, 23, 40], [29, 25, 28, 40]],
  101: [[15, 10, 14, 93], [21, 16, 20, 93], [15, 10, 14, 99], [21, 16, 20, 99]],
};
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
  // `blankOnly` (an earlier quarter): only a cell with nothing in it is filled.
  let col = QCOL[quarter], blankOnly = false;
  const empty = cell => { const v = cell.value; return v === null || v === undefined || v === '' || (typeof v === 'object' && !!(v.formula || v.sharedFormula) && !v.result); };
  function setVal(row, value, unit, target) {
    if (value === null || value === undefined || value === '') return;
    const cell = ws.getRow(row).getCell(col);
    if (blankOnly && !empty(cell)) return;
    const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
    if (RF.isDate(unit)) cell.value = parseDay(value, year) || value;
    else if (isNaN(n)) cell.value = value;
    else if (RF.isPercent(unit)) {
      // Excel keeps 80% as 0.8.
      cell.value = Math.round(RF.percentOf(n, target) * 1000) / 100000;
      if (!/%/.test(cell.numFmt || '')) cell.numFmt = '0.0%';
    } else cell.value = n;
  }

  // The quarter asked for, and the ones before it: the workbook's own Annual
  // Report adds up all four, so a Q4 return without Q3 gave the wrong year.
  // What the District typed for Q1 and Q2 2026 stays (the user, 29 Dec 2026).
  for (let q = 1; q <= quarter; q++) { col = QCOL[q]; blankOnly = q < quarter; fillQuarter(q); }

  function fillQuarter(quarter) {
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
    if (TRAINING[r]) training(TRAINING[r][quarter - 1], F.value(cur, at, quarter));
    if (r === 100) bibleClubs(cur, at);
  }

  // Three goals are not read from their own row: the workbook takes them from
  // little tables at the side. AHRM-01, AHRM-02 and CLN-05 (days of training)
  // want persons and days for each activity; the app keeps the total, which goes
  // where the table adds up, unless somebody has filled in the activities.
  function training([total, first, last, persons], value) {
    const n = Number(String(value ?? '').replace(/,/g, ''));
    if (value === null || value === undefined || value === '' || isNaN(n)) return;
    const typed = [];
    for (let c = first; c <= last; c++) [0, 1].forEach(i => typed.push(ws.getRow(persons + i).getCell(c)));
    if (typed.some(c => (blankOnly ? !empty(c) : Number(c.value)))) return;
    ws.getRow(persons + 2).getCell(total).value = n;
  }
  // CLN-04's attendance comes from the week by week column; the app has one
  // average for each quarter. The table's figure is for the year so far.
  function bibleClubs(goal, at) {
    const span = [[121, 134], [135, 149], [150, 162], [163, 178]][quarter - 1];
    for (let r = 121; r <= span[1]; r++) { const c = ws.getRow(r).getCell(17); if (r >= span[0] && blankOnly ? !empty(c) : Number(c.value)) return; }
    const list = [1, 2, 3, 4].slice(0, quarter).map(q => F.value(goal, at, q)).filter(v => v !== null && v !== undefined && v !== '').map(Number).filter(v => !isNaN(v));
    if (list.length) ws.getRow(178 + quarter).getCell(17).value = Math.round(list.reduce((a, b) => a + b, 0) / list.length);
  }

  // ---- CQDI-2: membership rows 111–115
  const mem = db.findOne('membership_quarterly', m => m.year === year && m.quarter === quarter);
  // Men and women go in their own columns (I to P) and the workbook adds them.
  // A category entered as one number, as before 30 Dec 2026, replaces the sum.
  if (mem && mem.categories) {
    const split = mem.split || {};
    const order = ['children', 'juniorYouth', 'youth', 'youngAdults', 'adults'];
    // These cells hold formulas, some sharing the row above's. Give each its
    // own copy first, or replacing one breaks the ones that lean on it.
    order.forEach((k, i) => {
      const c = ws.getRow(111 + i).getCell(col);
      if (c.formula) c.value = { formula: c.formula, result: c.result };
    });
    order.forEach((k, i) => {
      const s = split[k] || {}, at = 9 + (quarter - 1) * 2;
      if ([s.male, s.female].every(v => v === null || v === undefined || v === '')) return setVal(111 + i, mem.categories[k]);
      const row = ws.getRow(111 + i);
      [s.male, s.female].forEach((v, j) => { const c = row.getCell(at + j); if (!blankOnly || empty(c)) c.value = Number(v) || 0; });
    });
  }

  // ---- CQDI-4/5: lands (187+) & properties (221+)
  const pd = db.findOne('pdbp_quarterly', p => p.year === year && p.quarter === quarter);
  if (pd) {
    // Four columns further on: is the land in court, was the cover bought through TIB.
    const beside = (r, v) => { const c = ws.getRow(r).getCell(col + 4); if (v && (!blankOnly || empty(c))) c.value = v; };
    (pd.lands || []).forEach((l, i) => { if (l.status) setVal(187 + i, l.status); beside(187 + i, l.litigation); });
    (pd.properties || []).forEach((x, i) => { if (x.insured) setVal(221 + i, x.insured); beside(221 + i, x.tib); });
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
      if (!v || (blankOnly && [3, 4, 5, 6, 7, 8].some(c => !empty(ws.getRow(r).getCell(c))))) continue;
      ws.getRow(r).getCell(3).value = v.cs;
      ws.getRow(r).getCell(4).value = v.jy;
      ws.getRow(r).getCell(5).value = v.adult;
      ws.getRow(r).getCell(6).value = v.csOn;
      ws.getRow(r).getCell(7).value = v.jyOn;
      ws.getRow(r).getCell(8).value = v.adultOn;
    }
  }

  // The generational groups' own meetings, in the same weeks (columns I to L in
  // person, M to P online). CLN-02 is worked out from these. A row is the week
  // that starts on its date; a group that met twice in a week has the average.
  const GROUP_COL = { YPG: 9, YAF: 10, WF: 11, MF: 12 };
  const starts = [];
  for (let r = 121; r <= 178; r++) {
    const v = ws.getRow(r).getCell(2).value, d = v instanceof Date ? v : new Date(v || NaN);
    if (!isNaN(d)) starts.push({ r, key: d.toISOString().slice(0, 10), sunday: d.getUTCDay() === 0 });
  }
  const weekOf = key => starts.find(s => s.key === key) || starts.filter(s => s.sunday && s.key < key).pop() || starts[0];
  const n0 = v => Number(v) || 0;
  const met = {};
  db.findAll('group_attendance', g => Number(g.year) === year && Number(g.quarter) === quarter).forEach(g => {
    const code = (db.findById('groups', Number(g.entityId)) || {}).code || g.ownerCode;
    if (!GROUP_COL[code] || !g.date || !starts.length) return;
    const k = `${weekOf(String(g.date).slice(0, 10)).r}:${code}`;
    (met[k] = met[k] || []).push([n0(g.membersMale ?? g.members) + n0(g.membersFemale), n0(g.onlineMale ?? g.online) + n0(g.onlineFemale)]);
  });
  Object.entries(met).forEach(([k, list]) => {
    const [r, code] = k.split(':'), row = ws.getRow(Number(r)), c = GROUP_COL[code];
    if (blankOnly && !(empty(row.getCell(c)) && empty(row.getCell(c + 4)))) return;
    [0, 1].forEach(j => { row.getCell(c + j * 4).value = Math.round(list.reduce((s, x) => s + x[j], 0) / list.length); });
  });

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

  }

  fillActivities();

  // One cell of the District's file points at another workbook, left over from a
  // copy. exceljs drops that link and Excel then offers to repair the file, so
  // the cell is pointed at the same sheet in this one.
  wb.worksheets.forEach(s => s.eachRow(row => row.eachCell(c => {
    if (c.formula && /\[\d+\]/.test(c.formula)) c.value = { formula: c.formula.replace(/\[\d+\]/g, ''), result: c.result };
  })));

  // ---- AQT and QAR sheets, one pair for each committee: its planned activities
  // with their targets and cost, and what was done in each quarter so far. The
  // QAR sheets take the activity and target from the AQT sheet by formula, so
  // only the performance and the remark are written there. An activity already
  // on the District's sheet keeps its row; the others go in the free rows.
  function fillActivities() {
    const same = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const put = (cell, v, onlyBlank) => {
      if (v === null || v === undefined || String(v).trim() === '' || (onlyBlank && !empty(cell))) return;
      const t = String(v).trim(), num = /^-?[\d,]+(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : NaN;
      cell.value = isNaN(num) ? t : num;
    };
    const updates = db.findAll('activity_updates', u => Number(u.year) === year);
    wb.worksheets.filter(s => /^AQT-/.test(s.name)).forEach(aqt => {
      const code = aqt.name.slice(4), qar = wb.getWorksheet(`QAR-${code}`);
      let head = 0;
      aqt.eachRow((row, r) => { if (!head && textOf(row.getCell(1)) === 'No' && /^strateg/i.test(textOf(row.getCell(2)))) head = r; });
      if (!head || !qar) return;
      const rows = Array.from({ length: ACTIVITY_ROWS }, (_, i) => ({ i, plan: aqt.getRow(head + 2 + i), done: qar.getRow(15 + i) }));
      const mine = db.findAll('activities', a => Number(a.year) === year && String(a.ownerCode || '').toLowerCase() === code.toLowerCase());
      const used = new Set(), place = new Map();
      mine.forEach(a => { const at = rows.find(x => !used.has(x.i) && same(textOf(x.plan.getCell(2))) && same(textOf(x.plan.getCell(2))) === same(a.description)); if (at) { used.add(at.i); place.set(a, at); } });
      mine.filter(a => !place.has(a)).forEach(a => { const at = rows.find(x => !used.has(x.i) && !textOf(x.plan.getCell(2))); if (at) { used.add(at.i); place.set(a, at); } });
      place.forEach((at, a) => {
        put(at.plan.getCell(2), a.description, true);
        [1, 2, 3, 4].forEach(q => put(at.plan.getCell(2 + q), (a.targets || {})[`q${q}`], true));
        put(at.plan.getCell(7), a.annualCost, true);
        for (let q = 1; q <= quarter; q++) {
          const u = updates.find(x => x.activityId === a.id && Number(x.quarter) === q);
          if (!u) continue;
          put(at.done.getCell((q - 1) * 6 + 4), u.actual, q < quarter);
          put(at.done.getCell((q - 1) * 6 + 5), u.remarks, q < quarter);
        }
      });
    });
  }

  // The report sheets are formulas: have them worked out afresh on opening,
  // not shown as they stood when the District made the file.
  wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
  return wb.xlsx.writeBuffer();
}

module.exports = { fillDistrictExcel, parseDay, TEMPLATE_YEAR, ACTIVITY_ROWS };
