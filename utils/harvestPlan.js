// The Harvest Committee's year: each harvest (a fundraising event) with its
// date, target and what it realised, placed in its quarter — and a short
// analysis of the results, worked out here from the recorded figures.
//
// ONE place works this out. The Fundraising page, Quarterly Entry, the
// quarterly and annual reports and the year statement all read planFor(), so
// the same harvest cannot show two different figures.
//
// The rules:
//  - A harvest belongs to the quarter of its SCHEDULED date; with no date, to
//    the quarter of its first recorded day.
//  - Money belongs to the quarter of the DAY it was recorded for. Money that
//    came in outside the harvest's own quarter is listed in the quarter it came
//    in, without a second target — so the four quarters always add up to the
//    year, and a later gift never changes an earlier quarter's report.
//  - A date changed once its quarter had begun leaves "moved to …" behind in
//    that quarter, not counted.
//  - A harvest marked "not held" stays on the list; its target is not counted.
//  - Money that comes in before a harvest's day is "received early": it is counted,
//    but the harvest is not yet held, so it is not measured against its target.
//  - Percentages compare only harvests that have a target; a quarter's total shows
//    none when some of its money came from a harvest without one.
// The analysis is arithmetic and fixed sentences: no outside service is used.
const db = require('./db');
const { toLocalDate, toDayKey, isDateOnly } = require('./dates');

