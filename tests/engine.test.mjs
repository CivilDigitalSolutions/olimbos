// Unit tests for the rules engine: allowances, skills matrix, qualifications, exams, scheduling, PDP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateAllowance, effectiveDate, sicknessPeriods } from '../js/engine/allowance.js';
import { eligibleLevel, skillsSummary } from '../js/engine/skills.js';
import { awardStatus, holds } from '../js/engine/quals.js';
import { academicAverage, failureExceptions, gradeResult } from '../js/engine/exams.js';
import { clashes, rotaCode } from '../js/engine/scheduling.js';
import { outstandingForStage, reviewSchedule, expectedEnd, assignedOn } from '../js/engine/pdp.js';
import { budgetPosition, evaluationStats, isNegative } from '../js/engine/budget.js';
import { addMonths, addDays, fyStart } from '../js/engine/dates.js';
import { DEFAULT_SETTINGS } from '../js/defaults.js';
import { seed } from '../js/seed.js';

const settings = (over = {}) => {
  const s = structuredClone(DEFAULT_SETTINGS);
  for (const [k, v] of Object.entries(over)) Object.assign(s[k], v);
  return s;
};

const framework = {
  id: 'f',
  ranks: ['PC'],
  levels: [
    { n: 1, name: 'Foundation', annualRate: 1200, rules: [{ id: 'a', label: 'A', qualIds: ['qa'], min: 1 }] },
    { n: 2, name: 'Intermediate', annualRate: 2400, rules: [{ id: 'b', label: 'B or C', qualIds: ['qb', 'qc'], min: 1 }] },
  ],
};
const award = (qualId, awardDate, extra = {}) => ({ id: qualId + awardDate, officerId: 'o', qualId, awardDate, expiryDate: null, approval: 'approved', events: [], ...extra });
const baseOfficer = { id: 'o', tacos: 'New', startDate: '2018-01-01', probationCompleted: '2020-01-01' };

function calc(over) {
  return calculateAllowance({ officer: baseOfficer, awards: [award('qa', '2020-02-01')], decisions: [{ officerId: 'o', toLevel: 1, effectiveDate: '2026-01-15' }], framework, quals: [], sickness: [], restorations: [], settings: settings(), ...over }, '2026-01-01', '2026-03-31');
}

test('pro-rata: from next month, whole month, or daily', () => {
  assert.equal(effectiveDate('2026-01-15', 'nextMonth'), '2026-02-01');
  assert.equal(effectiveDate('2026-02-01', 'nextMonth'), '2026-02-01');
  assert.equal(effectiveDate('2026-01-15', 'monthStart'), '2026-01-01');
  assert.equal(effectiveDate('2026-01-15', 'daily'), '2026-01-15');

  const next = calc().months;
  assert.deepEqual(next.map((m) => m.amount), [0, 100, 100]);
  const whole = calc({ settings: settings({ allowance: { proRata: 'monthStart' } }) }).months;
  assert.deepEqual(whole.map((m) => m.amount), [100, 100, 100]);
  const daily = calc({ settings: settings({ allowance: { proRata: 'daily' } }) }).months;
  assert.equal(daily[0].amount, Math.round((100 * 17) / 31 * 100) / 100);
});

test('probation gate and TACOS eligibility', () => {
  const inProbation = calc({ officer: { ...baseOfficer, probationCompleted: null } });
  assert.equal(inProbation.status.state, 'ineligible');
  assert.equal(inProbation.months.reduce((s, m) => s + m.amount, 0), 0);
  const oldTacos = calc({ officer: { ...baseOfficer, tacos: 'Old' } });
  assert.equal(oldTacos.status.state, 'ineligible');
  assert.equal(oldTacos.periodTotal, 0);
  const both = calc({ officer: { ...baseOfficer, tacos: 'Old' }, settings: settings({ eligibility: { eligibleTacos: 'Both' } }) });
  assert.ok(both.periodTotal > 0);
  // completing probation part-way through a month follows the pro-rata rule
  const done = calc({ officer: { ...baseOfficer, probationCompleted: '2026-02-10' }, decisions: [{ officerId: 'o', toLevel: 1, effectiveDate: '2025-01-01' }] });
  assert.deepEqual(done.months.map((m) => m.amount), [0, 0, 100]);
});

