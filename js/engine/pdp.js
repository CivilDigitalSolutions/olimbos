// Probationer Development Programme rules (TRN-42 to 69).
import { addDays, addMonths, addYears, diffDays } from './dates.js';

/** Current assignment of a role ('tutor' | 'supervisor') on a date. */
export function assignedOn(assignments, role, date) {
  return (
    assignments
      .filter((a) => a.role === role && a.from <= date && (!a.to || date <= a.to))
      .sort((a, b) => (a.from < b.from ? 1 : -1))[0] || null
  );
}

export function expectedEnd(prob, settings) {
  const base = addYears(prob.startDate, Number(settings.eligibility.probationYears) || 2);
  const ext = (prob.extensions || []).filter((e) => e.status !== 'rejected').reduce((n, e) => n + Number(e.months || 0), 0);
  return addDays(addMonths(base, ext), -1);
}

export function evidenceStatus(ev) {
  return ev.status;
}

/** Latest version of an evidence record. */
export function latest(ev) {
  return ev.versions.at(-1);
}

export function taskProgress({ task, evidence, signoffs, officerId, settings }) {
  const mine = evidence.filter((e) => e.officerId === officerId && e.taskId === task.id);
  const accepted = mine.filter((e) => e.status === 'accepted').length;
  const pending = mine.filter((e) => e.status === 'submitted').length;
  const returned = mine.filter((e) => e.status === 'returned').length;
  const required = Number(task.minEvidence) || Number(settings.pdp.defaultMinEvidence) || 1;
  const signoff = signoffs.find((s) => s.officerId === officerId && s.taskId === task.id && s.outcome === 'competent');
  return { task, evidence: mine, accepted, pending, returned, required, enough: accepted >= required, signoff: signoff || null, competent: !!signoff };
}

/**
 * TRN-48: what still has to be done before the probationer can move on from their current stage.
 */
export function outstandingForStage({ prob, stage, tasks, evidence, signoffs, reviews, exams, results, actionPlans, settings, today }) {
  const out = [];
  for (const t of tasks.filter((x) => x.stageId === stage.id && x.active !== false)) {
    const p = taskProgress({ task: t, evidence, signoffs, officerId: prob.officerId, settings });
    if (!p.competent) out.push({ kind: 'task', text: `${t.ref} ${t.title}: ${p.enough ? 'enough evidence accepted, competence not yet signed off' : `${p.accepted} of ${p.required} evidence accepted`}` });
  }
  const stageStart = prob.stageHistory.find((h) => h.stageId === stage.id && !h.end)?.start || prob.startDate;
  for (const r of reviews.filter((x) => x.officerId === prob.officerId && x.dueDate >= stageStart && x.dueDate <= today && x.status !== 'complete')) {
    out.push({ kind: 'review', text: `${r.period} progress review is not complete (due ${r.dueDate})` });
  }
  for (const ex of exams.filter((e) => !e.resitOf && e.stageId === stage.id && (e.officerIds.includes(prob.officerId) || (e.intakeId && e.intakeId === prob.intakeId)))) {
    const mine = results.filter((r) => r.examId === ex.id && r.officerId === prob.officerId);
    const last = mine.sort((a, b) => a.attempt - b.attempt).at(-1);
    if (!last) out.push({ kind: 'exam', text: `${ex.name}: no result recorded` });
    else if (last.outcome !== 'pass') out.push({ kind: 'exam', text: `${ex.name}: not passed (attempt ${last.attempt})` });
  }
  for (const ap of actionPlans.filter((x) => x.officerId === prob.officerId && x.status !== 'closed')) {
    const open = ap.actions.filter((a) => a.status !== 'done').length;
    if (open) out.push({ kind: 'action', text: `Action plan "${ap.need}": ${open} action${open === 1 ? '' : 's'} open` });
  }
  return out;
}

/** TRN-61: review due dates for a probation period. */
export function reviewSchedule(startDate, endDate, intervalWeeks) {
  const out = [];
  let n = 1;
  for (let d = addDays(startDate, intervalWeeks * 7); d <= endDate; d = addDays(d, intervalWeeks * 7)) {
    out.push({ period: `Review ${n}`, dueDate: d });
    n++;
  }
  return out;
}

export function reviewOverdue(review, today) {
  return review.status !== 'complete' && review.dueDate < today;
}

export const REVIEW_STEPS = [
  ['due', 'Waiting for self-assessment', 'probationer'],
  ['self', 'With tutor or supervisor', 'assessor'],
  ['assessor', 'With the Training Team', 'trainingTeam'],
  ['complete', 'Complete', null],
];

export function reviewResponsible(review) {
  return REVIEW_STEPS.find((s) => s[0] === review.status)?.[2] || null;
}

export function daysInStage(prob, today) {
  const h = prob.stageHistory.find((x) => !x.end);
  return h ? diffDays(h.start, today) : 0;
}
