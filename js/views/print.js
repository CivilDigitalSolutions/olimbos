// Printable training and development history for one officer (TRN-101).
import { state, today, officer, officerName, persona } from '../store.js';
import { html, fmtDate, money, table, badge } from '../util.js';
import { canSee } from '../access.js';
import { qual, course, session, awardsOf, probationerOf, stage, skillsOf, allowanceOf, task } from '../model.js';
import { awardStatus, STATUS_LABEL } from '../engine/quals.js';
import { attemptsFor } from '../engine/exams.js';
import { levelName } from '../engine/skills.js';
import { ATTENDANCE } from '../actions.js';

export function render(root, route) {
  const id = route.params[0];
  const o = officer(id);
  const p = persona();
  if (!o || !canSee(state, p, id, today()) || p.role === 'civhr') return (root.innerHTML = '<h1>No access</h1>');
  const pr = probationerOf(id);
  const sk = skillsOf(id);
  const al = allowanceOf(id);
  const awards = awardsOf(id).sort((a, b) => (a.awardDate < b.awardDate ? 1 : -1));
  const enrols = state.enrolments.filter((e) => e.officerId === id).map((e) => ({ e, s: session(e.sessionId) })).sort((a, b) => (a.s.start < b.s.start ? 1 : -1));
  const exams = state.exams.filter((e) => !e.resitOf && (e.officerIds.includes(id) || (pr && e.intakeId === pr.intakeId)));
  root.innerHTML = String(html`
    <div class="page-head no-print"><div><a href="#/officer/${id}">‹ Back to record</a></div><div class="actions"><button class="btn btn-primary" id="print">Print or save as PDF</button></div></div>
    <article class="stack">
      <header>
        <h1>Training and development history</h1>
        <p><strong>${officerName(id)}</strong> · ${o.staffNo} · ${o.team} · ${o.tacos} TACOS · joined ${fmtDate(o.startDate)}</p>
        <p class="small muted">Produced ${fmtDate(today())} by ${officerName(p.officerId)} · ${state.settings.orgName} · DEMO, made-up data</p>
      </header>
      ${sk ? html`<section class="card"><h2>Skills matrix</h2><p>${sk.framework.name} framework · ${levelName(sk.framework, sk.current)}</p>
        ${table(['Effective', 'Change', 'Approved by', 'Note'], state.decisions.filter((d) => d.officerId === id).sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : -1)).map((d) => [fmtDate(d.effectiveDate), `Level ${d.fromLevel} → ${d.toLevel}`, officerName(d.approvedBy), d.reason || '']))}</section>` : ''}
      <section class="card"><h2>Qualifications</h2>
        ${table(['Qualification', 'Awarded', 'Expires', 'Status now', 'Approval', 'Certificate'], awards.map((a) => [qual(a.qualId).name, fmtDate(a.awardDate), a.expiryDate ? fmtDate(a.expiryDate) : 'No expiry', STATUS_LABEL[awardStatus(a, today())], a.approval, a.certificate?.status || '']))}</section>
      <section class="card"><h2>Courses</h2>
        ${table(['Course', 'Dates', 'Provider', 'Outcome', 'Hours'], enrols.map(({ e, s }) => [course(s.courseId).name, `${fmtDate(s.start)}${s.end !== s.start ? ` – ${fmtDate(s.end)}` : ''}`, course(s.courseId).provider, ATTENDANCE[e.status], e.hours || '']))}</section>
      ${exams.length ? html`<section class="card"><h2>Examinations</h2>${table(['Exam', 'Attempt', 'Date', 'Result', 'Outcome'], exams.flatMap((ex) => attemptsFor(state.results, ex.id, id).map((a) => [ex.name, a.attempt, fmtDate(a.date), String(a.score), a.outcome])))}</section>` : ''}
      ${pr
        ? html`<section class="card"><h2>Probationer Development Programme</h2>
          ${table(['Stage', 'From', 'To', 'Outcome'], pr.stageHistory.map((h) => [stage(h.stageId)?.name, fmtDate(h.start), h.end ? fmtDate(h.end) : 'Current', h.outcome || '']))}
          <h3>Competence signed off</h3>
          ${table(['Task', 'Signed off', 'By'], state.signoffs.filter((s) => s.officerId === id).map((s) => [`${task(s.taskId)?.ref} ${task(s.taskId)?.title}`, fmtDate(s.date), officerName(s.by)]))}
          <h3>Progress reviews</h3>
          ${table(['Review', 'Due', 'Status'], state.reviews.filter((r) => r.officerId === id && r.dueDate <= today()).map((r) => [r.period, fmtDate(r.dueDate), r.status]))}
          ${pr.extensions.length ? html`<h3>Extensions</h3>${table(['Months', 'Date', 'Reason'], pr.extensions.map((x) => [x.months, fmtDate(x.date), x.reason]))}` : ''}
          ${state.boards.filter((b) => b.officerId === id).length ? html`<h3>Boards</h3>${table(['Referred', 'Decision', 'Date'], state.boards.filter((b) => b.officerId === id).map((b) => [fmtDate(b.referralDate), b.decision || 'Pending', b.decisionDate ? fmtDate(b.decisionDate) : '']))}` : ''}
          ${pr.outcome ? html`<p><strong>Probation ${pr.outcome.result}</strong> on ${fmtDate(pr.outcome.date)}</p>` : ''}
        </section>`
        : ''}
      ${al.status.state !== 'na' ? html`<section class="card"><h2>Skills allowance (this financial year)</h2><p>${badge(al.status.state, 'neutral')} ${al.status.reason}</p>${table(['Month', 'Amount'], al.months.map((m) => [m.month, money(m.amount)]))}</section>` : ''}
    </article>`);
  root.querySelector('#print').addEventListener('click', () => window.print());
}