test('sickness suspends after the grace period, then removal after a continuous month', () => {
  const decisions = [{ officerId: 'o', toLevel: 1, effectiveDate: '2025-01-01' }];
  const sickness = [{ start: '2026-02-01', end: '2026-02-10' }];
  const r = calc({ decisions, sickness, settings: settings({ allowance: { sicknessGraceDays: 3 } }) });
  // 7 of 28 days in February suspended
  assert.equal(r.months[1].suspendedDays, 7);
  assert.equal(r.months[1].amount, Math.round((100 * 21) / 28 * 100) / 100);

  const long = calc({ decisions, sickness: [{ start: '2026-01-01', end: '2026-03-31' }], settings: settings({ allowance: { sicknessGraceDays: 0, removalAfterDays: 30 } }) });
  assert.equal(long.status.state, 'removed');
  assert.equal(long.removedFrom, '2026-01-31');
  assert.equal(long.months.reduce((n, m) => n + m.amount, 0), 0);

  // a removed allowance stays removed after recovery until restored
  const recovered = calc({ decisions, sickness: [{ start: '2026-01-01', end: '2026-02-05' }], settings: settings({ allowance: { sicknessGraceDays: 0, removalAfterDays: 30 } }) });
  assert.equal(recovered.status.state, 'removed');
  assert.equal(recovered.months[2].amount, 0);
  const restored = calc({ decisions, sickness: [{ start: '2026-01-01', end: '2026-02-05' }], restorations: ['2026-03-01'], settings: settings({ allowance: { sicknessGraceDays: 0, removalAfterDays: 30 } }) });
  assert.equal(restored.status.state, 'paid');
  assert.equal(restored.months[2].amount, 100);
  const auto = calc({ decisions, sickness: [{ start: '2026-01-01', end: '2026-02-05' }], settings: settings({ allowance: { sicknessGraceDays: 0, removalAfterDays: 30, restoreNeedsApproval: false } }) });
  assert.equal(auto.status.state, 'paid');
});

test('acting up: allowance continues, or pauses without counting towards removal', () => {
  const decisions = [{ officerId: 'o', toLevel: 1, effectiveDate: '2025-01-01' }];
  const acting = [{ from: '2026-02-01', to: '2026-02-14' }];
  const cont = calc({ decisions, acting });
  assert.deepEqual(cont.months.map((m) => m.amount), [100, 100, 100], 'default: keeps being paid');
  const pause = calc({ decisions, acting, settings: settings({ actingUp: { allowanceDuringActing: 'suspend' } }) });
  assert.equal(pause.months[1].actingDays, 14);
  assert.equal(pause.months[1].amount, Math.round((100 * 14) / 28 * 100) / 100);
  assert.equal(pause.status.state, 'paid', 'restarts after acting ends');
  // open-ended acting: paused now, and a long pause never removes the allowance
  const open = calc({ decisions, acting: [{ from: '2026-01-01', to: null }], settings: settings({ actingUp: { allowanceDuringActing: 'suspend' }, allowance: { removalAfterDays: 30 } }) });
  assert.equal(open.status.state, 'acting');
  assert.equal(open.removedFrom, null);
  assert.equal(open.months.reduce((n, m) => n + m.amount, 0), 0);
});

test('a lapsed level requirement puts the allowance at risk, then removes it', () => {
  const decisions = [{ officerId: 'o', toLevel: 1, effectiveDate: '2025-01-01' }];
  const awards = [award('qa', '2020-02-01', { expiryDate: '2026-02-14' })];
  const r = calc({ decisions, awards, settings: settings({ allowance: { removalAfterDays: 30 } }) });
  assert.equal(r.status.state, 'removed');
  assert.equal(r.removedFrom, '2026-03-17');
  // paid in full while at risk, until removal
  assert.equal(r.months[1].amount, 100);
  const short = calculateAllowance({ officer: baseOfficer, awards, decisions, framework, quals: [], sickness: [], restorations: [], settings: settings() }, '2026-01-01', '2026-02-28');
  assert.equal(short.status.state, 'at-risk');
});

test('per-qualification basis and the cap', () => {
  const quals = [{ id: 'qa', annualValue: 6000 }, { id: 'qb', annualValue: 6000 }];
  const awards = [award('qa', '2025-01-01'), award('qb', '2025-01-01')];
  const s = settings({ allowance: { basis: 'qualification', capAmount: 9000, fyStartMonth: 4 } });
  const r = calculateAllowance({ officer: baseOfficer, awards, decisions: [], framework, quals, sickness: [], restorations: [], settings: s }, '2026-04-01', '2027-03-31');
  assert.equal(r.months[0].amount, 1000);
  assert.equal(r.periodTotal, 9000);
  assert.equal(r.months.at(-1).amount, 0);
  assert.equal(r.status.state, 'capped');
  // the cap resets each financial year
  const next = calculateAllowance({ officer: baseOfficer, awards, decisions: [], framework, quals, sickness: [], restorations: [], settings: s }, '2027-04-01', '2027-04-30');
  assert.equal(next.months[0].amount, 1000);
});

