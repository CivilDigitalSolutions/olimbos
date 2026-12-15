// Every rule value the requirements leave open. Each one is a PLACEHOLDER until the
// client confirms it, and the Settings page lets any of them be changed live.
// `path` is where the value lives in state.settings.

export const DEFAULT_SETTINGS = {
  orgName: 'Demo Police Service',
  demoDate: '', // blank = today
  currency: '€',
  eligibility: {
    eligibleTacos: 'New',
    probationYears: 2,
  },
  allowance: {
    basis: 'level',
    proRata: 'nextMonth',
    capAmount: 9000,
    capPeriod: 'financialYear',
    sicknessGraceDays: 7,
    removalAfterDays: 30,
    restoreNeedsApproval: true,
    fyStartMonth: 4,
    exportDay: 10,
  },
  qualifications: {
    expiryWarningDays: 60,
    notifyManagerOnExpiry: true,
  },
  evaluation: {
    anonymous: true,
    negativeAt: 'disagree',
  },
  pdp: {
    defaultMinEvidence: 2,
    reviewIntervalWeeks: 12,
    extensionMaxMonths: 12,
  },
  exams: {
    defaultPassMark: 60,
    escalateAfterFails: 2,
    resitScoreUsed: 'latest',
  },
  scheduling: {
    restDayRule: 'warn',
    nightBeforeRule: 'warn',
  },
  notifications: {
    channel: 'Email',
  },
  staff: {
    probationMonths: 6,
  },
  actingUp: {
    allowanceDuringActing: 'continue',
    reviewAfterMonths: 12,
  },
};

// Police ranks in order, lowest first. Officers can act up into any rank above their own.
export const RANKS = [['PC', 'Constable'], ['Sgt', 'Sergeant'], ['Insp', 'Inspector'], ['CI', 'Chief Inspector'], ['Supt', 'Superintendent']];
// Police staff pay bands, lowest first. PLACEHOLDER: replace with the client's own grading structure.
export const STAFF_BANDS = ['Band A', 'Band B', 'Band C', 'Band D', 'Band E', 'Band F', 'Band G', 'Band H'];

/** Grades someone can act up into: ranks above an officer's rank, or bands above a staff member's band. */
export function gradesAbove(o) {
  if (o.civilian) return STAFF_BANDS.slice(STAFF_BANDS.indexOf(o.band) + 1);
  const i = RANKS.findIndex(([r]) => r === o.rank);
  return RANKS.slice(i + 1).map(([r]) => r);
}

