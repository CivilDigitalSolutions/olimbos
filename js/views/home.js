// Home: a dashboard for each role (TRN-34, TRN-35, TRN-102).
import { state, today, persona, officer, officerName, me } from '../store.js';
import { html, badge, fmtDate, money, empty } from '../util.js';
import { ROLES } from '../seed.js';
import { visibleOfficerIds, can, isAssessorFor } from '../access.js';
import { allowanceOf, qualsOf, skillsOf, qual, course, session, task, probationerOf, currentStage, serviceStatus, staffProbationEnd, actingNeedsReview, actingEnd } from '../model.js';
import { reviewOverdue, assignedOn } from '../engine/pdp.js';
import { failureExceptions } from '../engine/exams.js';
import { budgetPosition } from '../engine/budget.js';
import { fyStart, diffDays } from '../engine/dates.js';
import { officerLink, qualBadge, allowanceBadge } from './parts.js';
import { bindCommon } from './handlers.js';

const stat = (label, value, href, tone = '', sub = '') => html`<a class="stat ${tone ? `tone-${tone}` : ''}" href="${href}"><div class="label">${label}</div><div class="value">${value}</div>${sub ? html`<div class="sub">${sub}</div>` : ''}</a>`;

export function render(root) {
  const p = persona();
  const t = today();
  const role = p.role;
  const mine = myTasks(p, t);
  let body;
  if (['trainingManager', 'trainingTeam', 'admin'].includes(role)) body = managementDashboard(p, t);
  else if (role === 'civhr') body = civhrDashboard(t);
  else body = personalDashboard(p, t);

  root.innerHTML = String(html`
    <div class="page-head">
      <div><h1>${greeting()}, ${me().name.split(' ')[0]}</h1><div class="muted">${ROLES[role]} · ${fmtDate(t)}</div></div>
      <div class="actions"><a class="btn" href="#/settings/users">Switch role</a></div>
    </div>
    ${mine.length
      ? html`<section class="card" aria-labelledby="h-todo" style="margin-bottom:14px"><h2 id="h-todo">For you to do <span class="badge badge-info">${mine.length}</span></h2>
        <ul class="list">${mine.map((x) => html`<li><div class="grow">${x.text}</div>${x.link ? html`<a class="btn btn-sm" href="${x.link}">${x.cta || 'Open'}</a>` : x.act || ''}</li>`)}</ul></section>`
      : ''}
    ${body}
  `);
  bindCommon(root);
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** Actions waiting on this user. */
function myTasks(p, t) {
  const out = [];
  const id = p.officerId;
  // own: certificates, evaluations, evidence returned, self-assessments
  for (const a of state.awards.filter((x) => x.officerId === id && ['missing', 'rejected'].includes(x.certificate?.status))) out.push({ text: html`Upload your certificate for <strong>${qual(a.qualId).name}</strong>`, act: html`<button class="btn btn-sm" data-act="upload-cert" data-award="${a.id}">Upload</button>` });
  for (const e of state.enrolments.filter((x) => x.officerId === id && x.status === 'completed' && !x.evaluated)) {
    const s = session(e.sessionId);
    const c = course(s.courseId);
    if (c.requiresEvaluation && diffDays(s.end, t) < 60 && !state.evaluations.some((v) => v.enrolmentId === e.id)) out.push({ text: html`Evaluate <strong>${c.name}</strong>`, act: html`<button class="btn btn-sm" data-act="evaluate" data-enrolment="${e.id}">Evaluate</button>` });
  }
  if (p.role === 'probationer') {
    for (const ev of state.evidence.filter((x) => x.officerId === id && x.status === 'returned')) out.push({ text: html`Evidence returned for <strong>${task(ev.taskId).ref} ${task(ev.taskId).title}</strong>: ${ev.decisions.at(-1)?.comment}`, link: `#/pdp/${id}?task=${ev.taskId}`, cta: 'Update' });
    for (const r of state.reviews.filter((x) => x.officerId === id && x.status === 'due' && x.dueDate <= addDaysIso(t, 14))) out.push({ text: html`Complete your self-assessment for <strong>${r.period}</strong> (due ${fmtDate(r.dueDate)})${reviewOverdue(r, t) ? html` ${badge('Overdue', 'bad')}` : ''}`, link: `#/pdp/${id}?tab=reviews`, cta: 'Start' });
  }
  if (['tutor', 'supervisor'].includes(p.role)) {
    for (const ev of state.evidence.filter((x) => x.status === 'submitted' && isAssessorFor(state, p, x.officerId, t))) out.push({ text: html`Assess evidence from ${officerName(ev.officerId)}: <strong>${task(ev.taskId).ref} ${task(ev.taskId).title}</strong>`, link: `#/pdp/${ev.officerId}?task=${ev.taskId}`, cta: 'Assess' });
    for (const r of state.reviews.filter((x) => x.status === 'self' && isAssessorFor(state, p, x.officerId, t))) out.push({ text: html`Add your comments to ${officerName(r.officerId)}'s <strong>${r.period}</strong>${reviewOverdue(r, t) ? html` ${badge('Overdue', 'bad')}` : ''}`, link: `#/pdp/${r.officerId}?tab=reviews`, cta: 'Review' });
    for (const ap of state.actionPlans.filter((x) => x.status !== 'closed')) for (const a of ap.actions.filter((x) => x.owner === id && x.status !== 'done')) out.push({ text: html`Action for ${officerName(ap.officerId)}: ${a.text} (due ${fmtDate(a.deadline)})`, link: `#/pdp/${ap.officerId}?tab=plans`, cta: 'Update' });
  }
  if (p.role === 'trainingTeam') {
    for (const r of state.reviews.filter((x) => x.status === 'assessor')) out.push({ text: html`Final comments on ${officerName(r.officerId)}'s <strong>${r.period}</strong>`, link: `#/pdp/${r.officerId}?tab=reviews`, cta: 'Complete' });
  }
  // Police staff probation: the line manager (or the Training Manager) confirms it is complete
  if (can(p, 'confirmStaffProbation')) {
    for (const o of state.officers.filter((x) => x.civilian && x.status === 'Active' && serviceStatus(x) === 'probationer' && (p.role === 'trainingManager' || x.lineManagerId === id))) {
      const end = staffProbationEnd(o);
      if (end <= addDaysIso(t, 30)) out.push({ text: html`${officerName(o.id)}'s probation ${end < t ? html`ended ${fmtDate(end)} ${badge('Overdue', 'bad')}` : `ends ${fmtDate(end)}`}: confirm it is complete`, link: `#/officer/${o.id}`, cta: 'Open' });
    }
  }
  // Acting up that has gone on too long, or ends soon
  if (can(p, 'manageActing')) {
    for (const a of state.actings.filter((x) => x.from <= t && actingNeedsReview(x))) out.push({ text: html`${officerName(a.officerId)} has been acting ${a.grade} since ${fmtDate(a.from)}${actingEnd(a) ? '' : ' (open-ended)'}: review ${badge(`Over ${state.settings.actingUp.reviewAfterMonths} months`, 'warn')}`, link: `#/officer/${a.officerId}`, cta: 'Review' });
    for (const a of state.actings.filter((x) => actingEnd(x) && actingEnd(x) >= t && actingEnd(x) <= addDaysIso(t, 14))) out.push({ text: html`${officerName(a.officerId)}'s acting ${a.grade} ends ${fmtDate(actingEnd(a))}: extend or let it end`, link: `#/officer/${a.officerId}`, cta: 'Open' });
  }
  if (can(p, 'verifyCertificates')) {
    const n = state.awards.filter((a) => a.certificate?.status === 'pending').length;
    if (n) out.push({ text: html`<strong>${n}</strong> certificate${n === 1 ? '' : 's'} to verify`, link: '#/quals', cta: 'Verify' });
  }
  if (can(p, 'approveQualifications')) {
    const n = state.awards.filter((a) => a.approval === 'pending').length;
    if (n) out.push({ text: html`<strong>${n}</strong> qualification${n === 1 ? '' : 's'} waiting for approval`, link: '#/quals', cta: 'Review' });
    const ready = state.officers.filter((o) => !o.civilian && skillsOf(o.id)?.readyForProgression);
    for (const o of ready) out.push({ text: html`${officerName(o.id)} meets Level ${skillsOf(o.id).eligible}: approve the progression`, link: `#/officer/${o.id}`, cta: 'Open' });
    for (const b of state.boards.filter((x) => x.status === 'referred')) out.push({ text: html`Board referral for ${officerName(b.officerId)} needs a decision`, link: `#/pdp/${b.officerId}?tab=boards`, cta: 'Open' });
  }
  return out;
}

function addDaysIso(d, n) {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

function personalDashboard(p, t) {
  const id = p.officerId;
  const o = officer(id);
  const al = allowanceOf(id);
  const sk = skillsOf(id);
  const quals = qualsOf(id).filter((q) => ['expiring', 'expired', 'suspended'].includes(q.status));
  const upcoming = state.enrolments.filter((e) => e.officerId === id && e.status === 'booked').map((e) => session(e.sessionId)).filter((s) => s.end >= t).sort((a, b) => (a.start < b.start ? -1 : 1));
  const prob = probationerOf(id);
  const team = p.role === 'supervisor' || p.role === 'tutor' ? [...visibleOfficerIds(state, p, t)].filter((x) => x !== id) : [];
  return html`
    <div class="grid grid-4">
      ${stat('Skills level', sk ? (sk.current ? `Level ${sk.current}` : 'None yet') : '—', '#/me', '', sk?.next ? `Next: ${sk.next.level.name}` : '')}
      ${stat('Allowance this month', money(al.months.find((m) => m.month === t.slice(0, 7))?.amount || 0), '#/me', al.status.state === 'removed' ? 'bad' : '', allowanceBadge(al.status.state))}
      ${stat('Qualifications needing attention', quals.length, '#/me', quals.length ? 'warn' : 'ok')}
      ${stat('Training booked', upcoming.length, '#/me', '', upcoming[0] ? `Next: ${fmtDate(upcoming[0].start)}` : '')}
    </div>
    <div class="grid grid-2 section">
      <section class="card" aria-labelledby="h-up"><h2 id="h-up">Coming up</h2>
        ${upcoming.length ? html`<ul class="list">${upcoming.map((s) => html`<li><div class="grow"><a href="#/session/${s.id}">${course(s.courseId).name}</a><div class="small muted">${s.location}</div></div><span class="nowrap">${fmtDate(s.start)}</span></li>`)}</ul>` : empty('No training booked.')}
        <p class="section"><a href="#/courses">Browse courses</a></p>
      </section>
      <section class="card" aria-labelledby="h-exp"><h2 id="h-exp">Expiry and status</h2>
        ${quals.length ? html`<ul class="list">${quals.map((q) => html`<li><div class="grow">${qual(q.award.qualId).name}<div class="small muted">${q.award.expiryDate ? `Expires ${fmtDate(q.award.expiryDate)}` : ''}</div></div>${qualBadge(q.status)}</li>`)}</ul>` : empty('All qualifications are in date.')}
      </section>
      ${prob && !prob.outcome
        ? html`<section class="card"><h2>Probation</h2><p>Stage: <strong>${currentStage(prob).name}</strong></p><p>Tutor: ${officerLink(assignedOn(prob.assignments, 'tutor', t)?.officerId) || 'not assigned'} · Supervisor: ${officerLink(assignedOn(prob.assignments, 'supervisor', t)?.officerId)}</p><a class="btn btn-primary" href="#/pdp/${id}">Open my PDP</a></section>`
        : ''}
      ${team.length
        ? html`<section class="card" aria-labelledby="h-team"><h2 id="h-team">${p.role === 'tutor' ? 'My probationers' : 'My team'}</h2>
          <div class="table-wrap" data-officer-search="Search ${p.role === 'tutor' ? 'probationers' : 'team'}"><table class="tbl"><thead><tr><th>Officer</th><th>Status</th><th>Attention</th></tr></thead><tbody>
          ${team.map((oid) => {
            const pr = probationerOf(oid);
            const exp = qualsOf(oid).filter((q) => ['expiring', 'expired'].includes(q.status));
            const a = allowanceOf(oid);
            return html`<tr><td>${pr && !pr.outcome ? html`<a href="#/pdp/${oid}">${officerName(oid)}</a>` : officerLink(oid)}</td><td>${pr && !pr.outcome ? badge(`Probationer · ${currentStage(pr).name}`, 'info') : allowanceBadge(a.status.state)}</td>
              <td>${exp.map((q) => html`${qualBadge(q.status)} ${qual(q.award.qualId).name} `)}</td></tr>`;
          })}
          </tbody></table></div></section>`
        : ''}
    </div>
    ${o.civilian ? '' : ''}`;
}

function managementDashboard(p, t) {
  const sworn = state.officers.filter((o) => !o.civilian && o.status === 'Active');
  const expiring = [];
  const expired = [];
  for (const o of sworn)
    for (const q of qualsOf(o.id)) {
      if (q.status === 'expiring') expiring.push({ o, q });
      if (q.status === 'expired' && !q.award.renewedBy) expired.push({ o, q });
    }
  const pendingEvidence = state.evidence.filter((e) => e.status === 'submitted');
  const overdue = state.reviews.filter((r) => reviewOverdue(r, t) && !probationerOf(r.officerId)?.outcome);
  const fails = failureExceptions({ exams: state.exams, results: state.results, threshold: Number(state.settings.exams.escalateAfterFails) });
  const allowances = sworn.map((o) => ({ o, a: allowanceOf(o.id) }));
  const risk = allowances.filter((x) => ['removed', 'at-risk', 'suspended'].includes(x.a.status.state));
  const negative = state.evaluations.filter((e) => e.negative && !e.flagReviewed);
  const fy = fyStart(t, Number(state.settings.allowance.fyStartMonth) || 4);
  const bud = state.budgets.find((b) => b.fy === fy);
  const pos = budgetPosition({ allocation: bud?.allocation || 0, sessions: state.sessions, fy, fyStartMonth: Number(state.settings.allowance.fyStartMonth) || 4 });
  const pendingApprovals = state.awards.filter((a) => a.approval === 'pending').length;
  const probs = state.probationers.filter((x) => !x.outcome);

  return html`
    <div class="grid grid-4">
      ${stat('Qualifications awaiting approval', pendingApprovals, '#/quals', pendingApprovals ? 'warn' : 'ok')}
      ${stat('PDP evidence awaiting assessment', pendingEvidence.length, '#/pdp?tab=queue', pendingEvidence.length ? 'warn' : 'ok')}
      ${stat('Overdue progress reviews', overdue.length, '#/pdp', overdue.length ? 'bad' : 'ok')}
      ${stat('Repeated exam failures', fails.length, '#/exams', fails.length ? 'bad' : 'ok', `${state.settings.exams.escalateAfterFails}+ fails`)}
      ${stat('Expiring within ' + state.settings.qualifications.expiryWarningDays + ' days', expiring.length, '#/quals?tab=expiry', expiring.length ? 'warn' : 'ok')}
      ${stat('Expired qualifications', expired.length, '#/quals?tab=expiry', expired.length ? 'bad' : 'ok')}
      ${stat('Allowances removed or at risk', risk.length, '#/allowances', risk.length ? 'bad' : 'ok')}
      ${stat('Training budget remaining', money(pos.remaining, 0), '#/budget', pos.remaining < 0 ? 'bad' : '', `of ${money(pos.allocation, 0)} this financial year`)}
    </div>
    <div class="grid grid-2 section">
      <section class="card" aria-labelledby="h-risk"><h2 id="h-risk">Expiry risks</h2>
        ${expired.length + expiring.length
          ? html`<ul class="list">${[...expired, ...expiring].sort((a, b) => (a.q.award.expiryDate < b.q.award.expiryDate ? -1 : 1)).slice(0, 8).map(({ o, q }) => html`<li><div class="grow">${officerLink(o.id)} · ${qual(q.award.qualId).name}<div class="small muted">${q.status === 'expired' ? 'Expired' : 'Expires'} ${fmtDate(q.award.expiryDate)}</div></div>${qualBadge(q.status)}</li>`)}</ul>`
          : empty('Nothing expiring.')}
      </section>
      <section class="card" aria-labelledby="h-pdp"><h2 id="h-pdp">Probationers <span class="muted small">${probs.length} in programme</span></h2>
        <ul class="list">${probs.map((pr) => {
          const od = overdue.filter((r) => r.officerId === pr.officerId).length;
          const ev = pendingEvidence.filter((e) => e.officerId === pr.officerId).length;
          const f = fails.filter((x) => x.officerId === pr.officerId).length;
          return html`<li><div class="grow"><a href="#/pdp/${pr.officerId}">${officerName(pr.officerId)}</a><div class="small muted">${currentStage(pr)?.name}${pr.extensions.length ? ' · extended' : ''}</div></div>
            <div class="row">${od ? badge(`${od} review overdue`, 'bad') : ''}${ev ? badge(`${ev} evidence to assess`, 'warn') : ''}${f ? badge('Exam failures', 'bad') : ''}</div></li>`;
        })}</ul>
      </section>
      <section class="card" aria-labelledby="h-allow"><h2 id="h-allow">Allowance exceptions</h2>
        ${risk.length ? html`<ul class="list">${risk.map(({ o, a }) => html`<li><div class="grow">${officerLink(o.id)}<div class="small muted">${a.status.reason}</div></div>${allowanceBadge(a.status.state)}</li>`)}</ul>` : empty('No exceptions.')}
      </section>
      <section class="card" aria-labelledby="h-fb"><h2 id="h-fb">Negative course feedback</h2>
        ${negative.length ? html`<ul class="list">${negative.map((e) => html`<li><div class="grow"><a href="#/course/${e.courseId}">${course(e.courseId).name}</a><div class="small muted">${fmtDate(e.date)}${e.comment ? ` · “${e.comment}”` : ''}</div></div>${badge('Flagged', 'bad')}</li>`)}</ul>` : empty('No unreviewed negative feedback.')}
      </section>
    </div>`;
}

function civhrDashboard(t) {
  const sworn = state.officers.filter((o) => !o.civilian && o.status === 'Active');
  const rows = sworn.map((o) => ({ o, a: allowanceOf(o.id) }));
  const month = t.slice(0, 7);
  const total = rows.reduce((n, r) => n + (r.a.months.find((m) => m.month === month)?.amount || 0), 0);
  const paid = rows.filter((r) => ['paid', 'capped', 'at-risk'].includes(r.a.status.state));
  return html`
    <div class="alert alert-info"><div>CivHR has <strong>read-only</strong> access to allowance data (TRN-37). Training records, PDP and evidence are not visible to this role.</div></div>
    <div class="grid grid-4">
      ${stat('Officers receiving an allowance', paid.length, '#/allowances')}
      ${stat('Total this month', money(total), '#/allowances')}
      ${stat('Removed or suspended', rows.filter((r) => ['removed', 'suspended'].includes(r.a.status.state)).length, '#/allowances', 'warn')}
      ${stat('Payment export due', `${state.settings.allowance.exportDay}th`, '#/allowances', '', 'of each month')}
    </div>
    <p class="section"><a class="btn btn-primary" href="#/allowances">Open allowances and Excel export</a></p>`;
}