test('skills matrix: levels need every lower level, and lapsed levels are flagged', () => {
  assert.equal(eligibleLevel(framework, new Set(['qb'])), 0);
  assert.equal(eligibleLevel(framework, new Set(['qa', 'qc'])), 2);
  const sum = skillsSummary({ framework, awards: [award('qa', '2020-01-01')], decisions: [{ officerId: 'o', toLevel: 2, effectiveDate: '2021-01-01' }], officerId: 'o', date: '2026-01-01' });
  assert.equal(sum.current, 2);
  assert.equal(sum.eligible, 1);
  assert.equal(sum.lapsed.length, 1);
  const ready = skillsSummary({ framework, awards: [award('qa', '2020-01-01'), award('qb', '2020-01-01')], decisions: [], officerId: 'o', date: '2026-01-01' });
  assert.equal(ready.readyForProgression, true);
  assert.equal(ready.next.level.n, 1);
});

test('qualification lifecycle statuses', () => {
  const a = award('qa', '2025-01-01', { expiryDate: '2026-01-31' });
  assert.equal(awardStatus(a, '2025-06-01'), 'valid');
  assert.equal(awardStatus(a, '2026-01-01', 60), 'expiring');
  assert.equal(awardStatus(a, '2026-02-01'), 'expired');
  assert.equal(awardStatus({ ...a, approval: 'pending' }, '2025-06-01'), 'pending');
  const s = { ...a, events: [{ type: 'suspended', date: '2025-03-01' }, { type: 'reinstated', date: '2025-04-01' }] };
  assert.equal(awardStatus(s, '2025-03-15'), 'suspended');
  assert.equal(awardStatus(s, '2025-04-15'), 'valid');
  assert.equal(holds([{ ...a, events: [{ type: 'withdrawn', date: '2025-05-01' }] }], 'qa', '2025-06-01'), false);
});

test('exams: grading, averages over contributing exams, re-sits and escalation', () => {
  assert.deepEqual(gradeResult({ grading: 'numeric', passMark: 30, maxScore: 50 }, 41), { score: 41, percent: 82, outcome: 'pass' });
  assert.equal(gradeResult({ grading: 'competency' }, 'fail').outcome, 'fail');
  const exams = [{ id: 'e1', contributes: true }, { id: 'e2', contributes: true }, { id: 'e3', contributes: false }];
  const results = [
    { examId: 'e1', officerId: 'o', attempt: 1, percent: 50, outcome: 'fail' },
    { examId: 'e1', officerId: 'o', attempt: 2, percent: 70, outcome: 'pass' },
    { examId: 'e2', officerId: 'o', attempt: 1, percent: 80, outcome: 'pass' },
    { examId: 'e3', officerId: 'o', attempt: 1, percent: 10, outcome: 'fail' },
  ];
  assert.equal(academicAverage({ exams, results, officerId: 'o' }).average, 75);
  assert.equal(academicAverage({ exams, results, officerId: 'o', rule: 'first' }).average, 65);
  const fails = failureExceptions({ exams, results: [...results, { examId: 'e3', officerId: 'o', attempt: 2, percent: 20, outcome: 'fail' }], threshold: 2 });
  assert.deepEqual(fails.map((f) => f.exam.id), ['e3']);
});

test('scheduling: rota, rest days, leave and double bookings', () => {
  const pattern = ['E', 'E', 'L', 'L', 'N', 'N', 'RD', 'RD', 'RD', 'RD'];
  const officer = { id: 'o', rotaOffset: 0 };
  assert.equal(rotaCode(officer, '2026-01-05', pattern, '2026-01-05'), 'E');
  assert.equal(rotaCode(officer, '2026-01-11', pattern, '2026-01-05'), 'RD');
  const dutyCtx = { pattern, anchor: '2026-01-05', duties: [{ officerId: 'o', date: '2026-01-06', code: 'AL' }] };
  const session = { id: 's1', start: '2026-01-06', end: '2026-01-11', status: 'scheduled' };
  const other = { id: 's2', start: '2026-01-11', end: '2026-01-11', status: 'scheduled' };
  const c = clashes({ officer, session, sessions: [session, other], enrolments: [{ officerId: 'o', sessionId: 's2', status: 'booked' }], dutyCtx, rules: { restDayRule: 'warn', nightBeforeRule: 'warn' } });
  const levels = (d) => c.filter((x) => x.date === d).map((x) => x.level);
  assert.ok(levels('2026-01-06').includes('block'), 'annual leave blocks');
  assert.ok(levels('2026-01-09').includes('warn'), 'night shift warns');
  assert.ok(levels('2026-01-11').includes('warn'), 'rest day warns');
  assert.ok(c.some((x) => x.level === 'block' && /another course/.test(x.text)), 'double booking blocks');
});

