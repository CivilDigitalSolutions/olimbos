// Every change the app can make. Each one is recorded in the audit trail (TRN-03).
import { state, commit, uid, today, notify, officerName, officer, persona } from './store.js';
import { course, session, qual, probationerOf, task, stage, lineManagerOf, skillsOf, intake, currentStage } from './model.js';
import { addDays, addMonths, addYears, diffDays } from './engine/dates.js';
import { trainingDuties, clashes } from './engine/scheduling.js';
import { dutyCtx, awardsOf } from './model.js';
import { reviewSchedule, expectedEnd, assignedOn } from './engine/pdp.js';
import { gradeResult, nextAttempt, failureExceptions } from './engine/exams.js';
import { isNegative } from './engine/budget.js';
import { awardStatus } from './engine/quals.js';

const by = () => persona().officerId;

// ---------------------------------------------------------------- Sessions & enrolment

export function bookingClashes(sessionId, officerId) {
  const s = session(sessionId);
  return clashes({ officer: officer(officerId), session: s, sessions: state.sessions, enrolments: state.enrolments, dutyCtx: dutyCtx(), rules: state.settings.scheduling });
}

function addTrainingDuties(s, officerId, enrolmentId) {
  for (const d of trainingDuties(s, officerId, enrolmentId)) {
    const i = state.duties.findIndex((x) => x.officerId === d.officerId && x.date === d.date);
    if (i >= 0) {
      if (state.duties[i].code === 'AL' || state.duties[i].code === 'SICK') continue;
      state.duties[i] = d;
    } else state.duties.push(d);
  }
}

function removeTrainingDuties(enrolmentId) {
  state.duties = state.duties.filter((d) => !(d.source === 'training' && d.ref === enrolmentId));
}

export function enrol(sessionId, officerIds) {
  const s = session(sessionId);
  const c = course(s.courseId);
  return commit(
    () => {
      const made = [];
      for (const oid of officerIds) {
        const existing = state.enrolments.find((e) => e.sessionId === sessionId && e.officerId === oid);
        if (existing && existing.status === 'booked') continue;
        const e = existing || { id: uid('en'), sessionId, officerId: oid, hours: 0, history: [] };
        e.status = 'booked';
        e.history.push({ date: today(), by: by(), text: existing ? 'Re-booked' : 'Booked' });
        if (!existing) state.enrolments.push(e);
        addTrainingDuties(s, oid, e.id);
        const msg = `${c.name}, ${s.start}${s.end !== s.start ? ` to ${s.end}` : ''} at ${s.location}. Your duties for these dates have been updated to Training.`;
        notify({ to: oid, subject: `Training booked: ${c.name}`, body: msg, kind: 'booking' });
        const lm = lineManagerOf(oid);
        if (lm) notify({ to: lm.id, subject: `Training booked for ${officerName(oid)}`, body: msg, kind: 'booking' });
        made.push(e);
      }
      return made;
    },
    { action: 'Officers booked on training', detail: `${c.name} (${s.label}): ${officerIds.map(officerName).join(', ')}` },
  );
}

export function cancelEnrolment(enrolmentId, reason) {
  const e = state.enrolments.find((x) => x.id === enrolmentId);
  const s = session(e.sessionId);
  const c = course(s.courseId);
  commit(
    () => {
      e.status = 'cancelled';
      e.history.push({ date: today(), by: by(), text: `Cancelled${reason ? `: ${reason}` : ''}` });
      removeTrainingDuties(e.id);
      notify({ to: e.officerId, subject: `Training cancelled: ${c.name}`, body: `Your place on ${c.name} (${s.start}) has been cancelled. ${reason || ''} Your rostered duties are restored.`, kind: 'booking' });
      const lm = lineManagerOf(e.officerId);
      if (lm) notify({ to: lm.id, subject: `Training cancelled for ${officerName(e.officerId)}`, body: `${c.name} (${s.start}). ${reason || ''}`, kind: 'booking' });
    },
    { action: 'Booking cancelled', detail: `${officerName(e.officerId)}, ${c.name}` },
  );
}

