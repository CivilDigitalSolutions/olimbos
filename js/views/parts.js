// Pieces shared by several screens.
import { state, today, officerName, officer, persona } from '../store.js';
import { html, badge, fmtDate, fmtMonth, money, ph, phList } from '../util.js';
import { STATUS_LABEL, STATUS_TONE } from '../engine/quals.js';
import { levelName } from '../engine/skills.js';
import { addDays, eachDay } from '../engine/dates.js';
import { DUTY_CODES, dutyOn } from '../engine/scheduling.js';
import { qual, dutyCtx, allowanceOf, skillsOf } from '../model.js';
import { can } from '../access.js';

export function officerLink(id, { plain = false } = {}) {
  if (!id) return '';
  const o = officer(id);
  if (!o) return '(unknown)';
  if (plain) return officerName(id);
  return html`<a href="#/officer/${id}">${officerName(id)}</a>`;
}

export function qualBadge(status) {
  return badge(STATUS_LABEL[status] || status, STATUS_TONE[status] || 'neutral');
}

export const ALLOWANCE_STATE = {
  paid: ['Being paid', 'ok'],
  capped: ['Cap reached', 'warn'],
  'at-risk': ['At risk', 'warn'],
  suspended: ['Suspended', 'warn'],
  acting: ['Paused: acting up', 'info'],
  removed: ['Removed', 'bad'],
  ineligible: ['Not eligible', 'neutral'],
  none: ['No allowance', 'neutral'],
  na: ['Not applicable', 'neutral'],
};

export function allowanceBadge(st) {
  const [label, tone] = ALLOWANCE_STATE[st] || [st, 'neutral'];
  return badge(label, tone);
}

export function certBadge(cert) {
  const s = cert?.status || 'missing';
  const map = { verified: ['Certificate verified', 'ok'], pending: ['Certificate to verify', 'info'], rejected: ['Certificate rejected', 'bad'], missing: ['No certificate', 'warn'] };
  return badge(...map[s]);
}

/** 14 days of duties from the rota plus recorded entries (TRN-08, TRN-38). */
export function dutiesStrip(officerId, from = today(), days = 14) {
  const o = officer(officerId);
  const ctx = dutyCtx();
  const p = persona();
  const self = p.officerId === officerId || ['trainingManager', 'trainingTeam', 'admin', 'supervisor'].includes(p.role);
  const list = [...eachDay(from, addDays(from, days - 1))];
  return html`<div class="duties" role="list" aria-label="Duties for the next ${days} days">
    ${list.map((d) => {
      const duty = dutyOn(o, d, ctx);
      let code = duty.code;
      // private codes (e.g. sickness) show as "unavailable" to colleagues, as in Duty Planning
      if (DUTY_CODES[code]?.private && !self) code = 'U';
      const info = DUTY_CODES[code] || { label: 'Unavailable', tone: 'sick' };
      const wd = new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
      return html`<div role="listitem" class="duty t-${info.tone} ${d === today() ? 'today' : ''}" title="${fmtDate(d)}: ${info.label}${duty.source === 'training' ? ' (from a training booking)' : ''}"><span>${wd} ${Number(d.slice(8))}</span><b>${code}</b></div>`;
    })}
  </div>
  <p class="hint">E early · L late · N night · RD rest day · AL leave · TRG training. Rota pattern ${phList('rota')} plus entries from Duty Planning. Training bookings are written back as TRG duties for timesheets (simulated).</p>`;
}

/** Skills matrix for one officer (TRN-22, 23, 87, 88, 90). */
export function skillsMatrix(officerId, { actions = true } = {}) {
  const sk = skillsOf(officerId);
  if (!sk) return html`<p class="muted">No skills framework applies to this rank.</p>`;
  const qn = (id) => qual(id)?.name || id;
  return html`
    <p>Framework: <strong>${sk.framework.name}</strong> ${phList('frameworks')} · Current: <strong>${levelName(sk.framework, sk.current)}</strong>
      ${sk.readyForProgression ? badge(`Meets ${levelName(sk.framework, sk.eligible)}: awaiting approval`, 'info') : ''}
      ${sk.lapsed.length ? badge('Requirements no longer met', 'bad') : ''}
      ${actions && sk.readyForProgression && can(persona(), 'approveLevels') ? html`<button class="btn btn-sm btn-primary" data-act="approve-level" data-officer="${officerId}" data-level="${sk.eligible}">Approve Level ${sk.eligible}</button>` : ''}
    </p>
    ${sk.lapsed.length
      ? html`<div class="alert alert-bad"><div><strong>Skills matrix impact (TRN-90).</strong> ${sk.lapsed.map((l) => html`Level ${l.level.n} needs: ${l.rules.filter((r) => !r.met).map((r) => `${r.rule.label} (missing ${r.missing.map(qn).join(' or ')})`).join('; ')}. `)} The allowance is removed after ${state.settings.allowance.removalAfterDays} continuous days ${ph('allowance.removalAfterDays')}.</div></div>`
      : ''}
    <div class="levels">
      ${sk.levels.map((l) => {
        const held = l.level.n <= sk.current;
        const isNext = l.level.n === sk.current + 1;
        return html`<div class="level ${held ? (l.met ? 'held' : 'lapsed') : ''} ${isNext ? 'next' : ''}">
          <h3><span>Level ${l.level.n} · ${l.level.name}</span>${held ? badge(l.met ? 'Held' : 'Lapsed', l.met ? 'ok' : 'bad') : isNext ? badge('Next', 'info') : ''}</h3>
          ${l.rules.map(
            (r) => html`<div class="rule"><div>${r.met ? '✓' : '○'} ${r.rule.label}: ${r.have.length} of ${r.rule.min} needed</div>
              <div class="qchips">${r.rule.qualIds.map((q) => html`<span class="qchip ${r.have.includes(q) ? 'have' : ''}">${qn(q)}</span>`)}</div></div>`,
          )}
          <div class="small muted">Allowance at this level: ${money(l.level.annualRate, 0)} a year ${ph('list:frameworks')}</div>
        </div>`;
      })}
    </div>`;
}

