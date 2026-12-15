// One officer's record (TRN-34): profile, skills matrix, allowance, qualifications, training, duties.
import { state, today, officer, officerName, persona } from '../store.js';
import { html, badge, fmtDate, money, table, empty, ph } from '../util.js';
import { can, canSee } from '../access.js';
import { qual, course, session, awardsOf, probationerOf, currentStage, lineManagerOf, isProbationer } from '../model.js';
import { awardStatus } from '../engine/quals.js';
import { ATTENDANCE } from '../actions.js';
import { officerLink, qualBadge, certBadge, dutiesStrip, skillsMatrix, allowancePanel } from './parts.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  const p = persona();
  const id = route.name === 'me' ? p.officerId : route.params[0];
  const o = officer(id);
  if (!o) {
    root.innerHTML = String(html`<h1>Not found</h1>`);
    return;
  }
  if (!canSee(state, p, id, today())) {
    root.innerHTML = String(html`<h1>No access</h1><div class="alert alert-warn"><div>Your role (${p.role}) can see only your own records${p.role === 'tutor' || p.role === 'supervisor' ? ' and those of officers you are responsible for' : ''} (TRN-97).</div></div>`);
    return;
  }
  const self = id === p.officerId;
  const civhr = p.role === 'civhr';
  const staff = ['trainingManager', 'trainingTeam', 'admin'].includes(p.role);
  const prob = probationerOf(id);
  const lm = lineManagerOf(id);
  const warn = Number(state.settings.qualifications.expiryWarningDays);

  // Qualifications, newest award per qualification first; older awards in history
  const awards = awardsOf(id).sort((a, b) => (a.awardDate < b.awardDate ? 1 : -1));
  const latest = new Map();
  for (const a of awards) if (!latest.has(a.qualId) && a.approval !== 'rejected') latest.set(a.qualId, a);
  const current = [...latest.values()];

  const enrols = state.enrolments.filter((e) => e.officerId === id).map((e) => ({ e, s: session(e.sessionId) })).sort((a, b) => (a.s.start < b.s.start ? 1 : -1));
  const hours = enrols.reduce((n, x) => n + (Number(x.e.hours) || 0), 0);

  const qualRows = current.map((a) => {
    const st = awardStatus(a, today(), warn);
    const q = qual(a.qualId);
    const acts = [];
    if (self && (a.certificate?.status === 'missing' || a.certificate?.status === 'rejected')) acts.push(html`<button class="btn btn-sm" data-act="upload-cert" data-award="${a.id}">Upload certificate</button>`);
    if (can(p, 'verifyCertificates') && a.certificate?.status === 'pending') acts.push(html`<button class="btn btn-sm" data-act="verify-cert" data-award="${a.id}">Verify certificate</button>`);
    if (can(p, 'approveQualifications') && a.approval === 'pending') acts.push(html`<button class="btn btn-sm btn-primary" data-act="decide-award" data-award="${a.id}">Approve…</button>`);
    if (can(p, 'approveQualifications') && ['valid', 'expiring'].includes(st)) acts.push(html`<button class="btn btn-sm" data-act="award-event" data-type="suspended" data-award="${a.id}">Suspend</button> <button class="btn btn-sm" data-act="award-event" data-type="withdrawn" data-award="${a.id}">Withdraw</button>`);
    if (can(p, 'approveQualifications') && st === 'suspended') acts.push(html`<button class="btn btn-sm" data-act="award-event" data-type="reinstated" data-award="${a.id}">Reinstate</button>`);
    return [html`<strong>${q.name}</strong>${q.isAR ? html` ${badge('External process', 'neutral')}` : ''}<div class="small muted">${q.category}${q.renewal ? ` · ${q.renewal}` : ''}</div>`, fmtDate(a.awardDate), a.expiryDate ? fmtDate(a.expiryDate) : html`<span class="muted">No expiry</span>`, qualBadge(st), civhr ? '' : certBadge(a.certificate), civhr ? '' : acts];
  });

  const history = [];
  for (const a of awards) {
    const q = qual(a.qualId);
    history.push({ date: a.awardDate, text: `${q.name}: ${a.approval === 'pending' ? 'recorded, awaiting approval' : a.approval === 'rejected' ? 'rejected' : awards.some((b) => b.qualId === a.qualId && b.awardDate < a.awardDate) ? 'renewed' : 'awarded'}${a.legacyId ? ` (migrated ${a.legacyId})` : ''}` });
    if (a.expiryDate && a.expiryDate < today() && !awards.some((b) => b.qualId === a.qualId && b.awardDate > a.awardDate && b.awardDate <= addOne(a.expiryDate))) history.push({ date: a.expiryDate, text: `${q.name}: expired` });
    for (const ev of a.events || []) history.push({ date: ev.date, text: `${q.name}: ${ev.type}${ev.note ? ` (${ev.note})` : ''}` });
  }
  for (const d of state.decisions.filter((x) => x.officerId === id)) history.push({ date: d.effectiveDate, text: `Skills level ${d.fromLevel} → ${d.toLevel} approved by ${officerName(d.approvedBy)}` });
  history.sort((a, b) => (a.date < b.date ? 1 : -1));

  const evalDue = enrols.filter(({ e, s }) => self && e.status === 'completed' && !e.evaluated && course(s.courseId).requiresEvaluation && !state.evaluations.some((v) => v.enrolmentId === e.id) && s.end > addMonthsBack());

  root.innerHTML = String(html`
    <div class="page-head">
      <div>
        ${self ? '' : html`<div class="crumbs"><a href="#/officers">Officers</a> ›</div>`}
        <h1>${officerName(id)}${self ? ' (you)' : ''}</h1>
        <div class="muted">${o.staffNo} · ${o.team} · ${o.tacos} TACOS ${ph('eligibility.eligibleTacos')} · Joined ${fmtDate(o.startDate)}${lm ? html` · Line manager ${officerLink(lm.id)}` : ''}</div>
        <div class="row" style="margin-top:6px">
          ${o.status !== 'Active' ? badge(o.status, 'bad') : ''}
          ${o.civilian ? badge('Civilian staff', 'neutral') : prob && !prob.outcome ? html`${badge('Status: Probationer', 'info')} <a href="#/pdp/${id}">${currentStage(prob)?.name} stage · open PDP</a>` : o.probationCompleted ? html`${badge('Status: Substantive', 'ok')} <span class="small muted">probation completed ${fmtDate(o.probationCompleted)}</span>` : badge('Status: Probationer', 'info')}
          ${o.onboardedAt ? badge(`Onboarded ${fmtDate(o.onboardedAt)}`, 'neutral') : ''}
        </div>
      </div>
      <div class="actions">
        ${!civhr ? html`<button class="btn" data-act="print" data-officer="${id}">Printable history</button>` : ''}
        ${can(p, 'approveQualifications') || can(p, 'verifyCertificates') ? html`<button class="btn" data-act="manual-award" data-officer="${id}">Record qualification</button>` : ''}
      </div>
    </div>

    ${evalDue.length ? html`<div class="alert alert-info"><div><strong>Evaluation needed.</strong> ${evalDue.map(({ e, s }) => html`${course(s.courseId).name} <button class="btn btn-sm" data-act="evaluate" data-enrolment="${e.id}">Evaluate now</button> `)}</div></div>` : ''}

    <div class="grid">
      ${!o.civilian
        ? html`<section class="card" aria-labelledby="h-skills"><h2 id="h-skills">Skills matrix</h2>${skillsMatrix(id, { actions: !civhr })}</section>`
        : ''}
      <section class="card" aria-labelledby="h-allow"><h2 id="h-allow">Skills allowance</h2>${allowancePanel(id)}</section>
      ${civhr
        ? ''
        : html`
      <section class="card" aria-labelledby="h-quals"><h2 id="h-quals">Qualifications</h2>
        ${table(['Qualification', 'Awarded', 'Expires', 'Status', 'Certificate', ''], qualRows)}
        <details class="section"><summary>Qualification history (${history.length})</summary>
          <ul class="timeline section">${history.map((h) => html`<li><span class="muted small">${fmtDate(h.date)}</span> ${h.text}</li>`)}</ul>
        </details>
      </section>
      <section class="card" aria-labelledby="h-train"><h2 id="h-train">Training <span class="muted small">${hours} hours recorded</span></h2>
        ${table(
          ['Course', 'Dates', 'Provider', 'Outcome', 'Hours', ''],
          enrols.map(({ e, s }) => {
            const c = course(s.courseId);
            const tone = { completed: 'ok', attended: 'ok', booked: 'info', failed: 'bad', 'did-not-attend': 'bad', cancelled: 'neutral' }[e.status];
            return [
              html`<a href="#/session/${s.id}">${c.name}</a>${s.status === 'cancelled' ? html` ${badge('Session cancelled', 'neutral')}` : ''}`,
              html`<span class="nowrap">${fmtDate(s.start)}${s.end !== s.start ? ` – ${fmtDate(s.end)}` : ''}</span>`,
              html`${c.provider}<div class="small muted">${c.delivery} · ${c.method}</div>`,
              badge(ATTENDANCE[e.status], tone),
              e.hours || '',
              e.status === 'booked' && (self || can(p, 'manageSessions')) ? html`<button class="btn btn-sm" data-act="cancel-enrolment" data-enrolment="${e.id}">Cancel</button>` : '',
            ];
          }),
        )}
      </section>
      <section class="card" aria-labelledby="h-duties"><h2 id="h-duties">Duties: next 14 days</h2>${dutiesStrip(id)}</section>`}
    </div>
  `);
  bindCommon(root);
}

function addOne(d) {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}
function addMonthsBack() {
  const t = new Date(today() + 'T00:00:00Z');
  t.setUTCMonth(t.getUTCMonth() - 6);
  return t.toISOString().slice(0, 10);
}
export { isProbationer, money, empty };