// A day whose total was typed without its baskets is stored under this special
// line (see routes/fundraising.js); basket figures entered later replace it.
const TOTAL_ONLY = 'Total (not broken down)';
const ORD = ['1st', '2nd', '3rd', '4th'];
const DAYBORN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const num = v => Number(v) || 0;
const r2 = v => Math.round(num(v) * 100) / 100;
const sum = (list, f) => r2(list.reduce((s, x) => s + num(f(x)), 0));
const ghs = v => 'GHS ' + num(v).toLocaleString('en-GB', Number.isInteger(r2(v)) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dayText = d => toLocalDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const plural = (k, one, many) => `${k} ${k === 1 ? one : many || one + 's'}`;
const listText = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

// Never "100%" for a target that was missed, however narrowly.
function pct(part, whole) {
  if (!(whole > 0)) return null;
  const p = part / whole * 100;
  return p >= 100 ? Math.floor(p) : Math.min(99, Math.round(p));
}
// The quarter a day counts in, for a given fundraising year. Money for a 2026
// harvest that comes in January 2027 still belongs to 2026: its last quarter.
function quarterIn(year, day) {
  const d = toLocalDate(day);
  if (isNaN(d)) return null;
  if (d.getFullYear() > year) return 4;
  if (d.getFullYear() < year) return 1;
  return Math.floor(d.getMonth() / 3) + 1;
}
const quarterStart = (year, q) => toDayKey(new Date(year, (q - 1) * 3, 1));
const quarterEnd = (year, q) => toDayKey(new Date(year, q * 3, 0));

// The Harvest Committee, however it is named: it carries special: 'fundraising'.
function isHarvestCommittee(entityType, entity) {
  return entityType === 'committee' && !!entity && (entity.special === 'fundraising' || entity.code === 'HRV');
}
// Has the committee submitted (and so locked) this quarter's report? Same test as routes/entry.js.
function quarterLocked(year, quarter) {
  const c = db.findOne('committees', x => isHarvestCommittee('committee', x));
  if (!c) return false;
  const s = db.findOne('submissions', x => x.year === Number(year) && x.quarter === Number(quarter)
    && x.entityType === 'committee' && Number(x.entityId) === Number(c.id) && x.status === 'submitted');
  return !!s && !(s.reopenedUntil && new Date(s.reopenedUntil) > new Date());
}

// The date that places a harvest: its scheduled one, else its first recorded day.
const ownDate = (ev, days) => (isDateOnly(ev.plannedDate) ? ev.plannedDate : days.slice().sort()[0] || null);
// The quarter a harvest is in now, exactly as planFor places it. What a
// submitted quarter locks is decided on this (routes/fundraising.js).
function eventQuarter(ev) {
  const days = ev.id ? db.findAll('fundraising_entries', e => e.eventId === ev.id && e.year === Number(ev.year) && num(e.total) > 0).map(e => e.date) : [];
  const date = ownDate(ev, days);
  return date ? quarterIn(Number(ev.year), date) : null;
}

const STATUS_TEXT = {
  held: 'Held', early: 'Money received early', today: 'Today', upcoming: 'Upcoming', awaiting: 'Amount not entered',
  cancelled: 'Not held', undated: 'No date yet', moved: 'Moved', other: 'Received outside its quarter',
};

function planFor(year, opts = {}) {
  year = Number(year);
  const today = opts.today || toDayKey(new Date());
  const meta = db.findOne('fundraising_meta', m => m.year === year) || {};
  const entries = db.findAll('fundraising_entries', e => e.year === year && num(e.total) > 0);
  const expenses = db.findAll('fundraising_expenses', e => e.year === year);
  const ious = db.findAll('fundraising_ious', i => i.year === year && i.status !== 'cancelled');
  const lastYear = db.findAll('fundraising_entries', e => e.year === year - 1);
  const key = s => String(s || '').trim().toLowerCase();

  const events = db.findAll('fundraising_events', e => e.year === year).map(ev => {
    const mine = entries.filter(e => e.eventId === ev.id).sort((a, b) => a.date.localeCompare(b.date));
    const date = ownDate(ev, mine.map(e => e.date));
    const quarter = date ? quarterIn(year, date) : null;
    const realised = sum(mine, e => e.total);
    const spent = sum(expenses.filter(x => x.eventId === ev.id), x => x.amount);
    const target = num(ev.target) || null;
    const status = realised > 0 ? (date > today ? 'early' : 'held') : ev.cancelled ? 'cancelled' : !date ? 'undated'
      : date > today ? 'upcoming' : date === today ? 'today' : 'awaiting';
    const days = [...new Set(mine.map(e => e.date))].map(d => {
      const l = mine.filter(e => e.date === d);
      return { date: d, quarter: quarterIn(year, d), total: sum(l, e => e.total),
        approved: l.every(e => e.status === 'confirmed'),
        totalOnly: l.length === 1 && num(((l[0].categories || {}).special || {})[TOTAL_ONLY]) > 0,
        open: l.every(e => !e.status || e.status === 'pending') };
    });
    return {
      id: ev.id, name: ev.name, order: ev.order || 0, target, date, dateFrom: isDateOnly(ev.plannedDate) ? 'schedule' : date ? 'recorded' : null,
      quarter, remarks: ev.remarks || '', cancelled: !!ev.cancelled, status, statusText: STATUS_TEXT[status],
      realised, spent, net: r2(realised - spent), pct: status === 'early' ? null : pct(realised, target), days, updatedAt: ev.updatedAt || ev.createdAt || null,
      pledged: sum(ious.filter(i => i.eventId === ev.id && i.status !== 'paid'), i => i.amount),
      lastYear: sum(lastYear.filter(e => key(e.eventName) === key(ev.name)), e => e.total),
      moves: (ev.dateChanges || []).filter(m => m && isDateOnly(m.from)),
    };
  }).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.order - b.order);

  const quarters = [1, 2, 3, 4].map(q => {
    const rows = [];
    events.forEach(ev => {
      const here = ev.days.filter(d => d.quarter === q);
      const got = sum(here, d => d.total);
      if (ev.quarter === q) {
        const later = r2(ev.realised - got);
        rows.push({ kind: 'goal', eventId: ev.id, name: ev.name, date: ev.date, target: ev.target, realised: got, pct: ev.status === 'early' ? null : pct(got, ev.target),
          diff: ev.target && !ev.cancelled && ev.status !== 'early' ? r2(got - ev.target) : null, status: ev.status, statusText: ev.statusText,
          approved: here.length > 0 && here.every(d => d.approved), days: here,
          remarks: [ev.remarks, later > 0 ? `${ghs(later)} more came in outside this quarter.` : ''].filter(Boolean).join(' ') });
      } else {
        if (got > 0) {
          rows.push({ kind: 'other', eventId: ev.id, name: ev.name, date: here[0].date, target: null, realised: got, pct: null, diff: null,
            status: 'other', statusText: STATUS_TEXT.other, approved: here.every(d => d.approved), days: here,
            remarks: `Counted here because it came in this quarter; the harvest itself is under the ${ORD[ev.quarter - 1]} quarter.` });
        }
        const mv = ev.moves.filter(m => quarterIn(year, m.from) === q && String(m.at || '').slice(0, 10) >= quarterStart(year, q)).pop();
        if (mv) {
          rows.push({ kind: 'moved', eventId: ev.id, name: ev.name, date: mv.from, target: null, realised: 0, pct: null, diff: null, status: 'moved',
            statusText: 'Moved', approved: true, days: [],
            remarks: ev.date ? `Moved to ${dayText(ev.date)} (${ORD[ev.quarter - 1]} quarter).` : 'Date taken off the schedule.' });
        }
      }
    });
    const goals = rows.filter(r => r.kind === 'goal' && r.status !== 'cancelled');
    const from = quarterStart(year, q), to = quarterEnd(year, q);
    return {
      quarter: q, ordinal: ORD[q - 1], rows, locked: quarterLocked(year, q),
      state: today < from ? 'ahead' : today > to ? 'ended' : 'running',
      target: sum(goals, r => r.target) || null, realised: sum(rows, r => r.realised),
      // Expenses follow the date they were paid, as money in follows its day.
      spent: sum(expenses.filter(x => quarterIn(year, x.date) === q), x => x.amount),
    };
  });
  // A total is set against a target only when every cedi in it had one: money from
  // a harvest without a target would make a missed target look met.
  const hadTarget = q => r2(q.realised - sum(q.rows.filter(r => r.kind === 'goal' && r.target), r => r.realised)) === 0;
  quarters.forEach(q => { q.pct = hadTarget(q) ? pct(q.realised, q.target) : null; q.net = r2(q.realised - q.spent); });

  const counted = events.filter(e => e.status !== 'cancelled');
  const plan = {
    year, today, events, quarters,
    annualTarget: num(meta.annualTarget) || null,
    targetSum: sum(counted, e => e.target) || null,
    realised: sum(events, e => e.realised), spent: sum(expenses, x => x.amount),
    inUse: events.some(e => e.dateFrom || e.realised > 0),
  };
  plan.target = plan.annualTarget || plan.targetSum;
  plan.pct = plan.annualTarget || !events.some(e => e.realised > 0 && !e.target) ? pct(plan.realised, plan.target) : null;
  plan.net = r2(plan.realised - plan.spent);
  const hidden = meta.analysisHidden || {};
  quarters.forEach(q => { q.analysis = analyseQuarter(plan, q, entries, ious); q.printAnalysis = !hidden[q.quarter]; });
  plan.analysis = analyseYear(plan, entries, ious);
  plan.printAnalysis = !hidden.year;
  plan.toDo = toDo(plan, ious);
  return plan;
}