/** Monthly allowance table and explanation (TRN-28 to 32). */
export function allowancePanel(officerId) {
  const r = allowanceOf(officerId);
  const s = state.settings.allowance;
  const o = officer(officerId);
  if (r.status.state === 'na') return html`<p class="muted">${r.status.reason}</p>`;
  const restorable = r.status.state === 'removed' && s.restoreNeedsApproval && can(persona(), 'restoreAllowance');
  return html`
    <div class="row between">
      <div>${allowanceBadge(r.status.state)} <span class="muted">${r.status.reason}</span></div>
      ${restorable ? html`<button class="btn btn-sm btn-primary" data-act="restore" data-officer="${officerId}">Restore allowance</button>` : ''}
    </div>
    <div class="grid grid-4 section">
      <div class="stat"><div class="label">Annual rate now</div><div class="value">${money(r.annualNow || 0, 0)}</div><div class="sub">${s.basis === 'level' ? 'by skills level' : 'sum of qualifications'} ${ph('allowance.basis')}</div></div>
      <div class="stat"><div class="label">This month</div><div class="value">${money(r.months.find((m) => m.month === today().slice(0, 7))?.amount || 0)}</div><div class="sub">pro-rata ${ph('allowance.proRata')}</div></div>
      <div class="stat"><div class="label">${s.capPeriod === 'lifetime' ? 'Total to date' : 'Financial year to date'}</div><div class="value">${money(r.months.at(-1)?.periodToDate || 0)}</div><div class="sub">cap ${money(s.capAmount, 0)} ${ph('allowance.capAmount')}</div></div>
      <div class="stat"><div class="label">Eligibility</div><div class="value" style="font-size:1rem">${r.gate.tacosOk ? 'TACOS ✓' : `${o.tacos} TACOS ✗`}</div><div class="sub">${o.probationCompleted ? `Probation completed ${fmtDate(o.probationCompleted)}` : 'In probation'} ${ph('eligibility.eligibleTacos')}</div></div>
    </div>
    <div class="table-wrap section"><table class="tbl calc">
      <thead><tr><th scope="col">Month</th><th scope="col" class="num">Full month rate</th><th scope="col" class="num">Days paid</th><th scope="col">Adjustments</th><th scope="col" class="num">Amount</th><th scope="col" class="num">To date</th></tr></thead>
      <tbody>${r.months.map(
        (m) => html`<tr><td>${fmtMonth(m.month)}</td><td class="num">${money(m.fullMonthly)}</td><td class="num">${m.paidDays} / ${m.days}</td>
          <td class="small">${[
            m.probationDays ? `${m.probationDays} days before eligibility` : '',
            m.suspendedDays ? `${m.suspendedDays} days suspended (sickness)` : '',
            m.removedDays ? `${m.removedDays} days removed` : '',
            m.lapsedDays ? `${m.lapsedDays} days with level requirements not met` : '',
            m.cappedDays ? `cap reached` : '',
            m.actingDays ? `${m.actingDays} days paused while acting up` : '',
          ]
            .filter(Boolean)
            .join(' · ')}</td>
          <td class="num"><strong>${money(m.amount)}</strong></td><td class="num">${money(m.periodToDate)}</td></tr>`,
      )}</tbody>
    </table></div>
    <details class="section"><summary>How this is worked out</summary>
      <ul class="small">
        <li>Only officers on ${state.settings.eligibility.eligibleTacos === 'New' ? 'New TACOS' : 'Old or New TACOS'} ${ph('eligibility.eligibleTacos')} who have formally completed probation receive it (TRN-01, TRN-02).</li>
        <li>Paid on ${s.basis === 'level' ? 'the approved skills level, at that level’s annual rate' : 'each approved, in-date qualification’s annual value'} ${ph('allowance.basis')}. A full month is one twelfth of the annual amount.</li>
        <li>New qualifications, levels and probation completion are pro-rated: ${{ nextMonth: 'paid from the 1st of the following month', monthStart: 'the whole month of completion is paid', daily: 'paid from the day of completion' }[s.proRata]} ${ph('allowance.proRata')}.</li>
        <li>Suspended after ${s.sicknessGraceDays} days of continuous sickness ${ph('allowance.sicknessGraceDays')}; sickness comes from the duty record (Duty Planning).</li>
        <li>Removed after more than ${s.removalAfterDays} continuous days ineligible ${ph('allowance.removalAfterDays')}; ${s.restoreNeedsApproval ? 'a Training Manager restores it' : 'it restarts automatically when eligible again'} ${ph('allowance.restoreNeedsApproval')}.</li>
        <li>Capped at ${money(s.capAmount, 0)} per ${s.capPeriod === 'lifetime' ? 'officer in total' : 'financial year'} ${ph('allowance.capAmount')}.</li>
      </ul>
    </details>`;
}
