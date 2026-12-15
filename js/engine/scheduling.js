// Course sessions, enrolment, prerequisites and duty clashes (TRN-76 to 83, TRN-08/09).
// Duties come from a repeating rota pattern plus any recorded duty entries
// (sickness, leave, training) - the same model as the Duty Planning demo.
import { diffDays, eachDay, addDays, overlaps } from './dates.js';
import { holds } from './quals.js';

export const DUTY_CODES = {
  E: { label: 'Early', tone: 'duty' },
  L: { label: 'Late', tone: 'duty' },
  N: { label: 'Night', tone: 'night' },
  RD: { label: 'Rest day', tone: 'rest' },
  AL: { label: 'Annual leave', tone: 'leave' },
  SICK: { label: 'Sickness', tone: 'sick', private: true },
  TRG: { label: 'Training', tone: 'training' },
  D: { label: 'Day duty', tone: 'duty' },
};

export function rotaCode(officer, date, pattern, anchor) {
  if (officer.rota === 'days') {
    const wd = new Date(date + 'T00:00:00Z').getUTCDay();
    return wd === 0 || wd === 6 ? 'RD' : 'D';
  }
  const n = pattern.length;
  const i = (((diffDays(anchor, date) + (officer.rotaOffset || 0)) % n) + n) % n;
  return pattern[i];
}

/** The duty for an officer on a date: a recorded entry wins over the rota. */
export function dutyOn(officer, date, { pattern, anchor, duties }) {
  const rec = duties.find((d) => d.officerId === officer.id && d.date === date);
  return rec ? { code: rec.code, source: rec.source || 'recorded', ref: rec.ref } : { code: rotaCode(officer, date, pattern, anchor), source: 'rota' };
}

export function sessionDays(session) {
  return [...eachDay(session.start, session.end)];
}

export function placesLeft(session, enrolments) {
  const taken = enrolments.filter((e) => e.sessionId === session.id && ['booked', 'attended', 'completed'].includes(e.status)).length;
  return Math.max(0, Number(session.capacity) - taken);
}

/** TRN-79: prerequisites the officer does not hold on the session start date. */
export function missingPrerequisites(course, awards, date) {
  return (course.prerequisites || []).filter((q) => !holds(awards, q, date));
}

/**
 * TRN-82: clashes between a session and the officer's duties and other training.
 * Returns [{ date, level: 'block'|'warn'|'info', text }].
 */
export function clashes({ officer, session, sessions, enrolments, dutyCtx, rules }) {
  const out = [];
  const other = enrolments
    .filter((e) => e.officerId === officer.id && e.sessionId !== session.id && e.status === 'booked')
    .map((e) => sessions.find((s) => s.id === e.sessionId))
    .filter((s) => s && s.status !== 'cancelled' && overlaps(s.start, s.end, session.start, session.end));
  for (const s of other) out.push({ date: s.start, level: 'block', text: `Already booked on another course session (${s.label || s.id}) on these dates` });
  for (const d of sessionDays(session)) {
    const duty = dutyOn(officer, d, dutyCtx);
    if (duty.source === 'training' && other.length) continue;
    if (duty.code === 'AL') out.push({ date: d, level: 'block', text: 'Annual leave booked' });
    else if (duty.code === 'SICK') out.push({ date: d, level: 'block', text: 'Recorded as unavailable' });
    else if (duty.code === 'RD' && rules.restDayRule !== 'allow') out.push({ date: d, level: rules.restDayRule, text: 'Rest day: it would need to be moved' });
    else if (duty.code === 'N') out.push({ date: d, level: 'warn', text: 'Rostered night shift: it would be replaced by training' });
    else if (duty.code !== 'TRG') out.push({ date: d, level: 'info', text: `${DUTY_CODES[duty.code]?.label || duty.code} duty would be replaced by training` });
    const before = dutyOn(officer, addDays(d, -1), dutyCtx);
    if (before.code === 'N' && rules.nightBeforeRule !== 'allow') out.push({ date: d, level: rules.nightBeforeRule, text: 'Comes straight after a night shift' });
  }
  return out;
}

/** TRN-09: the duty entries a confirmed booking creates. */
export function trainingDuties(session, officerId, ref) {
  return sessionDays(session).map((date) => ({ officerId, date, code: 'TRG', source: 'training', ref }));
}