// ---- The analysis -----------------------------------------------------------
// Where the money came from, among days entered by basket.
function sourcesText(entries) {
  const s = {}; const add = (k, v) => { if (num(v) > 0) s[k] = r2((s[k] || 0) + num(v)); };
  let whole = 0; const born = {};
  entries.forEach(e => {
    const c = e.categories || {};
    add('the Gratitude & Thanksgiving offering', c.gratitude);
    add('Chairpersons and Co-chairpersons', c.chairpersons);
    Object.values(c.seed || {}).forEach(v => add('seed contributions', v));
    Object.values(c.activities || {}).forEach(v => add('harvest week activities', v));
    DAYBORN.forEach(d => { const v = num((c.dayborn || {})[d]); add('the day-born offertory', v); if (v > 0) born[d] = r2((born[d] || 0) + v); });
    Object.entries(c.special || {}).forEach(([k, v]) => { if (k === TOTAL_ONLY) whole = r2(whole + num(v)); else add('special sheets', v); });
  });
  const top = Object.entries(s).sort((a, b) => b[1] - a[1]);
  const all = sum(top, x => x[1]);
  const out = [];
  if (top.length) {
    const share = v => `${ghs(v)}, ${Math.round(v / all * 100)}%`;
    const base = whole > 0 ? `Of the ${ghs(all)} entered basket by basket, the largest part` : 'The largest part';
    out.push(top.length === 1 ? `${whole > 0 ? `The ${ghs(all)} entered basket by basket` : 'All of it'} came from ${top[0][0]}.`
      : `${base} came from ${top[0][0]} (${share(top[0][1])}), then ${top[1][0]} (${share(top[1][1])}).`);
    const b = Object.entries(born).sort((x, y) => y[1] - x[1]);
    if (b.length > 1 && b[0][1] > b[1][1]) out.push(`Among the day-borns, ${b[0][0]}-borns gave the most (${ghs(b[0][1])}).`);
  }
  if (whole > 0 && top.length) out.push(`${ghs(whole)} was entered as a total only, so where it came from is not shown.`);
  return out;
}
function againstTarget(realised, target) {
  const d = r2(realised - target);
  return d >= 0 ? `${pct(realised, target)}% of the target of ${ghs(target)}${d > 0 ? `, ${ghs(d)} above it` : ''}`
    : `${pct(realised, target)}% of the target of ${ghs(target)}, ${ghs(-d)} short`;
}
// Harvest by harvest, against the same one last year.
function lastYearText(evs, year) {
  const both = evs.filter(e => e.realised > 0 && e.lastYear > 0);
  if (!both.length) return [];
  const now = sum(both, e => e.realised), then = sum(both, e => e.lastYear);
  const p = Math.round(Math.abs(now - then) / then * 100);
  const who = both.length === 1 ? both[0].name : 'The same harvests';
  const change = p === 0 ? `about the same as ${year - 1}'s ${ghs(then)}` : `${p}% ${now > then ? 'more' : 'less'} than ${year - 1}'s ${ghs(then)}`;
  return [`${who} realised ${ghs(now)}, ${change}.`];
}
function pledgesText(ious, realised) {
  const due = sum(ious.filter(i => i.status !== 'paid'), i => i.amount);
  const paid = sum(ious.filter(i => i.status === 'paid'), i => i.amount);
  if (!due) return paid ? [`All pledges, ${ghs(paid)}, have been redeemed.`] : [];
  return [`${ghs(due)} of the amount realised (${Math.max(1, Math.round(due / realised * 100))}%) is still in pledges, not yet in hand${paid ? `; ${ghs(paid)} of pledges has been redeemed` : ''}.`];
}
function costText(realised, spent) {
  if (!spent) return [];
  return [`Expenses were ${ghs(spent)}, leaving ${ghs(r2(realised - spent))} net${realised > 0 ? ` (${Math.round(spent / realised * 100)}% of the amount realised went on expenses)` : ''}.`];
}
function awaitingText(days) {
  const v = sum(days.filter(d => !d.approved), d => d.total);
  return v ? [`${ghs(v)} of these figures has not yet been approved by the Treasurer and may change.`] : [];
}