/** TRN-81 and TRN-26: attendance outcome. Completing a course raises the qualifications it grants for approval. */
export function setAttendance(enrolmentId, status, hours) {
  const e = state.enrolments.find((x) => x.id === enrolmentId);
  const s = session(e.sessionId);
  const c = course(s.courseId);
  commit(
    () => {
      e.status = status;
      e.hours = ['attended', 'completed', 'failed'].includes(status) ? Number(hours ?? c.hours) : 0;
      e.history.push({ date: today(), by: by(), text: `Attendance recorded: ${ATTENDANCE[status]}` });
      if (status === 'cancelled' || status === 'did-not-attend') removeTrainingDuties(e.id);
      if (status === 'completed') {
        for (const qid of c.grants) {
          if (state.awards.some((a) => a.officerId === e.officerId && a.qualId === qid && a.source?.enrolmentId === e.id)) continue;
          const q = qual(qid);
          state.awards.push({
            id: uid('aw'),
            officerId: e.officerId,
            qualId: qid,
            awardDate: s.end,
            expiryDate: q.validityMonths ? addDays(addMonths(s.end, q.validityMonths), -1) : null,
            source: { type: 'course', enrolmentId: e.id, sessionId: s.id },
            approval: 'pending',
            events: [],
            certificate: { name: null, status: 'missing' },
          });
          notify({ to: e.officerId, subject: `Upload your certificate: ${q.name}`, body: `You completed ${c.name}. Upload your certificate so ${q.name} can be verified and approved.`, kind: 'action' });
        }
        if (c.requiresEvaluation) notify({ to: e.officerId, subject: `Please evaluate ${c.name}`, body: 'This course needs an evaluation. It takes about two minutes.', kind: 'action' });
      }
    },
    { action: 'Attendance recorded', detail: `${officerName(e.officerId)}, ${c.name}: ${ATTENDANCE[status]}` },
  );
}

export const ATTENDANCE = {
  booked: 'Booked',
  attended: 'Attended',
  completed: 'Completed successfully',
  failed: 'Failed',
  cancelled: 'Cancelled',
  'did-not-attend': 'Did not attend',
};

export function createSession(data) {
  const c = course(data.courseId);
  return commit(
    () => {
      const s = {
        id: uid('s'),
        courseId: c.id,
        label: `${c.code}-${data.start.slice(2, 4)}${data.start.slice(5, 7)}`,
        start: data.start,
        end: data.end || data.start,
        location: data.location,
        instructor: data.instructor,
        capacity: Number(data.capacity) || 1,
        status: 'scheduled',
        estimatedCost: Number(data.estimatedCost) || 0,
        committedCost: Number(data.estimatedCost) || 0,
        actualCost: null,
        history: [{ date: today(), by: by(), text: 'Session created' }],
      };
      state.sessions.push(s);
      return s;
    },
    { action: 'Session scheduled', detail: `${c.name} ${data.start}` },
  );
}

export function rescheduleSession(sessionId, start, end, reason) {
  const s = session(sessionId);
  const c = course(s.courseId);
  commit(
    () => {
      s.history.push({ date: today(), by: by(), text: `Rescheduled from ${s.start} – ${s.end}${reason ? `: ${reason}` : ''}` });
      s.start = start;
      s.end = end || start;
      for (const e of state.enrolments.filter((x) => x.sessionId === s.id && x.status === 'booked')) {
        removeTrainingDuties(e.id);
        addTrainingDuties(s, e.officerId, e.id);
        e.history.push({ date: today(), by: by(), text: `Session moved to ${s.start}` });
        notify({ to: e.officerId, subject: `Training changed: ${c.name}`, body: `New dates: ${s.start} to ${s.end}. ${reason || ''}`, kind: 'booking' });
        const lm = lineManagerOf(e.officerId);
        if (lm) notify({ to: lm.id, subject: `Training changed for ${officerName(e.officerId)}`, body: `${c.name} now ${s.start} to ${s.end}.`, kind: 'booking' });
      }
    },
    { action: 'Session rescheduled', detail: `${s.label}: ${reason}` },
  );
}

export function cancelSession(sessionId, reason) {
  const s = session(sessionId);
  const c = course(s.courseId);
  commit(
    () => {
      s.status = 'cancelled';
      s.committedCost = 0;
      s.history.push({ date: today(), by: by(), text: `Session cancelled${reason ? `: ${reason}` : ''}` });
      for (const e of state.enrolments.filter((x) => x.sessionId === s.id && x.status === 'booked')) {
        e.status = 'cancelled';
        e.history.push({ date: today(), by: by(), text: 'Cancelled with the session' });
        removeTrainingDuties(e.id);
        notify({ to: e.officerId, subject: `Training cancelled: ${c.name}`, body: `The session on ${s.start} has been cancelled. ${reason || ''}`, kind: 'booking' });
      }
    },
    { action: 'Session cancelled', detail: `${s.label}: ${reason}` },
  );
}

export function setSessionCosts(sessionId, { estimatedCost, committedCost, actualCost }) {
  const s = session(sessionId);
  commit(
    () => {
      s.estimatedCost = Number(estimatedCost) || 0;
      s.committedCost = Number(committedCost) || 0;
      s.actualCost = actualCost === '' || actualCost == null ? null : Number(actualCost);
    },
    { action: 'Session costs updated', detail: s.label },
  );
}

