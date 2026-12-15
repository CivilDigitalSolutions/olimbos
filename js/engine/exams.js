// Examinations: grading types (TRN-72), averages (TRN-73), re-sits (TRN-74), failure escalation (TRN-75).

export const GRADING = {
  percentage: 'Percentage',
  numeric: 'Numerical score',
  passfail: 'Pass / fail',
  competency: 'Competent / not yet competent',
};

/** Work out the outcome of a result from the exam's grading rules. */
export function gradeResult(exam, raw) {
  switch (exam.grading) {
    case 'percentage': {
      const pct = Number(raw);
      return { score: pct, percent: pct, outcome: pct >= Number(exam.passMark) ? 'pass' : 'fail' };
    }
    case 'numeric': {
      const s = Number(raw);
      const pct = exam.maxScore ? (s / Number(exam.maxScore)) * 100 : s;
      return { score: s, percent: Math.round(pct * 10) / 10, outcome: s >= Number(exam.passMark) ? 'pass' : 'fail' };
    }
    case 'passfail':
      return { score: raw === 'pass' ? 'Pass' : 'Fail', percent: null, outcome: raw === 'pass' ? 'pass' : 'fail' };
    case 'competency':
      return { score: raw === 'pass' ? 'Competent' : 'Not yet competent', percent: null, outcome: raw === 'pass' ? 'pass' : 'fail' };
    default:
      return { score: raw, percent: null, outcome: 'fail' };
  }
}

export function attemptsFor(results, examId, officerId) {
  return results.filter((r) => r.examId === examId && r.officerId === officerId).sort((a, b) => a.attempt - b.attempt);
}

function pick(attempts, rule) {
  const scored = attempts.filter((a) => a.percent != null);
  if (!scored.length) return null;
  if (rule === 'best') return scored.reduce((m, a) => (a.percent > m.percent ? a : m));
  if (rule === 'first') return scored[0];
  return scored.at(-1);
}

/** TRN-73: average over only the exams flagged as contributing, using percentages. */
export function academicAverage({ exams, results, officerId, rule = 'latest' }) {
  const used = [];
  for (const ex of exams.filter((e) => e.contributes)) {
    const a = pick(attemptsFor(results, ex.id, officerId), rule);
    if (a) used.push({ exam: ex, attempt: a });
  }
  if (!used.length) return { average: null, used };
  return { average: Math.round((used.reduce((s, u) => s + u.attempt.percent, 0) / used.length) * 10) / 10, used };
}

/** TRN-75: officers with repeated failures at the same exam. */
export function failureExceptions({ exams, results, threshold }) {
  const out = [];
  for (const ex of exams) {
    const byOfficer = new Map();
    for (const r of results.filter((x) => x.examId === ex.id)) {
      if (!byOfficer.has(r.officerId)) byOfficer.set(r.officerId, []);
      byOfficer.get(r.officerId).push(r);
    }
    for (const [officerId, rs] of byOfficer) {
      const fails = rs.filter((r) => r.outcome === 'fail').length;
      const passed = rs.some((r) => r.outcome === 'pass');
      if (fails >= threshold && !passed) out.push({ exam: ex, officerId, fails, attempts: rs.length });
    }
  }
  return out;
}

export function nextAttempt(results, examId, officerId) {
  return attemptsFor(results, examId, officerId).length + 1;
}