export const ASSUMPTIONS = [
  // ---- Eligibility
  { group: 'Eligibility', path: 'eligibility.eligibleTacos', label: 'TACOS type eligible for the skills matrix and allowance', req: 'TRN-01', type: 'select', options: [['New', 'New TACOS only'], ['Both', 'Old and New TACOS']], note: 'The requirement says New TACOS only. Old TACOS officers still use every other part of the app.' },
  { group: 'Eligibility', path: 'eligibility.probationYears', label: 'Standard probation length (years)', req: 'TRN-02, TRN-49', type: 'number', min: 1, max: 5, note: 'Used to set the expected end date for new probationers. Allowance eligibility starts from the formal completion date (TRN-50), not this fixed term, so extensions are handled.' },

  { group: 'Eligibility', path: 'staff.probationMonths', label: 'Police staff probation length (months)', req: 'Not in TRN list', type: 'number', min: 1, max: 24, note: 'Not in the requirements. Police staff are Probationer or Substantive like officers, but do not follow the officer PDP; a manager confirms when their probation is complete.' },

  // ---- Acting up
  { group: 'Acting up', path: 'actingUp.allowanceDuringActing', label: 'Skills allowance while an officer is acting up', req: 'Not in TRN list', type: 'select', options: [['continue', 'Keeps being paid at their substantive level'], ['suspend', 'Is paused while acting up (acting pay replaces it)']], note: 'Not in the requirements. Paused days do not count towards removing the allowance. Acting pay itself is a payroll matter: acting periods are listed in the CivHR export.' },
  { group: 'Acting up', path: 'actingUp.reviewAfterMonths', label: 'Flag acting up for review after (months)', req: 'Not in TRN list', type: 'number', min: 1, max: 36, note: 'Long or open-ended acting up is shown to the Training Manager for review.' },

  // ---- Allowances
  { group: 'Allowances', path: 'allowance.basis', label: 'What the allowance is paid on', req: 'TRN-28', type: 'select', options: [['level', 'Skills level reached (one rate per level)'], ['qualification', 'Each approved qualification (sum of values)']], note: 'Rates are not given in the requirements. Both models are built so the client can choose.' },
  { group: 'Allowances', path: 'allowance.proRata', label: 'Pro-rata from the month of completion', req: 'TRN-29', type: 'select', options: [['nextMonth', 'Paid from the 1st of the month after completion'], ['monthStart', 'Whole month of completion paid'], ['daily', 'Paid from the day of completion (daily pro-rata)']], note: 'Applies to new qualifications, level changes and probation completion.' },
  { group: 'Allowances', path: 'allowance.capAmount', label: 'Maximum allowance (cap)', req: 'TRN-32', type: 'number', min: 0, step: 100, money: true, note: 'The document gives "e.g. €9,000".' },
  { group: 'Allowances', path: 'allowance.capPeriod', label: 'The cap applies per', req: 'TRN-32', type: 'select', options: [['financialYear', 'Financial year'], ['lifetime', 'Officer, in total (lifetime)']] },
  { group: 'Allowances', path: 'allowance.fyStartMonth', label: 'Financial year starts in month', req: 'TRN-32, TRN-91', type: 'select', options: [[1, 'January'], [4, 'April'], [7, 'July'], [10, 'October']] },
  { group: 'Allowances', path: 'allowance.sicknessGraceDays', label: 'Days of continuous sickness before the allowance is suspended', req: 'TRN-30', type: 'number', min: 0, max: 365, note: '"Where applicable" is not defined. 0 suspends from the first day of sickness.' },
  { group: 'Allowances', path: 'allowance.removalAfterDays', label: 'Continuous days ineligible before the allowance is removed', req: 'TRN-31', type: 'number', min: 1, max: 365, note: '"One continuous month" read as 30 days. Ineligible means suspended for sickness, or no longer holding what the allowance is paid on.' },
  { group: 'Allowances', path: 'allowance.restoreNeedsApproval', label: 'A removed allowance needs a Training Manager to restore it', req: 'TRN-31', type: 'bool', note: 'If off, it restarts automatically once the officer is eligible again.' },
  { group: 'Allowances', path: 'allowance.exportDay', label: 'Day of the month the CivHR payment export is due', req: 'TRN-40', type: 'number', min: 1, max: 28 },

  // ---- Qualifications
  { group: 'Qualifications', path: 'qualifications.expiryWarningDays', label: 'Warn officers this many days before a qualification expires', req: 'TRN-19, TRN-20', type: 'number', min: 1, max: 365 },
  { group: 'Qualifications', path: 'qualifications.notifyManagerOnExpiry', label: 'Tell the line manager when a qualification expires', req: 'TRN-21', type: 'bool' },

  // ---- Evaluation
  { group: 'Course evaluation', path: 'evaluation.anonymous', label: 'Evaluations are anonymous', req: 'TRN-14, TRN-17', type: 'bool', note: 'If anonymous, negative feedback is flagged against the course, not the person.' },
  { group: 'Course evaluation', path: 'evaluation.negativeAt', label: 'Flag an evaluation as negative when any answer is', req: 'TRN-17', type: 'select', options: [['disagree', 'Disagree or Strongly disagree'], ['strongly', 'Strongly disagree only']] },

  // ---- PDP
  { group: 'Probationer development', path: 'pdp.defaultMinEvidence', label: 'Accepted evidence needed before competence can be signed off (default per task)', req: 'TRN-55', type: 'number', min: 1, max: 10, note: 'Each task can override this in Configuration.' },
  { group: 'Probationer development', path: 'pdp.reviewIntervalWeeks', label: 'Progress review every (weeks)', req: 'TRN-61', type: 'number', min: 1, max: 52 },
  { group: 'Probationer development', path: 'pdp.extensionMaxMonths', label: 'Longest single probation extension (months)', req: 'TRN-49', type: 'number', min: 1, max: 24 },

  // ---- Exams
  { group: 'Examinations', path: 'exams.defaultPassMark', label: 'Default pass mark (%)', req: 'TRN-71', type: 'number', min: 0, max: 100 },
  { group: 'Examinations', path: 'exams.escalateAfterFails', label: 'Escalate after this many failed attempts at one exam', req: 'TRN-75', type: 'number', min: 1, max: 5 },
  { group: 'Examinations', path: 'exams.resitScoreUsed', label: 'Score used in the academic average after a re-sit', req: 'TRN-73, TRN-74', type: 'select', options: [['latest', 'Latest attempt'], ['best', 'Best attempt'], ['first', 'First attempt']] },

  // ---- Scheduling
  { group: 'Scheduling', path: 'scheduling.restDayRule', label: 'Training booked on a rest day', req: 'TRN-82', type: 'select', options: [['warn', 'Warn (rest day must be moved)'], ['block', 'Block the booking'], ['allow', 'Allow']] },
  { group: 'Scheduling', path: 'scheduling.nightBeforeRule', label: 'Training the day after a night shift', req: 'TRN-82', type: 'select', options: [['warn', 'Warn'], ['block', 'Block the booking'], ['allow', 'Allow']] },

  // ---- Notifications
  { group: 'Notifications', path: 'notifications.channel', label: 'How notifications are sent', req: 'TRN-20, TRN-83', type: 'select', options: [['Email', 'Email'], ['Teams', 'Microsoft Teams message'], ['Email and Teams', 'Email and Teams']], note: 'In the demo, nothing is sent. Messages go to the Notifications page.' },
];

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
}