export function setAllocation(fy, allocation) {
  commit(
    () => {
      const b = state.budgets.find((x) => x.fy === fy);
      if (b) b.allocation = Number(allocation);
      else state.budgets.push({ fy, allocation: Number(allocation) });
    },
    { action: 'Training budget set', detail: `${fy}: ${allocation}` },
  );
}

// ---------------------------------------------------------------- Evaluations

export function submitEvaluation(enrolmentId, answers, comment) {
  const e = state.enrolments.find((x) => x.id === enrolmentId);
  const s = session(e.sessionId);
  const c = course(s.courseId);
  const negative = isNegative(answers, state.settings.evaluation.negativeAt);
  commit(
    () => {
      state.evaluations.push({ id: uid('ev'), sessionId: s.id, courseId: c.id, officerId: state.settings.evaluation.anonymous ? null : e.officerId, enrolmentId, date: today(), answers, comment, negative, flagReviewed: false });
      e.evaluated = true;
      if (negative) {
        for (const tm of trainingManagers()) notify({ to: tm, subject: `Negative course feedback: ${c.name}`, body: `An evaluation for ${c.name} (${s.label}) included disagreement.${comment ? ` Comment: "${comment}"` : ''}`, kind: 'alert' });
      }
    },
    { action: 'Course evaluated', detail: `${c.name}${negative ? ' (negative feedback flagged)' : ''}` },
  );
  return negative;
}

export function markFeedbackReviewed(evalId) {
  commit(
    () => {
      const ev = state.evaluations.find((x) => x.id === evalId);
      ev.flagReviewed = true;
    },
    { action: 'Negative feedback reviewed', detail: evalId },
  );
}

function trainingManagers() {
  return state.personas.filter((p) => p.role === 'trainingManager').map((p) => p.officerId);
}

// ---------------------------------------------------------------- Qualifications

export function uploadCertificate(awardId, file) {
  const a = state.awards.find((x) => x.id === awardId);
  commit(
    () => {
      a.certificate = { name: file.name, size: file.size, status: 'pending', uploadedAt: today(), by: by() };
    },
    { action: 'Certificate uploaded', detail: `${officerName(a.officerId)}: ${qual(a.qualId).name} (${file.name})` },
  );
}

export function verifyCertificate(awardId, ok, note) {
  const a = state.awards.find((x) => x.id === awardId);
  commit(
    () => {
      a.certificate = { ...a.certificate, status: ok ? 'verified' : 'rejected', by: by(), at: today(), note };
      if (!ok) notify({ to: a.officerId, subject: `Certificate rejected: ${qual(a.qualId).name}`, body: note || 'Please upload a clearer copy.', kind: 'action' });
    },
    { action: ok ? 'Certificate verified' : 'Certificate rejected', detail: `${officerName(a.officerId)}: ${qual(a.qualId).name}` },
  );
}

export function decideAward(awardId, approve, note) {
  const a = state.awards.find((x) => x.id === awardId);
  const q = qual(a.qualId);
  commit(
    () => {
      a.approval = approve ? 'approved' : 'rejected';
      a.approvedBy = by();
      a.approvedAt = today();
      a.approvalNote = note;
      notify({ to: a.officerId, subject: `${q.name} ${approve ? 'approved' : 'not approved'}`, body: approve ? `${q.name} is now on your record${a.expiryDate ? ` until ${a.expiryDate}` : ''}.` : note || '', kind: 'info' });
    },
    { action: approve ? 'Qualification approved' : 'Qualification rejected', detail: `${officerName(a.officerId)}: ${q.name}` },
  );
}

export function manualAward({ officerId, qualId, awardDate, evidence, certName }) {
  const q = qual(qualId);
  commit(
    () => {
      state.awards.push({
        id: uid('aw'),
        officerId,
        qualId,
        awardDate,
        expiryDate: q.validityMonths ? addDays(addMonths(awardDate, q.validityMonths), -1) : null,
        source: { type: q.isAR ? 'external' : 'manual', evidence },
        approval: 'pending',
        events: [],
        certificate: certName ? { name: certName, status: 'pending', uploadedAt: today(), by: by() } : { name: null, status: 'missing' },
      });
    },
    { action: 'Qualification recorded for approval', detail: `${officerName(officerId)}: ${q.name}` },
  );
}