const earlyText = early => early.map(r => `${ghs(r.realised)} has already come in for ${r.name}, before its day (${dayText(r.date)}).`);

function analyseQuarter(plan, q, entries, ious) {
  const goals = q.rows.filter(r => r.kind === 'goal');
  const on = goals.filter(r => r.status !== 'cancelled'), off = goals.filter(r => r.status === 'cancelled');
  const held = on.filter(r => r.realised > 0 && r.status !== 'early');
  const early = on.filter(r => r.realised > 0 && r.status === 'early');
  const out = [];
  if (!q.rows.length) return [];
  if (on.length) {
    if (on.every(r => ['upcoming', 'today', 'early'].includes(r.status))) {
      out.push(`${plural(on.length, 'harvest')} ${on.length === 1 ? 'is' : 'are'} scheduled: ${listText(on.map(r => `${r.name} (${dayText(r.date)})`))}${q.target ? `, with a target of ${ghs(q.target)}` : ''}.`);
      if (!q.realised) return out;
    } else out.push(`${plural(on.length, 'harvest was', 'harvests were')} scheduled for the quarter and ${held.length === 0 ? 'no amount has been entered yet'
      : held.length === on.length ? (on.length === 1 ? 'it was held' : `${on.length === 2 ? 'both' : 'all ' + on.length} were held`) : `${held.length} ${held.length === 1 ? 'has its' : 'have their'} amount entered`}.`);
  }
  if (off.length) out.push(`${listText(off.map(r => r.name))} ${off.length === 1 ? 'was' : 'were'} not held${off.length === 1 && off[0].remarks ? ` (${off[0].remarks.replace(/\.$/, '')})` : ''}.`);
  out.push(...earlyText(early));
  if (q.realised > 0) {
    const all = on.every(r => r.target) && !q.rows.some(r => r.kind === 'other');
    const withT = on.filter(r => r.target);
    const tT = sum(withT, r => r.target), tR = sum(withT, r => r.realised);
    const got = q.state !== 'ended' ? `The quarter has realised ${ghs(q.realised)} so far` : `The quarter realised ${ghs(q.realised)}`;
    if (withT.length && all) out.push(`${got}: ${againstTarget(tR, tT)}.`);
    else {
      out.push(`${got}.`);
      if (withT.length) out.push(`${on.length === withT.length ? 'The harvests scheduled for it' : `${listText(withT.map(r => r.name))}, which had a target,`} realised ${ghs(tR)}: ${againstTarget(tR, tT)}.`);
    }
    const scored = held.filter(r => r.target).sort((a, b) => b.realised / b.target - a.realised / a.target);
    if (scored.length > 1 && scored[0].pct !== scored[scored.length - 1].pct) {
      const a = scored[0], z = scored[scored.length - 1];
      out.push(`${a.name} did best against its target (${a.pct}%); ${z.name} reached ${z.pct}%.`);
    }
    const mine = entries.filter(e => quarterIn(plan.year, e.date) === q.quarter);
    out.push(...sourcesText(mine));
    out.push(...lastYearText(plan.events.filter(e => e.quarter === q.quarter), plan.year));
    out.push(...pledgesText(ious.filter(i => quarterIn(plan.year, i.date) === q.quarter), q.realised));
    out.push(...costText(q.realised, q.spent));
    out.push(...awaitingText(q.rows.flatMap(r => r.days)));
  } else out.push(...costText(0, q.spent));
  return out;
}

