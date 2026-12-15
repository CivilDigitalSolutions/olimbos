// Read-only views of the data, worked out with the rules engine. Results are cached per change.
import { state, today, revision, officer } from './store.js';
import { calculateAllowance, sicknessPeriods } from './engine/allowance.js';
import { frameworkFor, skillsSummary } from './engine/skills.js';
import { currentQualifications } from './engine/quals.js';
import { addDays, fyStart, monthStart, addMonths } from './engine/dates.js';

let cacheRev = -1;
const cache = new Map();
function memo(key, fn) {
  if (cacheRev !== revision()) {
    cache.clear();
    cacheRev = revision();
  }
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}

export const qual = (id) => state.quals.find((q) => q.id === id);
export const course = (id) => state.courses.find((c) => c.id === id);
export const session = (id) => state.sessions.find((s) => s.id === id);
export const stage = (id) => state.stages.find((s) => s.id === id);
export const task = (id) => state.tasks.find((t) => t.id === id);
export const intake = (id) => state.intakes.find((i) => i.id === id);
export const probationerOf = (officerId) => state.probationers.find((p) => p.officerId === officerId);
// Everyone, officer or police staff, is either Substantive or a Probationer.
// Officers on probation follow the PDP; staff probation is a fixed period a manager confirms.
export function serviceStatus(o) {
  if (!o) return null;
  if (o.civilian) return o.probationCompleted ? 'substantive' : 'probationer';
  const pr = probationerOf(o.id);
  if (pr ? !pr.outcome : !o.probationCompleted) return 'probationer';
  return 'substantive';
}
export const SERVICE_STATUS = { substantive: 'Substantive', probationer: 'Probationer' };

/** Expected end of a police staff member's probation. */
export function staffProbationEnd(o) {
  return addDays(addMonths(o.startDate, Number(state.settings.staff.probationMonths) || 6), -1);
}

/** Substantive grade: a rank for officers, a pay band for staff. */
export const gradeOf = (o) => (o.civilian ? o.band || 'Police staff' : o.rank);

/** Acting-up periods for one person, newest first. `to` null = open-ended. */
export const actingsOf = (officerId) => state.actings.filter((a) => a.officerId === officerId).sort((a, b) => (a.from < b.from ? 1 : -1));
const actingEnd = (a) => a.endedEarly || a.to;
/** The acting-up period in force on a date, if any. */
export function actingOn(officerId, date = today()) {
  return state.actings.find((a) => a.officerId === officerId && a.from <= date && (!actingEnd(a) || actingEnd(a) >= date)) || null;
}
/** Acting up that has gone on (or is planned to go on) longer than the review threshold. */
export function actingNeedsReview(a) {
  const limit = addMonths(a.from, Number(state.settings.actingUp.reviewAfterMonths) || 12);
  const end = actingEnd(a);
  return (!end || end > limit) && (!end || end >= today());
}
export { actingEnd };

export const awardsOf = (officerId) => state.awards.filter((a) => a.officerId === officerId);
export const frameworkOf = (o) => frameworkFor(state.frameworks, o.rank);

export function dutyCtx() {
  return { pattern: state.rota.pattern, anchor: state.rota.anchor, duties: state.duties };
}

export function sicknessOf(officerId) {
  return sicknessPeriods(state.duties.filter((d) => d.officerId === officerId && d.code === 'SICK').map((d) => d.date));
}

export function skillsOf(officerId, date = today()) {
  return memo(`skills:${officerId}:${date}`, () => {
    const o = officer(officerId);
    return skillsSummary({ framework: frameworkOf(o), awards: awardsOf(officerId), decisions: state.decisions, officerId, date });
  });
}

export function qualsOf(officerId, date = today()) {
  return memo(`quals:${officerId}:${date}`, () => currentQualifications(awardsOf(officerId), date, Number(state.settings.qualifications.expiryWarningDays)));
}

export function allowanceOf(officerId, from, to) {
  const t = today();
  from ??= fyStart(t, Number(state.settings.allowance.fyStartMonth) || 4);
  to ??= addDays(addMonths(monthStart(t), 1), -1);
  return memo(`allow:${officerId}:${from}:${to}`, () => {
    const o = officer(officerId);
    return calculateAllowance(
      {
        officer: o,
        awards: awardsOf(officerId),
        decisions: state.decisions,
        framework: frameworkOf(o),
        quals: state.quals,
        sickness: sicknessOf(officerId),
        restorations: state.restorations.filter((r) => r.officerId === officerId).map((r) => r.date),
        acting: state.actings.filter((a) => a.officerId === officerId).map((a) => ({ from: a.from, to: actingEnd(a) })),
        settings: state.settings,
        asOf: t,
      },
      from,
      to,
    );
  });
}

export function isProbationer(officerId) {
  const p = probationerOf(officerId);
  return !!p && !p.outcome;
}

export function sworn(o) {
  return !o.civilian;
}

export function lineManagerOf(officerId) {
  return officer(officer(officerId)?.lineManagerId);
}

export function currentStage(prob) {
  const h = prob.stageHistory.find((x) => !x.end);
  return h ? stage(h.stageId) : null;
}