export function awardEvent(awardId, type, note) {
  const a = state.awards.find((x) => x.id === awardId);
  const q = qual(a.qualId);
  commit(
    () => {
      a.events.push({ type, date: today(), by: by(), note });
      if (type === 'withdrawn' || type === 'suspended') {
        notify({ to: a.officerId, subject: `${q.name} ${type}`, body: note || '', kind: 'alert' });
        const lm = lineManagerOf(a.officerId);
        if (lm) notify({ to: lm.id, subject: `${q.name} ${type} for ${officerName(a.officerId)}`, body: note || '', kind: 'alert' });
      }
    },
    { action: `Qualification ${type}`, detail: `${officerName(a.officerId)}: ${q.name}${note ? ` (${note})` : ''}` },
  );
}

export function approveLevel(officerId, toLevel, effectiveDate, reason) {
  const sk = skillsOf(officerId);
  commit(
    () => {
      state.decisions.push({ id: uid('ld'), seq: state.seq, officerId, frameworkId: sk.framework.id, fromLevel: sk.current, toLevel, effectiveDate, approvedBy: by(), reason });
      notify({ to: officerId, subject: `Skills level ${toLevel > sk.current ? 'progression' : 'change'} approved`, body: `Your skills level is now Level ${toLevel}, effective ${effectiveDate}.`, kind: 'info' });
    },
    { action: 'Skills level approved', detail: `${officerName(officerId)}: Level ${sk.current} → ${toLevel}` },
  );
}

export function restoreAllowance(officerId, note) {
  commit(
    () => {
      state.restorations.push({ officerId, date: today(), by: by(), note });
    },
    { action: 'Allowance restored', detail: `${officerName(officerId)}${note ? `: ${note}` : ''}` },
  );
}

// ---------------------------------------------------------------- PDP

export function createIntake({ ref, startDate, endDate }) {
  return commit(
    () => {
      const i = { id: uid('in'), ref, startDate, endDate, status: 'Active' };
      state.intakes.push(i);
      return i;
    },
    { action: 'Intake created', detail: ref },
  );
}

function addProbationer(officerId, intakeId, startDate, tutorId, supervisorId) {
  if (probationerOf(officerId)) return;
  const first = [...state.stages].sort((a, b) => a.seq - b.seq)[0];
  const p = { officerId, intakeId, startDate, stageHistory: [{ stageId: first.id, start: startDate, end: null }], assignments: [], extensions: [], outcome: null };
  if (supervisorId) p.assignments.push({ role: 'supervisor', officerId: supervisorId, from: startDate, to: null });
  if (tutorId) p.assignments.push({ role: 'tutor', officerId: tutorId, from: startDate, to: null });
  state.probationers.push(p);
  const end = expectedEnd(p, state.settings);
  for (const r of reviewSchedule(startDate, end, Number(state.settings.pdp.reviewIntervalWeeks) || 12)) {
    state.reviews.push({ id: uid('rv'), officerId, period: r.period, dueDate: r.dueDate, status: 'due', self: '', assessorComment: '', teamComment: '', history: [] });
  }
}

export function enrolInIntake(intakeId, officerIds, tutorId, supervisorId) {
  const i = intake(intakeId);
  commit(
    () => {
      for (const oid of officerIds) addProbationer(oid, intakeId, i.startDate, tutorId, supervisorId);
    },
    { action: 'Probationers enrolled in intake', detail: `${i.ref}: ${officerIds.map(officerName).join(', ')}` },
  );
}

export function assign(officerId, role, assigneeId, from, reason) {
  const p = probationerOf(officerId);
  commit(
    () => {
      const cur = assignedOn(p.assignments, role, from);
      if (cur) cur.to = addDays(from, -1);
      p.assignments.push({ role, officerId: assigneeId, from, to: null, reason });
      notify({ to: assigneeId, subject: `You are now ${role} for ${officerName(officerId)}`, body: `From ${from}.`, kind: 'info' });
    },
    { action: `${role === 'tutor' ? 'Tutor' : 'Supervisor'} assigned`, detail: `${officerName(officerId)}: ${officerName(assigneeId)} from ${from}` },
  );
}

export function submitEvidence(officerId, taskId, data, evidenceId) {
  const t = task(taskId);
  commit(
    () => {
      const version = { submittedAt: today(), activityDate: data.activityDate, description: data.description, reflection: data.reflection, competencies: data.competencies || [], attachments: data.attachments || [] };
      let ev = evidenceId && state.evidence.find((x) => x.id === evidenceId);
      if (ev) {
        version.v = ev.versions.length + 1;
        ev.versions.push(version);
        ev.status = 'submitted';
      } else {
        ev = { id: uid('evd'), officerId, taskId, status: 'submitted', versions: [{ v: 1, ...version }], decisions: [] };
        state.evidence.push(ev);
      }
      const p = probationerOf(officerId);
      const tutor = assignedOn(p.assignments, 'tutor', today());
      if (tutor) notify({ to: tutor.officerId, subject: `Evidence to assess: ${officerName(officerId)}`, body: `${t.ref} ${t.title}`, kind: 'action' });
    },
    { action: evidenceId ? 'Evidence resubmitted' : 'Evidence submitted', detail: `${officerName(officerId)}: ${t.ref}` },
  );
}

