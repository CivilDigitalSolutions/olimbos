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
// Every officer is either Substantive or a Probationer: one officer record, one status (civilian staff have neither).
export function serviceStatus(o) {
  if (!o) return null;
  if (o.civilian) return 'staff';
  const pr = probationerOf(o.id);
  if (pr ? !pr.outcome : !o.probationCompleted) return 'probationer';
  return 'substantive';
}
export const SERVICE_STATUS = { substantive: 'Substantive', probationer: 'Probationer', staff: 'Civilian staff' };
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
