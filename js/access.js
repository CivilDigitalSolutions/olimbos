// Role-based and record-level access (TRN-37, TRN-97, TRN-98).
import { assignedOn } from './engine/pdp.js';

const ALL = ['trainingManager', 'trainingTeam', 'admin'];

const ACTIONS = {
  // records
  viewAllOfficers: [...ALL, 'civhr'],
  viewPdp: ['probationer', 'tutor', 'supervisor', ...ALL],
  viewAllowances: ['officer', 'probationer', 'tutor', 'supervisor', 'trainingManager', 'trainingTeam', 'civhr', 'admin'],
  exportAllowances: ['trainingManager', 'civhr', 'admin'],
  // courses
  manageCourses: ['trainingManager', 'trainingTeam', 'admin'],
  manageSessions: ['trainingManager', 'trainingTeam'],
  recordAttendance: ['trainingManager', 'trainingTeam'],
  verifyCertificates: ['trainingManager', 'trainingTeam'],
  // formal decisions (TRN-98)
  approveQualifications: ['trainingManager'],
  approveLevels: ['trainingManager'],
  restoreAllowance: ['trainingManager'],
  approveStages: ['trainingManager'],
  recordProbationOutcome: ['trainingManager'],
  approveExtensions: ['trainingManager'],
  recordBoardDecisions: ['trainingManager'],
  referToBoard: ['supervisor', 'trainingManager', 'trainingTeam'],
  manageBudget: ['trainingManager'],
  // people (placeholders: in production these may sit with HR / Workforce Planning)
  manageActing: ['trainingManager', 'admin'],
  confirmStaffProbation: ['trainingManager', 'trainingTeam', 'supervisor'], // TM, or the person's own line manager
  // PDP
  manageIntakes: ['trainingManager', 'trainingTeam'],
  assessEvidence: ['tutor', 'supervisor', 'trainingTeam'],
  signOffCompetence: ['tutor', 'supervisor'],
  submitEvidence: ['probationer'],
  manageActionPlans: ['tutor', 'supervisor', 'trainingTeam', 'trainingManager'],
  manageExams: ['trainingManager', 'trainingTeam'],
  // admin
  editSettings: ['trainingManager', 'admin'],
  onboard: ['trainingManager', 'trainingTeam', 'admin'],
  viewAudit: ['trainingManager', 'admin'],
  viewBudget: ['trainingManager', 'trainingTeam', 'admin'],
  viewReports: ['trainingManager', 'trainingTeam', 'supervisor', 'admin'],
};

export function can(persona, action) {
  return (ACTIONS[action] || []).includes(persona.role);
}

/** Which officers' records this persona may see. */
export function visibleOfficerIds(state, persona, today) {
  const role = persona.role;
  const me = persona.officerId;
  if (ALL.includes(role) || role === 'civhr') return new Set(state.officers.filter((o) => !o.civilian || role !== 'civhr').map((o) => o.id));
  const ids = new Set([me]);
  if (role === 'tutor' || role === 'supervisor') {
    for (const p of state.probationers) {
      const t = assignedOn(p.assignments, 'tutor', today);
      const s = assignedOn(p.assignments, 'supervisor', today);
      if (t?.officerId === me || s?.officerId === me) ids.add(p.officerId);
    }
  }
  if (role === 'supervisor') for (const o of state.officers) if (o.lineManagerId === me) ids.add(o.id);
  return ids;
}

export function canSee(state, persona, officerId, today) {
  return visibleOfficerIds(state, persona, today).has(officerId);
}

/** Is this persona an assigned tutor or supervisor for the probationer today? */
export function isAssessorFor(state, persona, officerId, today) {
  if (persona.role === 'trainingTeam' || persona.role === 'trainingManager') return true;
  const p = state.probationers.find((x) => x.officerId === officerId);
  if (!p) return false;
  const t = assignedOn(p.assignments, 'tutor', today);
  const s = assignedOn(p.assignments, 'supervisor', today);
  return t?.officerId === persona.officerId || s?.officerId === persona.officerId;
}