export function assessEvidence(evidenceId, decision, comment) {
  const ev = state.evidence.find((x) => x.id === evidenceId);
  const t = task(ev.taskId);
  commit(
    () => {
      ev.decisions.push({ v: ev.versions.length, decision, by: by(), date: today(), comment });
      ev.status = decision === 'accept' ? 'accepted' : decision === 'reject' ? 'rejected' : 'returned';
      notify({ to: ev.officerId, subject: `Evidence ${ev.status}: ${t.ref}`, body: comment || '', kind: decision === 'accept' ? 'info' : 'action' });
    },
    { action: `Evidence ${decision === 'accept' ? 'accepted' : decision === 'reject' ? 'rejected' : 'returned'}`, detail: `${officerName(ev.officerId)}: ${t.ref}` },
  );
}

export function signOff(officerId, taskId) {
  const t = task(taskId);
  commit(
    () => {
      state.signoffs.push({ id: uid('so'), officerId, taskId, outcome: 'competent', by: by(), date: today() });
      notify({ to: officerId, subject: `Signed off as competent: ${t.ref}`, body: t.title, kind: 'info' });
    },
    { action: 'Competence signed off', detail: `${officerName(officerId)}: ${t.ref}` },
  );
}

export function progressStage(officerId, note) {
  const p = probationerOf(officerId);
  const cur = currentStage(p);
  const next = [...state.stages].sort((a, b) => a.seq - b.seq).find((s) => s.seq > cur.seq);
  commit(
    () => {
      const h = p.stageHistory.find((x) => !x.end);
      h.end = addDays(today(), -1) < h.start ? h.start : addDays(today(), -1);
      h.outcome = 'Progressed';
      h.approvedBy = by();
      h.note = note;
      if (next) p.stageHistory.push({ stageId: next.id, start: today(), end: null });
      notify({ to: officerId, subject: `Progressed to ${next?.name || 'completion'}`, body: note || '', kind: 'info' });
    },
    { action: 'Probation stage progression approved', detail: `${officerName(officerId)}: ${cur.name} → ${next?.name || '—'}` },
  );
}

export function extendProbation(officerId, months, reason) {
  const p = probationerOf(officerId);
  commit(
    () => {
      p.extensions.push({ id: uid('x'), months: Number(months), reason, approvedBy: by(), date: today(), status: 'approved' });
      notify({ to: officerId, subject: 'Probation extended', body: `Extended by ${months} month(s). New expected end: ${expectedEnd(p, state.settings)}. ${reason}`, kind: 'alert' });
    },
    { action: 'Probation extended', detail: `${officerName(officerId)}: ${months} months – ${reason}` },
  );
}

export function concludeProbation(officerId, outcome, date, note) {
  const p = probationerOf(officerId);
  const o = officer(officerId);
  commit(
    () => {
      p.outcome = { result: outcome, date, by: by(), note };
      const h = p.stageHistory.find((x) => !x.end);
      if (h) {
        h.end = date;
        h.outcome = outcome === 'successful' ? 'Completed' : 'Unsuccessful';
        h.approvedBy = by();
      }
      if (outcome === 'successful') o.probationCompleted = date;
      else o.status = 'Left (probation unsuccessful)';
      notify({ to: officerId, subject: outcome === 'successful' ? 'Probation completed' : 'Probation outcome recorded', body: note || '', kind: 'info' });
    },
    { action: outcome === 'successful' ? 'Probation completed' : 'Probation unsuccessful', detail: `${officerName(officerId)} on ${date}` },
  );
}

export function advanceReview(reviewId, text) {
  const r = state.reviews.find((x) => x.id === reviewId);
  const p = probationerOf(r.officerId);
  commit(
    () => {
      if (r.status === 'due') {
        r.self = text;
        r.status = 'self';
        const a = assignedOn(p.assignments, 'tutor', today()) || assignedOn(p.assignments, 'supervisor', today());
        if (a) notify({ to: a.officerId, subject: `Review to complete: ${officerName(r.officerId)}`, body: `${r.period} self-assessment submitted.`, kind: 'action' });
      } else if (r.status === 'self') {
        r.assessorComment = text;
        r.assessorBy = by();
        r.status = 'assessor';
        for (const tt of state.personas.filter((x) => x.role === 'trainingTeam')) notify({ to: tt.officerId, subject: `Review for final comments: ${officerName(r.officerId)}`, body: r.period, kind: 'action' });
      } else if (r.status === 'assessor') {
        r.teamComment = text;
        r.teamBy = by();
        r.status = 'complete';
        r.completedAt = today();
        notify({ to: r.officerId, subject: `${r.period} complete`, body: 'Your progress review has been completed.', kind: 'info' });
      }
      r.history.push({ date: today(), by: by(), text: { self: 'Self-assessment submitted', assessor: 'Tutor/supervisor review added', complete: 'Completed by the Training Team' }[r.status] });
    },
    { action: 'Progress review updated', detail: `${officerName(r.officerId)}: ${r.period}` },
  );
}

