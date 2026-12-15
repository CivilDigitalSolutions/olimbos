// Qualification lifecycle: awarded -> (renewed | suspended | reinstated | withdrawn | expired).
// An award only counts once it is approved (TRN-25).
import { diffDays } from './dates.js';

export function awardStatus(award, date, warningDays = 60) {
  if (award.approval === 'pending') return 'pending';
  if (award.approval === 'rejected') return 'rejected';
  if (date < award.awardDate) return 'future';
  const events = (award.events || []).filter((e) => e.date <= date).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (events.some((e) => e.type === 'withdrawn')) return 'withdrawn';
  const lastSusp = events.filter((e) => e.type === 'suspended' || e.type === 'reinstated').at(-1);
  if (lastSusp?.type === 'suspended') return 'suspended';
  if (award.expiryDate && date > award.expiryDate) return 'expired';
  if (award.expiryDate && diffDays(date, award.expiryDate) <= warningDays) return 'expiring';
  return 'valid';
}

export function isValid(award, date) {
  const s = awardStatus(award, date, -1);
  return s === 'valid' || s === 'expiring';
}

/** Does the officer hold this qualification on this date? */
export function holds(awards, qualId, date) {
  return awards.some((a) => a.qualId === qualId && isValid(a, date));
}

/** Qualification ids held on a date. */
export function heldSet(awards, date) {
  return new Set(awards.filter((a) => isValid(a, date)).map((a) => a.qualId));
}

/**
 * One row per qualification the officer has ever had: the latest award and its status.
 */
export function currentQualifications(awards, date, warningDays) {
  const byQual = new Map();
  for (const a of awards) {
    if (a.approval === 'rejected') continue;
    const prev = byQual.get(a.qualId);
    if (!prev || a.awardDate > prev.awardDate) byQual.set(a.qualId, a);
  }
  return [...byQual.values()].map((a) => ({ award: a, status: awardStatus(a, date, warningDays) }));
}

/** Date an award stopped counting, if it has, for messages. */
export function endedOn(award, date) {
  const w = (award.events || []).find((e) => e.type === 'withdrawn' && e.date <= date);
  if (w) return w.date;
  if (award.expiryDate && award.expiryDate < date) return award.expiryDate;
  const s = (award.events || []).filter((e) => (e.type === 'suspended' || e.type === 'reinstated') && e.date <= date).at(-1);
  return s?.type === 'suspended' ? s.date : null;
}

export const STATUS_LABEL = {
  valid: 'Valid',
  expiring: 'Expiring soon',
  expired: 'Expired',
  suspended: 'Suspended',
  withdrawn: 'Withdrawn',
  pending: 'Awaiting approval',
  rejected: 'Rejected',
  future: 'Not yet effective',
};

export const STATUS_TONE = {
  valid: 'ok',
  expiring: 'warn',
  expired: 'bad',
  suspended: 'warn',
  withdrawn: 'bad',
  pending: 'info',
  rejected: 'bad',
  future: 'info',
};
