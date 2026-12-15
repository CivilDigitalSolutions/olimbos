// Skills allowance engine (TRN-01, 02, 28-32).
//
// Works day by day, so every rule (pro-rata, sickness, removal, cap) composes cleanly:
//   day pay = annual rate / 12 / days in that month, so a whole month is exactly 1/12.
// Every rule value comes from settings, and they are placeholders until confirmed.
import { addDays, daysInMonth, diffDays, eachDay, fyStart, monthKey, monthStart, nextMonthStart, maxDate } from './dates.js';
import { heldSet, isValid } from './quals.js';
import { eligibleLevel } from './skills.js';

export function effectiveDate(date, method) {
  if (!date) return null;
  if (method === 'daily') return date;
  if (method === 'monthStart') return monthStart(date);
  return date.endsWith('-01') ? date : nextMonthStart(date);
}

/** Merge sickness dates into continuous periods. */
export function sicknessPeriods(dates) {
  const sorted = [...new Set(dates)].sort();
  const out = [];
  for (const d of sorted) {
    const last = out.at(-1);
    if (last && addDays(last.end, 1) === d) last.end = d;
    else out.push({ start: d, end: d });
  }
  return out;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * ctx: { officer, awards, decisions, framework, quals, sickness: [{start,end}], restorations: [dates], acting: [{from,to}], settings }
 * from/to: ISO dates; months covering them are returned.
 */
export function calculateAllowance(ctx, from, to) {
  const { officer, awards = [], decisions = [], framework, quals = [], sickness = [], restorations = [], acting = [], settings } = ctx;
  // Acting up into a higher rank can pause the skills allowance (a setting); paused days are neither paid nor count towards removal
  const pauseWhenActing = settings.actingUp?.allowanceDuringActing === 'suspend';
  const actingOnDay = (d) => pauseWhenActing && acting.some((p) => p.from <= d && (!p.to || d <= p.to));
  const asOf = ctx.asOf && ctx.asOf >= from && ctx.asOf <= to ? ctx.asOf : to;
  const a = settings.allowance;
  const tacosOk = settings.eligibility.eligibleTacos === 'Both' || officer.tacos === 'New';
  const probationFrom = effectiveDate(officer.probationCompleted, a.proRata);
  const qualValue = new Map(quals.map((q) => [q.id, Number(q.annualValue) || 0]));
  const levelRate = new Map((framework?.levels || []).map((l) => [l.n, Number(l.annualRate) || 0]));
  const myDecisions = decisions
    .filter((d) => d.officerId === officer.id)
    .map((d) => ({ ...d, eff: effectiveDate(d.effectiveDate, a.proRata) }))
    .sort((x, y) => (x.eff < y.eff ? -1 : x.eff > y.eff ? 1 : (x.seq || 0) - (y.seq || 0)));
  const restoreDates = [...restorations].sort();

  const months = new Map();
  const result = {
    months: [],
    status: { state: 'none', reason: '' },
    removedFrom: null,
    periodTotal: 0,
    capAmount: Number(a.capAmount) || 0,
    gate: { tacosOk, probationFrom },
  };
  if (officer.civilian || (!framework && a.basis === 'level')) {
    result.status = { state: 'na', reason: officer.civilian ? 'Police staff: the skills allowance does not apply.' : `No skills framework is set up for the rank ${officer.rank}.` };
    result.months = monthsOnly(from, to);
    return result;
  }
  if (!tacosOk) {
    result.status = { state: 'ineligible', reason: `On ${officer.tacos} TACOS: only ${settings.eligibility.eligibleTacos === 'New' ? 'New TACOS' : 'eligible'} officers receive the skills allowance.` };
  }

  const start = maxDate(officer.startDate, probationFrom) || from;
  const firstDay = start < from ? start : from;
  let streak = 0;
  let removed = false;
  let removedFrom = null;
  let cumulative = 0;
  let periodKey = null;
  let lastDayInfo = null;
  let statusStreak = 0;
  let statusRemovedFrom = null;

  for (const d of eachDay(firstDay, to)) {
    // cap period reset
    const pk = a.capPeriod === 'lifetime' ? 'all' : fyStart(d, Number(a.fyStartMonth) || 4);
    if (pk !== periodKey) {
      periodKey = pk;
      cumulative = 0;
    }
    const info = { date: d, annual: 0, pay: 0, suspended: false, removed: false, lapsed: false, eligible: false, capped: false, acting: false, level: 0 };
    const inProbation = !probationFrom || d < probationFrom;
    if (tacosOk && !inProbation) {
      info.eligible = true;
      if (a.basis === 'qualification') {
        for (const aw of awards) if (isValid(aw, effectiveAwardCheck(aw, d, a.proRata))) info.annual += qualValue.get(aw.qualId) || 0;
      } else {
        let lvl = 0;
        for (const dec of myDecisions) if (dec.eff <= d) lvl = dec.toLevel;
        info.level = lvl;
        info.annual = levelRate.get(lvl) || 0;
        if (lvl > 0 && framework && eligibleLevel(framework, heldSet(awards, d)) < lvl) info.lapsed = true;
      }
      const sick = sickness.find((p) => p.start <= d && d <= p.end);
      if (sick && diffDays(sick.start, d) + 1 > Number(a.sicknessGraceDays)) info.suspended = true;

      info.acting = actingOnDay(d);
      const ineligible = info.annual > 0 && (info.suspended || info.lapsed);
      // removal and restoration
      if (info.acting) {
        // paused: nothing paid, and the removal count stands still
      } else if (removed) {
        const restored = a.restoreNeedsApproval ? restoreDates.some((r) => r >= removedFrom && r <= d) : !ineligible;
        if (restored) {
          removed = false;
          removedFrom = null;
          streak = 0;
        }
      }
      if (!removed && !info.acting) {
        streak = ineligible ? streak + 1 : 0;
        if (streak > Number(a.removalAfterDays)) {
          removed = true;
          removedFrom = d;
        }
      }
      info.removed = removed;
      if (!removed && !info.suspended && !info.acting && info.annual > 0) {
        const [y, m] = d.split('-').map(Number);
        let pay = info.annual / 12 / daysInMonth(y, m);
        if (result.capAmount > 0 && cumulative + pay > result.capAmount) {
          pay = Math.max(0, result.capAmount - cumulative);
          info.capped = true;
        }
        cumulative += pay;
        info.pay = pay;
      }
    }
    if (d === asOf) {
      lastDayInfo = info;
      statusStreak = streak;
      statusRemovedFrom = removedFrom;
    }
    if (d >= from) {
      const mk = monthKey(d);
      if (!months.has(mk)) months.set(mk, { month: mk, amount: 0, days: 0, paidDays: 0, suspendedDays: 0, removedDays: 0, lapsedDays: 0, cappedDays: 0, actingDays: 0, probationDays: 0, fullMonthly: 0, level: 0 });
      const mo = months.get(mk);
      mo.days++;
      mo.amount += info.pay;
      if (info.pay > 0) mo.paidDays++;
      if (info.suspended && !info.removed) mo.suspendedDays++;
      if (info.removed) mo.removedDays++;
      if (info.lapsed) mo.lapsedDays++;
      if (info.capped) mo.cappedDays++;
      if (info.acting) mo.actingDays++;
      if (tacosOk && !info.eligible) mo.probationDays++;
      mo.fullMonthly = round2(info.annual / 12);
      mo.level = info.level;
      mo.periodToDate = round2(cumulative);
    }
  }
  result.months = [...months.values()].map((m) => ({ ...m, amount: round2(m.amount) }));
  result.periodTotal = round2(cumulative);
  result.removedFrom = statusRemovedFrom;
  result.asOf = asOf;
  if (tacosOk && lastDayInfo) {
    const removedFrom = statusRemovedFrom;
    const streak = statusStreak;
    const i = lastDayInfo;
    if (!i.eligible) result.status = { state: 'ineligible', reason: officer.probationCompleted ? `Probation completed ${officer.probationCompleted}; allowance starts ${probationFrom}.` : 'Still in probation: no allowance accrues until probation is formally completed.' };
    else if (i.acting && i.annual > 0) result.status = { state: 'acting', reason: 'Paused while acting up in a higher rank (acting pay replaces it). It restarts when the acting period ends.' };
    else if (i.removed) result.status = { state: 'removed', reason: `Removed from ${removedFrom} after more than ${a.removalAfterDays} continuous days ineligible.${a.restoreNeedsApproval ? ' A Training Manager must restore it.' : ''}` };
    else if (i.suspended) result.status = { state: 'suspended', reason: `Suspended: continuous sickness beyond ${a.sicknessGraceDays} days.` };
    else if (i.annual <= 0) result.status = { state: 'none', reason: a.basis === 'level' ? 'No skills level reached yet.' : 'No approved qualifications that carry an allowance.' };
    else if (i.capped) result.status = { state: 'capped', reason: `Cap of ${result.capAmount} reached for this ${a.capPeriod === 'lifetime' ? 'officer' : 'financial year'}.` };
    else if (i.lapsed) result.status = { state: 'at-risk', reason: `Requirements for the current level are no longer met (${streak} days). The allowance is removed after ${a.removalAfterDays} continuous days.` };
    else result.status = { state: 'paid', reason: '' };
    result.annualNow = i.annual;
    result.streak = streak;
  }
  return result;
}

function monthsOnly(from, to) {
  const seen = new Map();
  for (const d of eachDay(from, to)) if (!seen.has(monthKey(d))) seen.set(monthKey(d), { month: monthKey(d), amount: 0, days: 0, paidDays: 0, suspendedDays: 0, removedDays: 0, lapsedDays: 0, cappedDays: 0, actingDays: 0, probationDays: 0, fullMonthly: 0, level: 0, periodToDate: 0 });
  return [...seen.values()];
}

// Under the per-qualification basis, a new award starts paying from its pro-rata date;
// it stops as soon as it is no longer valid.
function effectiveAwardCheck(award, d, method) {
  const eff = effectiveDate(award.awardDate, method);
  return d < eff ? '0000-00-00' : d;
}