export function createActionPlan(officerId, need, actions) {
  commit(
    () => {
      state.actionPlans.push({ id: uid('ap'), officerId, need, createdBy: by(), createdAt: today(), status: 'open', actions: actions.map((a) => ({ id: uid('ac'), ...a, status: 'open', updates: [] })) });
      notify({ to: officerId, subject: 'New development action plan', body: need, kind: 'action' });
    },
    { action: 'Action plan created', detail: `${officerName(officerId)}: ${need}` },
  );
}

export function updateAction(planId, actionId, status, text) {
  const ap = state.actionPlans.find((x) => x.id === planId);
  const a = ap.actions.find((x) => x.id === actionId);
  commit(
    () => {
      a.status = status;
      if (text) a.updates.push({ date: today(), by: by(), text });
      if (ap.actions.every((x) => x.status === 'done')) ap.status = 'closed';
    },
    { action: 'Action updated', detail: `${officerName(ap.officerId)}: ${a.text} → ${status}` },
  );
}

export function referToBoard(officerId, reason, evidence) {
  commit(
    () => {
      state.boards.push({ id: uid('bd'), officerId, reason, evidence, referralDate: today(), referredBy: by(), status: 'referred' });
      for (const tm of trainingManagers()) notify({ to: tm, subject: `Board referral: ${officerName(officerId)}`, body: reason, kind: 'alert' });
    },
    { action: 'Referred to probation board', detail: officerName(officerId) },
  );
}

export function decideBoard(boardId, decision, justification) {
  const b = state.boards.find((x) => x.id === boardId);
  commit(
    () => {
      Object.assign(b, { decision, justification, decidedBy: by(), decisionDate: today(), status: 'decided' });
      notify({ to: b.officerId, subject: 'Probation board decision', body: `${decision}. ${justification}`, kind: 'alert' });
    },
    { action: 'Board decision recorded', detail: `${officerName(b.officerId)}: ${decision}` },
  );
}

// ---------------------------------------------------------------- Exams

export function createExam(data) {
  return commit(
    () => {
      const ex = { id: uid('ex'), name: data.name, intakeId: data.intakeId || null, stageId: data.stageId || null, officerIds: data.officerIds || [], date: data.date, grading: data.grading, passMark: data.passMark === '' ? null : Number(data.passMark), maxScore: data.maxScore ? Number(data.maxScore) : null, contributes: !!data.contributes, resitOf: data.resitOf || null };
      state.exams.push(ex);
      const who = new Set(ex.officerIds);
      if (ex.intakeId) for (const p of state.probationers.filter((x) => x.intakeId === ex.intakeId)) who.add(p.officerId);
      for (const oid of who) notify({ to: oid, subject: `Examination scheduled: ${ex.name}`, body: `On ${ex.date}.`, kind: 'info' });
      return ex;
    },
    { action: 'Examination scheduled', detail: `${data.name} on ${data.date}` },
  );
}

export function recordResult(examId, officerId, rawScore) {
  const ex = state.exams.find((x) => x.id === examId);
  const graded = gradeResult(ex, rawScore);
  const base = ex.resitOf || ex.id;
  commit(
    () => {
      state.results.push({ id: uid('r'), examId: base, sittingId: ex.id, officerId, attempt: nextAttempt(state.results, base, officerId), ...graded, date: today(), by: by() });
      const fails = failureExceptions({ exams: state.exams, results: state.results, threshold: Number(state.settings.exams.escalateAfterFails) }).find((f) => f.officerId === officerId && f.exam.id === base);
      if (fails) for (const tm of trainingManagers()) notify({ to: tm, subject: `Repeated exam failure: ${officerName(officerId)}`, body: `${fails.exam.name}: ${fails.fails} failed attempts.`, key: `examfail:${base}:${officerId}:${fails.fails}`, kind: 'alert' });
    },
    { action: 'Examination result recorded', detail: `${officerName(officerId)}: ${ex.name} – ${graded.score} (${graded.outcome})` },
  );
}