function analyseYear(plan, entries, ious) {
  const on = plan.events.filter(e => e.status !== 'cancelled');
  const held = on.filter(e => e.realised > 0 && e.status !== 'early');
  const early = on.filter(e => e.status === 'early');
  if (!held.length) {
    const dated = on.filter(e => e.date);
    return dated.length ? [`${plural(dated.length, 'harvest is', 'harvests are')} scheduled for ${plan.year}${plan.target ? `, with a target of ${ghs(plan.target)} for the year` : ''}.${early.length ? '' : ' No amount has been entered yet.'}`, ...earlyText(early)] : [];
  }
  const out = [];
  out.push(`${held.length} of ${plural(on.length, 'harvest')} ${held.length === 1 ? 'has' : 'have'} been recorded, realising ${ghs(plan.realised)}${plan.pct !== null ? `: ${againstTarget(plan.realised, plan.target)}` : ''}.`);
  out.push(...earlyText(early));
  const scored = held.filter(e => e.target);
  if (scored.length) {
    const met = scored.filter(e => e.realised >= e.target), miss = scored.filter(e => e.realised < e.target);
    if (!miss.length) out.push(scored.length === 1 ? `${met[0].name} met its target.` : 'Every one of them that had a target met it.');
    else out.push(`${met.length ? `${listText(met.map(e => `${e.name} (${e.pct}%)`))} met ${met.length === 1 ? 'its target' : 'their targets'}; ` : ''}${listText(miss.map(e => `${e.name} (${e.pct}%)`))} did not${met.length ? '' : ' reach the target set'}.`);
  }
  const best = plan.quarters.slice().sort((a, b) => b.realised - a.realised)[0];
  if (plan.quarters.filter(q => q.realised > 0).length > 1) out.push(`The ${best.ordinal} quarter brought in the most: ${ghs(best.realised)}, ${Math.round(best.realised / plan.realised * 100)}% of the year.`);
  out.push(...sourcesText(entries));
  out.push(...lastYearText(plan.events, plan.year));
  out.push(...pledgesText(ious, plan.realised));
  out.push(...costText(plan.realised, plan.spent));
  // What is still to come, and whether it is enough.
  const ahead = on.filter(e => e.status === 'early' || (!e.realised && (e.status === 'upcoming' || e.status === 'today' || e.status === 'undated')));
  if (ahead.length && plan.pct !== null && plan.realised < plan.target) {
    const need = r2(plan.target - plan.realised), aim = sum(ahead, e => Math.max(0, num(e.target) - e.realised));
    out.push(`${ghs(need)} is still needed to reach the year's target, with ${listText(ahead.map(e => e.name))} to come.${aim && ahead.every(e => e.target)
      ? (aim >= need ? ` ${ahead.length === 1 ? 'Its target covers' : 'Their targets cover'} that.` : ` Even if ${ahead.length === 1 ? 'it meets its target' : 'they meet their targets'} (${ghs(aim)}), the year would end ${ghs(r2(need - aim))} short.`) : ''}`);
  }
  out.push(...awaitingText(plan.events.flatMap(e => e.days)));
  return out;
}

