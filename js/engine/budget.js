// Training budget (TRN-91 to 95) and course evaluation statistics (TRN-14 to 18).
import { fyStart } from './dates.js';

/**
 * Commitments are estimated costs of sessions that are booked but not yet paid.
 * Once an actual cost is recorded it replaces the commitment.
 */
export function budgetPosition({ allocation, sessions, fy, fyStartMonth }) {
  let committed = 0;
  let actual = 0;
  for (const s of sessions.filter((x) => fyStart(x.start, fyStartMonth) === fy)) {
    if (s.actualCost != null && s.actualCost !== '') actual += Number(s.actualCost);
    else if (s.status !== 'cancelled') committed += Number(s.committedCost ?? s.estimatedCost ?? 0);
  }
  return { allocation: Number(allocation) || 0, committed, actual, remaining: (Number(allocation) || 0) - committed - actual };
}

/** Cost of a session shared equally between the officers who attended it. */
export function costPerOfficer(session, enrolments) {
  const att = enrolments.filter((e) => e.sessionId === session.id && ['attended', 'completed', 'failed'].includes(e.status));
  const cost = Number(session.actualCost ?? session.estimatedCost ?? 0);
  return att.length ? { each: cost / att.length, officers: att.map((e) => e.officerId) } : { each: 0, officers: [] };
}

export function expenditureBy({ sessions, enrolments, courses, officers, fy, fyStartMonth }) {
  const by = { course: new Map(), provider: new Map(), category: new Map(), officer: new Map() };
  const add = (map, key, n) => map.set(key, (map.get(key) || 0) + n);
  for (const s of sessions.filter((x) => fyStart(x.start, fyStartMonth) === fy && x.status !== 'cancelled')) {
    const c = courses.find((x) => x.id === s.courseId);
    const cost = Number(s.actualCost ?? s.estimatedCost ?? 0);
    add(by.course, c?.name || '?', cost);
    add(by.provider, c?.provider || '?', cost);
    add(by.category, c?.category || '?', cost);
    const { each, officers: ids } = costPerOfficer(s, enrolments);
    for (const id of ids) add(by.officer, officers.find((o) => o.id === id)?.name || id, each);
  }
  return by;
}

export const SCALE = ['Strongly agree', 'Agree', 'Neither agree nor disagree', 'Disagree', 'Strongly disagree'];

export function isNegative(answers, mode) {
  return answers.some((a) => (mode === 'strongly' ? a === 4 : a >= 3));
}

/** TRN-18: per question, how many gave each answer, and the share who agreed. */
export function evaluationStats(evaluations, questions) {
  return questions.map((q, qi) => {
    const counts = [0, 0, 0, 0, 0];
    for (const e of evaluations) if (e.answers[qi] != null) counts[e.answers[qi]]++;
    const n = counts.reduce((a, b) => a + b, 0);
    return { question: q, counts, n, agreePct: n ? Math.round(((counts[0] + counts[1]) / n) * 100) : null };
  });
}