// ---------------------------------------------------------------- Onboarding a new joiner

// Create one new joiner's records. Used by the onboarding wizard and the bulk upload.
// newIntakes: joiners in one upload who ask for a new intake with the same start date share it.
function createJoiner(d, newIntakes = new Map()) {
  const oid = uid('o');
  const civilian = d.rank === 'Staff';
  const o = {
    id: oid,
    rank: d.rank,
    name: d.name.trim(),
    staffNo: d.staffNo.trim(),
    tacos: d.tacos,
    startDate: d.startDate,
    probationCompleted: d.probation === 'completed' ? d.probationCompleted || d.startDate : null,
    ...(d.rank === 'Staff' ? { band: d.band || 'Band A' } : {}),
    lineManagerId: d.lineManagerId || null,
    team: d.team,
    rotaOffset: Math.floor(Math.random() * 10),
    rota: d.rota || 'shift',
    civilian,
    email: d.email.trim(),
    status: 'Active',
    onboardedAt: today(),
  };
  state.officers.push(o);
  if (d.probation === 'probationer' && !civilian) {
    let intakeId = d.intakeId;
    if (intakeId === 'new' && newIntakes.has(d.startDate)) intakeId = newIntakes.get(d.startDate);
    if (intakeId === 'new') {
      const i = { id: uid('in'), ref: `INT-${d.startDate.slice(0, 4)}-${String(state.intakes.length + 1).padStart(2, '0')}`, startDate: d.startDate, endDate: addDays(addYears(d.startDate, Number(state.settings.eligibility.probationYears) || 2), -1), status: 'Active' };
      state.intakes.push(i);
      intakeId = i.id;
      newIntakes.set(d.startDate, i.id);
    }
    addProbationer(oid, intakeId, d.startDate, d.tutorId, d.supervisorId);
  }
  for (const sid of d.sessions || []) {
    const s = session(sid);
    const e = { id: uid('en'), sessionId: sid, officerId: oid, status: 'booked', hours: 0, history: [{ date: today(), by: by(), text: 'Booked at onboarding' }] };
    state.enrolments.push(e);
    addTrainingDuties(s, oid, e.id);
  }
  for (const p of d.prior || []) {
    const [qualId, date] = p;
    const q = qual(qualId);
    state.awards.push({ id: uid('aw'), officerId: oid, qualId, awardDate: date, expiryDate: q.validityMonths ? addDays(addMonths(date, q.validityMonths), -1) : null, source: { type: 'manual', evidence: 'Declared at onboarding (prior learning).' }, approval: 'pending', events: [], certificate: { name: null, status: 'missing' } });
  }
  let personaId = null;
  if (d.role) {
    personaId = uid('p-');
    state.personas.push({ id: personaId, role: d.role, officerId: oid, custom: true });
  }
  notify({ to: oid, subject: `Welcome to ${state.settings.orgName}`, body: `Your training record has been set up. ${d.sessions?.length ? `You are booked on ${d.sessions.length} course session(s).` : ''}`, kind: 'info' });
  if (o.lineManagerId) notify({ to: o.lineManagerId, subject: `New joiner: ${officerName(oid)}`, body: `Starts ${o.startDate} in ${o.team}.`, kind: 'info' });
  return { officerId: oid, personaId };
}

export function onboard(d) {
  return commit(() => createJoiner(d), { action: 'New joiner onboarded', detail: `${d.rank} ${d.name} (${d.staffNo})` });
}

/** Bulk upload: every row is created in one change, with one audit entry plus one per person. */
export function onboardMany(rows, fileName) {
  return commit(
    () => {
      const newIntakes = new Map();
      return rows.map((d) => {
        const r = createJoiner(d, newIntakes);
        state.audit.unshift({ id: uid('au'), at: `${today()}T${new Date().toTimeString().slice(0, 8)}`, by: by(), role: persona().role, action: 'New joiner onboarded', detail: `${d.rank} ${d.name} (${d.staffNo}), from bulk upload` });
        return r;
      });
    },
    { action: 'Bulk upload of new joiners', detail: `${rows.length} record${rows.length === 1 ? '' : 's'} from ${fileName || 'a file'}` },
  );
}

// ------------------------------------------------------------------ People: acting up and staff probation