// What someone still has to do. Shown on screen only, never printed.
function toDo(plan, ious) {
  const out = [];
  const names = l => listText(l.map(e => e.name));
  const by = s => plan.events.filter(e => e.status === s);
  if (by('awaiting').length) out.push(`Enter the amount realised for ${names(by('awaiting'))}, or mark it as not held.`);
  if (by('undated').length) out.push(`Give a date to ${names(by('undated'))}, so ${by('undated').length === 1 ? 'it falls' : 'they fall'} in the right quarter.`);
  const noT = plan.events.filter(e => !e.target && !e.cancelled);
  if (noT.length) out.push(`Set a target for ${names(noT)}.`);
  plan.events.filter(e => e.dateFrom === 'schedule' && e.status !== 'early' && e.days.length && !e.days.some(d => d.quarter === e.quarter))
    .forEach(e => out.push(`${e.name} is scheduled for ${dayText(e.date)}, but its money is recorded for ${dayText(e.days[0].date)}, in another quarter. Change the date of the recorded day, or the harvest's date in the schedule, so that they agree.`));
  const over = ious.filter(i => i.status !== 'paid' && i.dueDate && i.dueDate < plan.today);
  if (over.length) out.push(`Follow up ${plural(over.length, 'pledge')} past the promised date (${ghs(sum(over, i => i.amount))}).`);
  const open = plan.events.filter(e => e.days.some(d => !d.approved));
  if (open.length) out.push(`Get the figures for ${names(open)} approved by the Treasurer.`);
  if (plan.annualTarget && plan.targetSum && r2(plan.annualTarget - plan.targetSum) > 0 && !noT.length) {
    out.push(`The harvest targets add up to ${ghs(plan.targetSum)}, ${ghs(r2(plan.annualTarget - plan.targetSum))} less than the year's target.`);
  }
  return out;
}

// ---- For the reports ----------------------------------------------------------
const reportRow = r => {
  const no = r.kind === 'other' || r.kind === 'moved' || r.status === 'cancelled';
  return {
    name: r.name, date: r.date, target: r.target, realised: r.status === 'held' || r.status === 'early' || r.kind === 'other' ? r.realised : null,
    pct: no || !r.realised ? null : r.pct, diff: no || !r.realised ? null : r.diff,
    remarks: [r.status === 'held' ? '' : r.kind === 'moved' || r.kind === 'other' ? '' : r.statusText + '.', r.remarks].filter(Boolean).join(' '),
  };
};
function quarterForReport(year, quarter) {
  const plan = planFor(year);
  if (!plan.inUse) return null;
  const q = plan.quarters[Number(quarter) - 1];
  return { rows: q.rows.map(reportRow), target: q.target, realised: q.realised, pct: q.pct,
    analysis: q.printAnalysis ? q.analysis : [], kpi: kpiRow(plan, quarter),
    yearToDate: sum(plan.quarters.slice(0, Number(quarter)), x => x.realised), yearTarget: plan.target };
}
function yearForReport(year) {
  const plan = planFor(year);
  if (!plan.inUse) return null;
  return { quarters: plan.quarters.map(q => ({ ordinal: q.ordinal, rows: q.rows.map(reportRow), target: q.target, realised: q.realised, pct: q.pct })),
    undated: plan.events.filter(e => !e.date).map(e => e.name),
    target: plan.target, realised: plan.realised, pct: plan.pct, analysis: plan.printAnalysis ? plan.analysis : [], kpi: kpiRow(plan, 4) };
}
// One line for Table 1.0, under the committee's own harvest goal.
function kpiRow(plan, quarter) {
  return { kpi: 'Amount realised from harvests and fundraising', unit: 'GHS', prevActual: null, target: short(plan.target),
    quarters: [1, 2, 3, 4].map(q => (q > quarter ? null : short(plan.quarters[q - 1].realised))) };
}
// The quarter columns are narrow: whole cedis, and millions as "1.25m".
const short = v => (v == null ? null : v >= 1e6 ? (Math.floor(v / 1e4) / 100).toFixed(2) + 'm' : Math.round(v));
const HARVEST_GOAL = 'T-HRV-01';
// Puts that line into a kpiTable, straight after the goal's own KPIs.
function addKpiRow(kpiTable, goals, kpi) {
  const at = goals.findIndex(g => g.code === HARVEST_GOAL);
  const g = goals[at];
  const own = g ? (g.kpis || []).length : 0;
  const pos = g ? goals.slice(0, at + 1).reduce((s, x) => s + (x.kpis || []).length, 0) : kpiTable.length;
  kpiTable.splice(pos, 0, { code: g && !own ? g.code : '', goal: g && !own ? g.description : g ? '' : 'Harvest and fundraising', span: 1, shared: null, ...kpi });
}

module.exports = { TOTAL_ONLY, planFor, quarterForReport, yearForReport, addKpiRow, quarterIn, eventQuarter, quarterLocked, isHarvestCommittee, ghs, dayText };
