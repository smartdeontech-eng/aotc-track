// Rules about reported figures that the server and the pages must share.
//
// One file, loaded by BOTH (like marriage-rules.js): how a percentage is
// printed, what a KPI's figure for the year is, and which quarter a report is
// due for today. When the report, the entry page and Home each had their own
// copy, 1% printed as 100% in one place and 80 as 8000% in another.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReportFigures = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  const isPercent = unit => /^(%|per ?cent(age)?)$/i.test(String(unit || '').trim());
  const isDate = unit => /^date$/i.test(String(unit || '').trim());
  const isAverage = k => /\baverage\b/i.test((k && k.description) || '');
  const blank = v => v === null || v === undefined || v === '';
  const num = v => {
    if (blank(v)) return null;
    const n = Number(String(v).replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const isFraction = t => { const n = num(t); return n !== null && n > 0 && n <= 1; };

  // Percentages are stored both ways: 0.8 (the District's workbook) and 80
  // (typed here). Below 1 is a fraction, above 1 a percentage. Exactly 1 could
  // be either: it is 100% only where the KPI's own target is a fraction.
  function percentOf(v, target) {
    const n = num(v);
    if (n === null) return null;
    const a = Math.abs(n);
    return a < 1 || (a === 1 && isFraction(target)) ? n * 100 : n;
  }
  // "80" or "12.5" - no % sign. Text that is not a number is given back as it is.
  function percentText(v, target) {
    const p = percentOf(v, target);
    return p === null ? (blank(v) ? '' : String(v)) : p.toFixed(1).replace(/\.0$/, '');
  }
  // How a figure is printed in the reports (the unit has its own column).
  function valueText(v, unit, target) {
    if (blank(v)) return '';
    if (typeof v !== 'number') return String(v);
    return isPercent(unit) ? percentText(v, target) : v.toLocaleString();
  }

  // One figure for several quarters. Counts and amounts add up; an average or
  // a percentage never does (four quarters at 50 are not 200), so those are the
  // average of the quarters reported; a date is the last one given.
  function yearFigure(k, values) {
    const given = (values || []).filter(v => !blank(v));
    if (!given.length) return null;
    if (isDate(k.unit)) return given[given.length - 1];
    const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
    if (isPercent(k.unit)) {
      const p = given.map(v => percentOf(v, k.target)).filter(v => v !== null);
      if (!p.length) return given[given.length - 1];
      const m = Math.round(mean(p) * 10) / 10;
      return isFraction(k.target) || m <= 1 ? Math.round(m * 10) / 1000 : m;
    }
    const n = given.map(num).filter(v => v !== null);
    if (!n.length) return null;
    return isAverage(k) ? Math.round(mean(n) * 10) / 10 : Math.round(n.reduce((a, b) => a + b, 0) * 100) / 100;
  }

  // The 5th of the month after the quarter, end of day (as utils/dates.js).
  const dueDate = (year, quarter) => new Date(Number(year), Number(quarter) * 3, 5, 23, 59, 59, 999);

  // The quarter people are reporting on today: the last one until its deadline
  // has passed, then the current one. `years` are the years on record and
  // `active` the active one: a year nobody has opened yet is never the answer.
  function reportPeriod(now, years, active) {
    const list = (years || []).map(Number);
    let year = now.getFullYear(), quarter = Math.floor(now.getMonth() / 3) + 1;
    const prev = quarter === 1 ? { year: year - 1, quarter: 4 } : { year, quarter: quarter - 1 };
    if (now <= dueDate(prev.year, prev.quarter) && (!list.length || list.includes(prev.year))) ({ year, quarter } = prev);
    const act = Number(active) || 0;
    if (act && year > act) return { year: act, quarter: 4 };
    if (act && list.length && !list.includes(year)) return { year: act, quarter: 1 };
    return { year, quarter };
  }

  return { isPercent, isDate, isAverage, isFraction, percentOf, percentText, valueText, yearFigure, dueDate, reportPeriod };
}));