/** Record a period of acting up into a higher rank (officers) or band (staff). */
export function recordActing({ officerId, grade, from, to, reason }) {
  return commit(
    () => {
      const a = { id: uid('ac'), officerId, grade, from, to: to || null, reason: reason.trim(), approvedBy: by(), recordedOn: today(), endedEarly: null };
      state.actings.push(a);
      notify({ to: officerId, subject: `Acting ${grade}`, body: `You are recorded as acting ${grade} from ${from}${to ? ` to ${to}` : ' until further notice'}.`, kind: 'info' });
      const lm = officer(officerId)?.lineManagerId;
      if (lm) notify({ to: lm, subject: `${officerName(officerId)} acting ${grade}`, body: `From ${from}${to ? ` to ${to}` : ' (open-ended)'}. ${a.reason}`, kind: 'info' });
      return a;
    },
    { action: 'Acting up recorded', detail: `${officerName(officerId)}: acting ${grade} from ${from}${to ? ` to ${to}` : ', open-ended'}` },
  );
}

/** End an acting-up period on a date (the last day acting). The original planned end is kept. */
export function endActing(id, date, note) {
  commit(
    () => {
      const a = state.actings.find((x) => x.id === id);
      a.endedEarly = date;
      a.endNote = note || '';
      notify({ to: a.officerId, subject: `Acting ${a.grade} ends`, body: `Your acting ${a.grade} period ends on ${date}.`, kind: 'info' });
    },
    { action: 'Acting up ended', detail: `${officerName(state.actings.find((x) => x.id === id).officerId)}: last day ${date}` },
  );
}

/** Police staff: confirm probation is complete, making them substantive. */
export function confirmStaffProbation(officerId, date) {
  commit(
    () => {
      officer(officerId).probationCompleted = date;
      notify({ to: officerId, subject: 'Probation complete', body: `Your probation was confirmed as complete on ${date}.`, kind: 'info' });
    },
    { action: 'Staff probation confirmed', detail: `${officerName(officerId)}: substantive from ${date}` },
  );
}

export function removePersona(personaId) {
  commit(
    () => {
      state.personas = state.personas.filter((p) => p.id !== personaId);
    },
    { action: 'Demo user removed', detail: personaId },
  );
}

// ---------------------------------------------------------------- Daily checks (TRN-20, 21, 65, 75)

export function runChecks() {
  const t = today();
  const warn = Number(state.settings.qualifications.expiryWarningDays);
  let n = 0;
  commit(() => {
    for (const a of state.awards) {
      const o = officer(a.officerId);
      if (!o || o.status !== 'Active' || !a.expiryDate) continue;
      const st = awardStatus(a, t, warn);
      const q = qual(a.qualId);
      // ignore if renewed by a later award
      if (state.awards.some((b) => b !== a && b.officerId === a.officerId && b.qualId === a.qualId && b.awardDate > a.awardDate && b.approval !== 'rejected')) continue;
      if (st === 'expiring') n += notify({ to: a.officerId, subject: `${q.name} expires on ${a.expiryDate}`, body: `${diffDays(t, a.expiryDate)} days left. ${q.renewal || ''}`, key: `exp:${a.id}`, kind: 'alert' });
      if (st === 'expired') {
        n += notify({ to: a.officerId, subject: `${q.name} has expired`, body: `It expired on ${a.expiryDate}.`, key: `expd:${a.id}`, kind: 'alert' });
        if (state.settings.qualifications.notifyManagerOnExpiry && o.lineManagerId) n += notify({ to: o.lineManagerId, subject: `Expired: ${q.name} – ${officerName(o.id)}`, body: `Expired ${a.expiryDate}. Check the skills matrix and allowance impact.`, key: `expm:${a.id}`, kind: 'alert' });
      }
    }
    for (const r of state.reviews) {
      if (r.status === 'complete' || r.dueDate >= t) continue;
      const p = probationerOf(r.officerId);
      if (!p || p.outcome) continue;
      const step = { due: [r.officerId], self: [assignedOn(p.assignments, 'tutor', t)?.officerId || assignedOn(p.assignments, 'supervisor', t)?.officerId], assessor: state.personas.filter((x) => x.role === 'trainingTeam').map((x) => x.officerId) }[r.status] || [];
      for (const to of step.filter(Boolean)) n += notify({ to, subject: `Overdue: ${r.period} for ${officerName(r.officerId)}`, body: `Was due on ${r.dueDate}.`, key: `rv:${r.id}:${r.status}:${to}`, kind: 'alert' });
    }
    for (const f of failureExceptions({ exams: state.exams, results: state.results, threshold: Number(state.settings.exams.escalateAfterFails) })) {
      for (const tm of trainingManagers()) n += notify({ to: tm, subject: `Repeated exam failure: ${officerName(f.officerId)}`, body: `${f.exam.name}: ${f.fails} failed attempts.`, key: `examfail:${f.exam.id}:${f.officerId}:${f.fails}`, kind: 'alert' });
    }
  });
  return n;
}

export { stage, awardsOf };