test('PDP: assignments over time, review schedule, outstanding requirements, extensions', () => {
  const asg = [{ role: 'tutor', officerId: 'a', from: '2026-01-01', to: '2026-01-31' }, { role: 'tutor', officerId: 'b', from: '2026-02-01', to: null }];
  assert.equal(assignedOn(asg, 'tutor', '2026-01-15').officerId, 'a');
  assert.equal(assignedOn(asg, 'tutor', '2026-03-01').officerId, 'b');
  assert.equal(reviewSchedule('2026-01-01', '2026-12-31', 12).length, 4);
  const prob = { officerId: 'p', intakeId: 'i', startDate: '2026-01-01', stageHistory: [{ stageId: 'st', start: '2026-01-01', end: null }], extensions: [{ months: 6 }] };
  assert.equal(expectedEnd(prob, settings()), '2028-06-30');
  const out = outstandingForStage({
    prob,
    stage: { id: 'st' },
    tasks: [{ id: 't1', ref: 'T1', title: 'Task', stageId: 'st', minEvidence: 2 }],
    evidence: [{ officerId: 'p', taskId: 't1', status: 'accepted' }],
    signoffs: [],
    reviews: [{ officerId: 'p', period: 'Review 1', dueDate: '2026-03-01', status: 'due' }],
    exams: [{ id: 'e', name: 'Exam', stageId: 'st', officerIds: [], intakeId: 'i' }],
    results: [],
    actionPlans: [],
    settings: settings(),
    today: '2026-04-01',
  });
  assert.deepEqual(out.map((o) => o.kind), ['task', 'review', 'exam']);
});

test('budget and evaluation statistics', () => {
  const sessions = [
    { start: '2026-05-01', estimatedCost: 1000, committedCost: 1000, actualCost: null, status: 'scheduled' },
    { start: '2026-06-01', estimatedCost: 500, committedCost: 500, actualCost: 650, status: 'completed' },
    { start: '2026-07-01', estimatedCost: 900, committedCost: 0, actualCost: null, status: 'cancelled' },
    { start: '2026-02-01', estimatedCost: 100, committedCost: 100, actualCost: 100, status: 'completed' },
  ];
  assert.deepEqual(budgetPosition({ allocation: 5000, sessions, fy: '2026-04-01', fyStartMonth: 4 }), { allocation: 5000, committed: 1000, actual: 650, remaining: 3350 });
  assert.equal(isNegative([0, 1, 3], 'disagree'), true);
  assert.equal(isNegative([0, 1, 3], 'strongly'), false);
  const stats = evaluationStats([{ answers: [0, 3] }, { answers: [1, 4] }], ['Q1', 'Q2']);
  assert.equal(stats[0].agreePct, 100);
  assert.equal(stats[1].agreePct, 0);
});

test('the sample data is consistent and every officer works through the engine', () => {
  const today = '2026-12-15';
  const s = seed(today);
  const ids = new Set(s.officers.map((o) => o.id));
  for (const a of s.awards) assert.ok(ids.has(a.officerId) && s.quals.some((q) => q.id === a.qualId), `award ${a.id}`);
  for (const e of s.enrolments) assert.ok(s.sessions.some((x) => x.id === e.sessionId), `enrolment ${e.id}`);
  for (const p of s.personas) assert.ok(ids.has(p.officerId), `persona ${p.id}`);
  for (const f of s.frameworks) for (const l of f.levels) for (const r of l.rules) for (const q of r.qualIds) assert.ok(s.quals.some((x) => x.id === q), `rule qual ${q}`);
  const byId = Object.fromEntries(s.officers.map((o) => [o.id, o]));
  const run = (id) =>
    calculateAllowance(
      { officer: byId[id], awards: s.awards.filter((a) => a.officerId === id), decisions: s.decisions, framework: s.frameworks.find((f) => f.ranks.includes(byId[id].rank)), quals: s.quals, sickness: sicknessPeriods(s.duties.filter((d) => d.officerId === id && d.code === 'SICK').map((d) => d.date)), restorations: [], settings: s.settings, asOf: today },
      fyStart(today, 4),
      '2026-12-31',
    );
  assert.equal(run('o1').status.state, 'paid');
  assert.equal(run('o10').status.state, 'ineligible', 'Old TACOS');
  assert.equal(run('o11').status.state, 'removed', 'long-term sick');
  assert.equal(run('o12').status.state, 'at-risk', 'public order lapsed');
  assert.equal(run('o2').status.state, 'ineligible', 'probationer');
  assert.equal(run('o7').status.state, 'na', 'police staff');
  // Police staff have a band and a probation status like officers; acting up refers to real people and grades
  for (const o of s.officers.filter((x) => x.civilian)) assert.match(o.band, /^Band [A-H]$/, o.id);
  assert.equal(byId.o19.probationCompleted, null, 'a police staff member on probation');
  for (const a of s.actings) assert.ok(ids.has(a.officerId) && ids.has(a.approvedBy), `acting ${a.id}`);
  for (const o of s.officers) run(o.id);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
