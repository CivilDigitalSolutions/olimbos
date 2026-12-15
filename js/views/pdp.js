// Probationer Development Programme (TRN-42 to 69).
import { state, today, persona, officer, officerName } from '../store.js';
import { html, badge, fmtDate, options, field, dialog, toast, table, empty, $, $$, raw, ph, phList } from '../util.js';
import { can, canSee, isAssessorFor, visibleOfficerIds } from '../access.js';
import { probationerOf, stage, task, intake, currentStage } from '../model.js';
import { taskProgress, outstandingForStage, assignedOn, expectedEnd, reviewOverdue, daysInStage, REVIEW_STEPS, latest } from '../engine/pdp.js';
import { academicAverage, attemptsFor } from '../engine/exams.js';
import { addMonths, addDays } from '../engine/dates.js';
import * as A from '../actions.js';
import { officerLink } from './parts.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  if (route.params[0]) return renderProbationer(root, route.params[0], route.query);
  return renderOverview(root, route.query);
}

const sortedStages = () => [...state.stages].sort((a, b) => a.seq - b.seq);
const dlist = (rows) => html`<dl class="kv">${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>`;

// ------------------------------------------------------------------ Overview: intakes, probationers, assessment queue

function renderOverview(root, q) {
  const p = persona();
  const t = today();
  const tab = q.tab || 'probationers';
  const visible = visibleOfficerIds(state, p, t);
  const probs = state.probationers.filter((x) => visible.has(x.officerId) && x.officerId !== p.officerId);
  const queue = state.evidence.filter((e) => e.status === 'submitted' && visible.has(e.officerId) && isAssessorFor(state, p, e.officerId, t));
  const overdue = state.reviews.filter((r) => visible.has(r.officerId) && reviewOverdue(r, t) && !probationerOf(r.officerId)?.outcome);

  const tabs = [
    ['probationers', `Probationers (${probs.filter((x) => !x.outcome).length})`],
    ['queue', `Evidence to assess (${queue.length})`],
    ['reviews', `Overdue reviews (${overdue.length})`],
    ['intakes', `Intakes (${state.intakes.length})`],
  ];
  let body;
  if (tab === 'probationers') {
    body = table(
      ['Probationer', 'Intake', 'Stage', 'Days in stage', 'Tutor', 'Supervisor', 'Outstanding', 'Expected end'],
      probs.map((pr) => {
        const st = currentStage(pr);
        const out = st ? outstanding(pr, st) : [];
        return [
          html`<a href="#/pdp/${pr.officerId}"><strong>${officerName(pr.officerId)}</strong></a>${pr.outcome ? html` ${badge(pr.outcome.result === 'successful' ? 'Completed' : 'Unsuccessful', pr.outcome.result === 'successful' ? 'ok' : 'bad')}` : ''}${pr.legacyId ? html`<div class="small muted">Migrated: ${pr.legacyId}</div>` : ''}`,
          intake(pr.intakeId)?.ref,
          st ? st.name : '—',
          st ? daysInStage(pr, t) : '',
          officerLink(assignedOn(pr.assignments, 'tutor', t)?.officerId) || html`<span class="muted">None</span>`,
          officerLink(assignedOn(pr.assignments, 'supervisor', t)?.officerId),
          pr.outcome ? '' : out.length ? badge(`${out.length} item${out.length === 1 ? '' : 's'}`, 'warn') : badge('Ready to progress', 'ok'),
          html`${fmtDate(expectedEnd(pr, state.settings))}${pr.extensions.length ? html` ${badge('Extended', 'warn')}` : ''}`,
        ];
      }),
      { search: 'Search probationers' },
    );
  } else if (tab === 'queue') {
    body = queue.length
      ? html`<ul class="list card">${queue.map((e) => {
          const v = latest(e);
          return html`<li><div class="grow"><strong>${officerName(e.officerId)}</strong> · ${task(e.taskId).ref} ${task(e.taskId).title}<div class="small muted">Submitted ${fmtDate(v.submittedAt)} · version ${v.v}</div></div><a class="btn btn-sm btn-primary" href="#/pdp/${e.officerId}?task=${e.taskId}">Assess</a></li>`;
        })}</ul>`
      : empty('Nothing waiting for you.');
  } else if (tab === 'reviews') {
    body = table(
      ['Probationer', 'Review', 'Due', 'With', ''],
      overdue.map((r) => [officerLink(r.officerId), r.period, html`${fmtDate(r.dueDate)} ${badge('Overdue', 'bad')}`, REVIEW_STEPS.find((s) => s[0] === r.status)?.[1], html`<a class="btn btn-sm" href="#/pdp/${r.officerId}?tab=reviews">Open</a>`]),
      { search: 'Search probationers' },
    );
  } else {
    body = html`${can(p, 'manageIntakes') ? html`<p><button class="btn btn-primary" data-act="new-intake">Create intake</button></p>` : ''}
      ${table(
        ['Intake', 'Start', 'End', 'Status', 'Probationers', ''],
        state.intakes.map((i) => {
          const members = state.probationers.filter((x) => x.intakeId === i.id);
          return [html`<strong>${i.ref}</strong>${i.legacyId ? html`<div class="small muted">Migrated: ${i.legacyId}</div>` : ''}`, fmtDate(i.startDate), fmtDate(i.endDate), i.status, members.map((m) => html`<div>${officerLink(m.officerId)}</div>`), can(p, 'manageIntakes') ? html`<button class="btn btn-sm" data-act="enrol-intake" data-id="${i.id}">Enrol officers</button>` : ''];
        }),
      )}`;
  }
  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Probationer Development Programme</h1><div class="muted">Probationers are officers with the status Probationer: the same officer record, plus their programme. Intakes, stages, evidence, reviews and boards. All officers, substantive and probationer, are under <a href="#/officers">Officers</a>.</div></div></div>
    <nav class="subtabs" aria-label="PDP views">${tabs.map(([k, l]) => html`<a href="#/pdp?tab=${k}" class="${tab === k ? 'active' : ''}">${l}</a>`)}</nav>
    ${body}`);
  bindCommon(root, {
    'new-intake': () =>
      dialog({
        title: 'Create a probationer intake',
        body: html`${field('Intake reference', html`<input name="ref" required value="INT-${today().slice(0, 4)}-${String(state.intakes.length + 1).padStart(2, '0')}">`)}
          <div class="form-grid">${field('Start date', html`<input type="date" name="startDate" required>`)}${field('End date', html`<input type="date" name="endDate">`, `Default: ${state.settings.eligibility.probationYears} years`)}</div>`,
        onSubmit: (d) => {
          A.createIntake({ ...d, endDate: d.endDate || addDays(addMonths(d.startDate, 12 * Number(state.settings.eligibility.probationYears)), -1) });
          toast('Intake created');
        },
      }),
    'enrol-intake': (b) => {
      const i = intake(b.dataset.id);
      const free = state.officers.filter((o) => !o.civilian && !probationerOf(o.id) && !o.probationCompleted && o.status === 'Active');
      const assessors = state.officers.filter((o) => !o.civilian && o.probationCompleted);
      dialog({
        title: `Enrol officers in ${i.ref}`,
        body: html`<p class="hint">Bulk enrolment (TRN-43). Each probationer starts in the first stage, with reviews scheduled every ${state.settings.pdp.reviewIntervalWeeks} weeks ${ph('pdp.reviewIntervalWeeks')}.</p>
          ${free.length ? html`<div class="checks-box" data-officer-search="Search officers">${free.map((o) => html`<label class="check"><input type="checkbox" data-multi name="ids" value="${o.id}"> ${officerName(o.id)}</label>`)}</div>` : html`<p class="empty">No officers without a probation record. Use <a href="#/settings/onboard">Onboard a new joiner</a> to add one.</p>`}
          <div class="form-grid section">${field('Tutor', html`<select name="tutorId" data-person="officer"><option value="">Assign later</option>${options(assessors.filter((o) => o.rank === 'PC').map((o) => [o.id, officerName(o.id)]))}</select>`)}${field('Supervisor', html`<select name="supervisorId" data-person="officer">${options(assessors.filter((o) => o.rank === 'Sgt').map((o) => [o.id, officerName(o.id)]))}</select>`)}</div>`,
        onSubmit: (d) => {
          if (!d.ids?.length) return 'Choose at least one officer.';
          A.enrolInIntake(i.id, d.ids, d.tutorId, d.supervisorId);
          toast(`${d.ids.length} enrolled`);
        },
      });
    },
  });
}

function outstanding(pr, st) {
  return outstandingForStage({ prob: pr, stage: st, tasks: state.tasks, evidence: state.evidence, signoffs: state.signoffs, reviews: state.reviews, exams: state.exams, results: state.results, actionPlans: state.actionPlans, settings: state.settings, today: today() });
}

// ------------------------------------------------------------------ One probationer's workspace

function renderProbationer(root, oid, q) {
  const p = persona();
  const t = today();
  const pr = probationerOf(oid);
  if (!pr) return (root.innerHTML = String(html`<h1>${officerName(oid)}</h1><p>No probation record.</p>`));
  if (!canSee(state, p, oid, t) || p.role === 'civhr') return (root.innerHTML = String(html`<h1>No access</h1><div class="alert alert-warn"><div>PDP records are visible only to the probationer, their assigned tutor and supervisor, and the Training Team (TRN-97).</div></div>`));
  const self = p.officerId === oid;
  const assessor = !self && isAssessorFor(state, p, oid, t);
  const st = currentStage(pr);
  const out = st && !pr.outcome ? outstanding(pr, st) : [];
  const tab = q.tab || (q.task ? 'tasks' : 'overview');
  const tutor = assignedOn(pr.assignments, 'tutor', t);
  const sup = assignedOn(pr.assignments, 'supervisor', t);
  const reviews = state.reviews.filter((r) => r.officerId === oid).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  const plans = state.actionPlans.filter((x) => x.officerId === oid);
  const boards = state.boards.filter((x) => x.officerId === oid);
  const myExams = state.exams.filter((e) => !e.resitOf && (e.officerIds.includes(oid) || e.intakeId === pr.intakeId));
  const avg = academicAverage({ exams: myExams, results: state.results, officerId: oid, rule: state.settings.exams.resitScoreUsed });

  const tabs = [
    ['overview', 'Overview'],
    ['tasks', 'Policing tasks and evidence'],
    ['reviews', `Reviews (${reviews.filter((r) => reviewOverdue(r, t)).length ? 'overdue' : reviews.filter((r) => r.status !== 'complete' && r.dueDate <= addDays(t, 14)).length || '✓'})`],
    ['plans', `Action plans (${plans.filter((x) => x.status !== 'closed').length})`],
    ['exams', 'Exams'],
    ['boards', `Boards (${boards.length})`],
  ];

  let body;
  if (tab === 'overview') {
    body = html`<div class="grid grid-2">
      <section class="card"><h2>Programme stages ${phList('stages')}</h2>
        <ul class="timeline">${sortedStages().map((s) => {
          const h = pr.stageHistory.find((x) => x.stageId === s.id);
          return html`<li class="${h?.end ? 'done' : h ? 'current' : ''}"><strong>${s.name}</strong> <span class="muted small">${s.durationWeeks} weeks planned</span>
            <div class="small">${s.requirements}</div>
            ${h ? html`<div class="small muted">${fmtDate(h.start)} – ${h.end ? `${fmtDate(h.end)} · ${h.outcome}${h.approvedBy ? ` by ${officerName(h.approvedBy)}` : ''}` : 'now'}${h.legacyId ? ` · migrated ${h.legacyId}` : ''}</div>` : ''}</li>`;
        })}
        ${pr.outcome ? html`<li class="done"><strong>Probation ${pr.outcome.result === 'successful' ? 'completed' : 'unsuccessful'}</strong><div class="small muted">${fmtDate(pr.outcome.date)} · ${officerName(pr.outcome.by)}</div></li>` : ''}</ul>
      </section>
      <section class="card"><h2>Before moving on from ${st?.name || 'the programme'}</h2>
        ${pr.outcome
          ? html`<p>Probation ${pr.outcome.result === 'successful' ? 'completed' : 'concluded unsuccessfully'} on ${fmtDate(pr.outcome.date)}.</p>`
          : out.length
            ? html`<p class="hint">Outstanding requirements (TRN-48):</p><ul class="list">${out.map((x) => html`<li><div class="grow">${x.text}</div>${badge(x.kind, 'warn')}</li>`)}</ul>`
            : html`<div class="alert alert-ok"><div>Everything for this stage is complete.</div></div>`}
        ${!pr.outcome && can(p, 'approveStages')
          ? html`<div class="row section">
              ${st && sortedStages().at(-1).id !== st.id ? html`<button class="btn btn-primary" data-act="progress" ${out.length ? 'disabled' : ''} title="${out.length ? 'Outstanding requirements must be completed first' : ''}">Approve progression</button>` : ''}
              ${st && sortedStages().at(-1).id === st.id ? html`<button class="btn btn-primary" data-act="conclude" data-outcome="successful" ${out.length ? 'disabled' : ''}>Record successful completion</button>` : ''}
              <button class="btn" data-act="extend">Extend probation</button>
              <button class="btn" data-act="conclude" data-outcome="unsuccessful">Record unsuccessful outcome</button>
            </div>`
          : ''}
      </section>
      <section class="card"><h2>Probation details</h2>
        ${dlist([
          ['Intake', intake(pr.intakeId)?.ref],
          ['Started', fmtDate(pr.startDate)],
          ['Expected end', html`${fmtDate(expectedEnd(pr, state.settings))} ${ph('eligibility.probationYears')}`],
          ['Extensions', pr.extensions.length ? pr.extensions.map((x) => html`<div>${x.months} months, approved ${fmtDate(x.date)} by ${officerName(x.approvedBy)}: <span class="small">${x.reason}</span></div>`) : 'None'],
          ['Academic average', avg.average != null ? html`${avg.average}% <span class="small muted">(${avg.used.length} contributing exams, ${state.settings.exams.resitScoreUsed} attempt)</span> ${ph('exams.resitScoreUsed')}` : '—'],
          ['Legacy reference', pr.legacyId || '—'],
        ])}
      </section>
      <section class="card"><h2>Tutor and supervisor</h2>
        ${dlist([
          ['Tutor', tutor ? html`${officerLink(tutor.officerId)} since ${fmtDate(tutor.from)}` : html`<span class="muted">Not assigned</span>`],
          ['Supervisor', sup ? html`${officerLink(sup.officerId)} since ${fmtDate(sup.from)}` : html`<span class="muted">Not assigned</span>`],
        ])}
        <h3>Assignment history (TRN-44)</h3>
        ${table(['Role', 'Officer', 'From', 'To', 'Reason'], [...pr.assignments].sort((a, b) => (a.from < b.from ? 1 : -1)).map((a) => [a.role, officerName(a.officerId), fmtDate(a.from), a.to ? fmtDate(a.to) : 'Current', a.reason || '']))}
        ${can(p, 'manageIntakes') || can(p, 'approveStages') ? html`<p class="section"><button class="btn btn-sm" data-act="assign" data-role="tutor">Change tutor</button> <button class="btn btn-sm" data-act="assign" data-role="supervisor">Change supervisor</button></p>` : ''}
      </section>
    </div>`;
  } else if (tab === 'tasks') {
    body = html`${sortedStages()
      .filter((s) => state.tasks.some((x) => x.stageId === s.id))
      .map((s) => {
        const list = state.tasks.filter((x) => x.stageId === s.id && x.active !== false);
        const reached = pr.stageHistory.some((h) => h.stageId === s.id);
        return html`<section class="card" style="margin-bottom:14px"><h2>${s.name} tasks ${phList('tasks')} ${reached ? '' : badge('Stage not reached', 'neutral')}</h2>
          ${list.map((tk) => {
            const pg = taskProgress({ task: tk, evidence: state.evidence, signoffs: state.signoffs, officerId: oid, settings: state.settings });
            const open = q.task === tk.id;
            return html`<details class="card" style="margin-bottom:8px;padding:10px 12px" ${open ? 'open' : ''} id="task-${tk.id}">
              <summary class="row between" style="cursor:pointer"><span><strong class="mono">${tk.ref}</strong> ${tk.title}</span>
                <span class="row">${badge(`${pg.accepted} of ${pg.required} accepted`, pg.enough ? 'ok' : 'neutral')}${pg.pending ? badge(`${pg.pending} to assess`, 'warn') : ''}${pg.competent ? badge(`Competent · ${fmtDate(pg.signoff.date)}`, 'ok') : ''}</span></summary>
              <p class="hint">Needs ${pg.required} accepted evidence before competence can be signed off ${tk.minEvidence ? '(set for this task)' : html`(default ${ph('pdp.defaultMinEvidence')})`} (TRN-55).</p>
              ${pg.evidence.map((ev) => evidenceCard(ev, { self, assessor }))}
              <div class="row section">
                ${self && reached && !pg.competent && can(p, 'submitEvidence') ? html`<button class="btn btn-sm btn-primary" data-act="submit-evidence" data-task="${tk.id}">Add evidence</button>` : ''}
                ${assessor && can(p, 'signOffCompetence') && !pg.competent ? html`<button class="btn btn-sm" data-act="signoff" data-task="${tk.id}" ${pg.enough ? '' : 'disabled'} title="${pg.enough ? '' : 'Not enough accepted evidence yet'}">Sign off as competent</button>` : ''}
              </div>
            </details>`;
          })}</section>`;
      })}`;
  } else if (tab === 'reviews') {
    body = html`<section class="card"><h2>Progress reviews</h2>
      <p class="hint">Every ${state.settings.pdp.reviewIntervalWeeks} weeks ${ph('pdp.reviewIntervalWeeks')}: the probationer's self-assessment, then the tutor or supervisor, then the Training Team (TRN-61 to 65).</p>
      ${reviews.map((r) => {
        const step = REVIEW_STEPS.find((s) => s[0] === r.status);
        const mine = (r.status === 'due' && self) || (r.status === 'self' && assessor && p.role !== 'trainingTeam') || (r.status === 'assessor' && p.role === 'trainingTeam');
        const future = r.dueDate > addDays(t, 28) && r.status === 'due';
        return html`<details class="card" style="margin-bottom:8px;padding:10px 12px" ${mine && !future ? 'open' : ''}>
          <summary class="row between" style="cursor:pointer"><span><strong>${r.period}</strong> · due ${fmtDate(r.dueDate)}</span>
            <span>${r.status === 'complete' ? badge('Complete', 'ok') : reviewOverdue(r, t) ? badge(`Overdue · ${step[1]}`, 'bad') : badge(step[1], future ? 'neutral' : 'info')}</span></summary>
          ${r.self ? html`<h3>Self-assessment</h3><p>${r.self}</p>` : ''}
          ${r.assessorComment ? html`<h3>Tutor or supervisor</h3><p>${r.assessorComment}</p>` : ''}
          ${r.teamComment ? html`<h3>Training Team</h3><p>${r.teamComment}</p>` : ''}
          ${mine && !future ? html`<form data-review="${r.id}" class="section">${field(r.status === 'due' ? 'Your self-assessment' : 'Your comments', html`<textarea name="text" required></textarea>`)}<button class="btn btn-primary btn-sm">${r.status === 'assessor' ? 'Complete review' : 'Submit'}</button></form>` : ''}
          ${r.history.length ? html`<ul class="small muted">${r.history.map((h) => html`<li>${fmtDate(h.date)} · ${h.text} (${officerName(h.by)})</li>`)}</ul>` : ''}
        </details>`;
      })}</section>`;
  } else if (tab === 'plans') {
    const canPlan = can(p, 'manageActionPlans') && (assessor || ['trainingManager', 'trainingTeam'].includes(p.role));
    body = html`${canPlan ? html`<p><button class="btn btn-primary" data-act="new-plan">New action plan</button></p>` : ''}
      ${plans.length
        ? plans.map(
            (ap) => html`<section class="card" style="margin-bottom:12px"><h2>${ap.need} ${badge(ap.status === 'closed' ? 'Closed' : 'Open', ap.status === 'closed' ? 'ok' : 'info')}</h2>
          <p class="small muted">Created ${fmtDate(ap.createdAt)} by ${officerName(ap.createdBy)}</p>
          ${table(
            ['Action', 'Owner', 'Deadline', 'Status', 'Updates', ''],
            ap.actions.map((a) => [
              a.text,
              officerName(a.owner),
              html`${fmtDate(a.deadline)} ${a.status !== 'done' && a.deadline < t ? badge('Late', 'bad') : ''}`,
              badge({ open: 'Open', 'in-progress': 'In progress', done: 'Done' }[a.status], a.status === 'done' ? 'ok' : 'info'),
              a.updates.map((u) => html`<div class="small">${fmtDate(u.date)}: ${u.text}</div>`),
              (canPlan || a.owner === p.officerId) && a.status !== 'done' ? html`<button class="btn btn-sm" data-act="update-action" data-plan="${ap.id}" data-action="${a.id}">Update</button>` : '',
            ]),
          )}</section>`,
          )
        : empty('No action plans.')}`;
  } else if (tab === 'exams') {
    body = html`<section class="card"><h2>Examinations</h2>
      <p>Academic average: <strong>${avg.average != null ? `${avg.average}%` : '—'}</strong> <span class="muted small">from exams marked as contributing (TRN-73)</span></p>
      ${table(
        ['Exam', 'Date', 'Grading', 'Counts to average', 'Attempts'],
        myExams.map((ex) => {
          const at = attemptsFor(state.results, ex.id, oid);
          return [ex.name, fmtDate(ex.date), ex.grading, ex.contributes ? 'Yes' : 'No', at.length ? at.map((a) => html`<div>Attempt ${a.attempt}: ${a.score}${a.percent != null && ex.grading === 'numeric' ? ` (${a.percent}%)` : ex.grading === 'percentage' ? '%' : ''} ${badge(a.outcome === 'pass' ? 'Pass' : 'Fail', a.outcome === 'pass' ? 'ok' : 'bad')}</div>`) : html`<span class="muted">No result</span>`];
        }),
      )}
      ${can(p, 'manageExams') ? html`<p class="section"><a href="#/exams">Manage exams and re-sits</a></p>` : ''}</section>`;
  } else {
    body = html`${can(p, 'referToBoard') && !pr.outcome ? html`<p><button class="btn" data-act="refer">Refer to a probation board</button></p>` : ''}
      ${boards.length
        ? boards.map(
            (b) => html`<section class="card" style="margin-bottom:12px"><h2>Board referral, ${fmtDate(b.referralDate)} ${badge(b.status === 'decided' ? 'Decided' : 'Awaiting decision', b.status === 'decided' ? 'ok' : 'warn')}</h2>
            ${dlist([
              ['Referred by', officerName(b.referredBy)],
              ['Reason', b.reason],
              ['Evidence', b.evidence],
              ...(b.status === 'decided' ? [['Decision', html`<strong>${b.decision}</strong>`], ['Justification', b.justification], ['Decided by', `${officerName(b.decidedBy)} on ${fmtDate(b.decisionDate)}`]] : []),
            ])}
            ${b.status !== 'decided' && can(p, 'recordBoardDecisions') ? html`<p class="section"><button class="btn btn-primary" data-act="decide-board" data-id="${b.id}">Record decision</button></p>` : ''}
            ${b.status !== 'decided' && !can(p, 'recordBoardDecisions') ? html`<p class="hint">Only authorised users can record board decisions (TRN-98).</p>` : ''}</section>`,
          )
        : empty('No board referrals.')}`;
  }

  root.innerHTML = String(html`
    <div class="page-head">
      <div>${self ? '' : html`<div class="crumbs"><a href="#/pdp">PDP</a> ›</div>`}
        <h1>${self ? 'My PDP' : officerName(oid)}</h1>
        <div class="muted">${officer(oid).staffNo} · ${intake(pr.intakeId)?.ref} · ${st ? `${st.name} stage, day ${daysInStage(pr, t)}` : 'Concluded'} · Tutor ${tutor ? officerName(tutor.officerId) : 'not assigned'}</div>
      </div>
      <div class="actions"><a class="btn" href="#/officer/${oid}">Training record</a></div>
    </div>
    <nav class="subtabs" aria-label="PDP sections">${tabs.map(([k, l]) => html`<a href="#/pdp/${oid}?tab=${k}" class="${tab === k ? 'active' : ''}">${l}</a>`)}</nav>
    ${body}`);

  if (q.task) setTimeout(() => $(`#task-${q.task}`, root)?.scrollIntoView({ block: 'start' }), 0);

  $$('form[data-review]', root).forEach((f) =>
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = f.elements.text.value.trim();
      if (!text) return;
      A.advanceReview(f.dataset.review, text);
      toast('Review updated and passed on');
    }),
  );

  bindCommon(root, {
    progress: () =>
      dialog({
        title: `Approve progression for ${officerName(oid)}`,
        body: html`<p>From <strong>${st.name}</strong> to <strong>${sortedStages().find((s) => s.seq > st.seq)?.name}</strong> (TRN-47).</p>${field('Note', html`<input name="note">`)}`,
        submit: 'Approve',
        onSubmit: (d) => {
          A.progressStage(oid, d.note);
          toast('Progression approved');
        },
      }),
    extend: () =>
      dialog({
        title: 'Extend probation',
        body: html`<p>Current expected end: ${fmtDate(expectedEnd(pr, state.settings))}</p>${field('Extension (months)', html`<input type="number" name="months" min="1" max="${state.settings.pdp.extensionMaxMonths}" value="3" required>`, raw(`Up to ${state.settings.pdp.extensionMaxMonths} months at a time ${ph('pdp.extensionMaxMonths')}`))}${field('Reason', html`<textarea name="reason" required></textarea>`)}`,
        submit: 'Extend',
        onSubmit: (d) => {
          A.extendProbation(oid, d.months, d.reason);
          toast('Probation extended');
        },
      }),
    conclude: (b) => {
      const ok = b.dataset.outcome === 'successful';
      dialog({
        title: ok ? 'Record successful completion of probation' : 'Record unsuccessful conclusion',
        body: html`${ok ? html`<p>The officer becomes eligible for the skills allowance from this date, subject to the pro-rata rule (TRN-02, TRN-29) ${ph('allowance.proRata')}.</p>` : ''}${field('Date', html`<input type="date" name="date" value="${t}" required>`)}${field('Note', html`<textarea name="note" required></textarea>`)}`,
        submit: ok ? 'Record completion' : 'Record outcome',
        danger: !ok,
        onSubmit: (d) => {
          A.concludeProbation(oid, b.dataset.outcome, d.date, d.note);
          toast('Probation outcome recorded');
        },
      });
    },
    assign: (b) => {
      const role = b.dataset.role;
      const cands = state.officers.filter((o) => !o.civilian && o.probationCompleted && o.id !== oid && (role === 'supervisor' ? o.rank === 'Sgt' : o.rank === 'PC'));
      dialog({
        title: `Change ${role}`,
        body: html`${field(role === 'tutor' ? 'Tutor' : 'Supervisor', html`<select name="who" required data-person="officer">${options(cands.map((o) => [o.id, officerName(o.id) + (role === 'tutor' && !state.awards.some((a) => a.officerId === o.id && a.qualId === 'q-tutor') ? ' (not a qualified tutor)' : '')]))}</select>`)}${field('From', html`<input type="date" name="from" value="${t}" required>`)}${field('Reason', html`<input name="reason">`)}`,
        onSubmit: (d) => {
          A.assign(oid, role, d.who, d.from, d.reason);
          toast(`${role === 'tutor' ? 'Tutor' : 'Supervisor'} changed`);
        },
      });
    },
    'submit-evidence': (b) => evidenceDialog(oid, b.dataset.task),
    resubmit: (b) => {
      const ev = state.evidence.find((x) => x.id === b.dataset.id);
      evidenceDialog(oid, ev.taskId, ev);
    },
    assess: (b) => {
      const ev = state.evidence.find((x) => x.id === b.dataset.id);
      dialog({
        title: `Assess evidence: ${task(ev.taskId).ref}`,
        body: html`<p>Version ${latest(ev).v}</p>
          <label class="check"><input type="radio" name="decision" value="accept" checked> Accept</label>
          <label class="check"><input type="radio" name="decision" value="return"> Return for more detail</label>
          <label class="check"><input type="radio" name="decision" value="reject"> Reject</label>
          ${field('Feedback', html`<textarea name="comment" required></textarea>`)}`,
        onSubmit: (d) => {
          A.assessEvidence(ev.id, d.decision, d.comment);
          toast('Assessment saved; the probationer has been told');
        },
      });
    },
    signoff: (b) =>
      dialog({
        title: `Sign off ${task(b.dataset.task).ref} as competent`,
        body: html`<p>${officerName(oid)}: ${task(b.dataset.task).title}</p><p class="hint">Recorded against your name with today's date (TRN-59).</p>`,
        submit: 'Sign off',
        onSubmit: () => {
          A.signOff(oid, b.dataset.task);
          toast('Competence signed off');
        },
      }),
    'new-plan': () =>
      dialog({
        title: 'New development action plan',
        wide: true,
        body: html`${field('Development need', html`<input name="need" required>`)}
          ${[0, 1, 2].map((i) => html`<div class="form-grid">${field(`Action ${i + 1}`, html`<input name="a${i}" ${i === 0 ? 'required' : ''}>`)}${field('Owner', html`<select name="o${i}" data-person="officer">${options([oid, tutor?.officerId, sup?.officerId].filter(Boolean).map((x) => [x, officerName(x)]))}</select>`)}${field('Deadline', html`<input type="date" name="d${i}" value="${addDays(t, 28)}">`)}</div>`)}`,
        onSubmit: (d) => {
          const actions = [0, 1, 2].filter((i) => d[`a${i}`]).map((i) => ({ text: d[`a${i}`], owner: d[`o${i}`], deadline: d[`d${i}`] }));
          A.createActionPlan(oid, d.need, actions);
          toast('Action plan created');
        },
      }),
    'update-action': (b) =>
      dialog({
        title: 'Update action',
        body: html`${field('Status', html`<select name="status">${options([['open', 'Open'], ['in-progress', 'In progress'], ['done', 'Done']], 'in-progress')}</select>`)}${field('Update', html`<textarea name="text"></textarea>`)}`,
        onSubmit: (d) => {
          A.updateAction(b.dataset.plan, b.dataset.action, d.status, d.text);
          toast('Action updated');
        },
      }),
    refer: () =>
      dialog({
        title: 'Refer to a probation board',
        body: html`<p class="hint">For probationers not achieving the required standard (TRN-68).</p>${field('Reason', html`<textarea name="reason" required></textarea>`)}${field('Evidence', html`<textarea name="evidence" required></textarea>`)}`,
        submit: 'Refer',
        onSubmit: (d) => {
          A.referToBoard(oid, d.reason, d.evidence);
          toast('Referred; the Training Manager has been told');
        },
      }),
    'decide-board': (b) =>
      dialog({
        title: 'Record board decision',
        body: html`${field('Decision', html`<select name="decision">${options(['Extension', 'Additional development', 'Continue: standard met', 'Dismissal recommended'].map((x) => [x, x]))}</select>`)}${field('Justification', html`<textarea name="justification" required></textarea>`)}<p class="hint">To extend the probation period, also use “Extend probation” on the Overview tab.</p>`,
        onSubmit: (d) => {
          A.decideBoard(b.dataset.id, d.decision, d.justification);
          toast('Decision recorded');
        },
      }),
  });
}

function evidenceCard(ev, { self, assessor }) {
  const v = latest(ev);
  const tone = { accepted: 'ok', submitted: 'info', returned: 'warn', rejected: 'bad' }[ev.status];
  const comps = (v.competencies || []).map((c) => state.competencies.find((x) => x.id === c)?.name).filter(Boolean);
  return html`<div class="card" style="margin:8px 0;padding:10px 12px;background:var(--surface-2)">
    <div class="row between"><strong>Activity on ${fmtDate(v.activityDate)}</strong><span>${badge(ev.status[0].toUpperCase() + ev.status.slice(1), tone)} ${ev.legacyId ? badge(`Migrated ${ev.legacyId}`, 'neutral') : ''}</span></div>
    <p>${v.description}</p>
    <p class="small"><strong>Reflection:</strong> ${v.reflection}</p>
    ${comps.length ? html`<div class="qchips">${comps.map((c) => html`<span class="qchip">${c}</span>`)}</div>` : ''}
    ${v.attachments?.length ? html`<p class="small">Attachments: ${v.attachments.map((a) => a.name).join(', ')}</p>` : ''}
    ${ev.decisions.length ? html`<ul class="small">${ev.decisions.map((d) => html`<li>v${d.v} ${d.decision === 'accept' ? 'accepted' : d.decision === 'return' ? 'returned' : 'rejected'} by ${officerName(d.by)} on ${fmtDate(d.date)}${d.comment ? `: “${d.comment}”` : ''}</li>`)}</ul>` : ''}
    ${ev.versions.length > 1 ? html`<details><summary class="small">Earlier versions (${ev.versions.length - 1}) are kept (TRN-60)</summary>${ev.versions.slice(0, -1).map((x) => html`<div class="small" style="margin:6px 0"><strong>v${x.v}</strong> submitted ${fmtDate(x.submittedAt)}: ${x.description}</div>`)}</details>` : ''}
    <div class="row">
      ${assessor && ev.status === 'submitted' ? html`<button class="btn btn-sm btn-primary" data-act="assess" data-id="${ev.id}">Assess</button>` : ''}
      ${self && ev.status === 'returned' ? html`<button class="btn btn-sm btn-primary" data-act="resubmit" data-id="${ev.id}">Update and resubmit</button>` : ''}
    </div>
  </div>`;
}

function evidenceDialog(oid, taskId, existing) {
  const tk = task(taskId);
  const v = existing ? latest(existing) : {};
  dialog({
    title: `${existing ? 'Resubmit' : 'Submit'} evidence: ${tk.ref} ${tk.title}`,
    wide: true,
    body: html`${existing ? html`<div class="alert alert-warn"><div><strong>Feedback:</strong> ${existing.decisions.at(-1)?.comment}<div class="small">Your earlier version is kept.</div></div></div>` : ''}
      ${field('Date of the activity', html`<input type="date" name="activityDate" required value="${v.activityDate || today()}">`)}
      ${field('What happened', html`<textarea name="description" required>${v.description || ''}</textarea>`)}
      ${field('Reflection', html`<textarea name="reflection" required>${v.reflection || ''}</textarea>`)}
      <div class="field"><span class="field-label">Behavioural competencies shown (TRN-58) ${phList('competencies')}</span><div class="checks-box">${state.competencies.map((c) => html`<label class="check"><input type="checkbox" data-multi name="competencies" value="${c.id}" ${(v.competencies || []).includes(c.id) ? 'checked' : ''}> ${c.name}</label>`)}</div></div>
      ${field('Supporting documents (TRN-56)', html`<input type="file" name="files" multiple>`)}`,
    submit: existing ? 'Resubmit' : 'Submit',
    onSubmit: (d) => {
      const attachments = [...(v.attachments || []), ...[...(d.files || [])].map((f) => ({ name: f.name, size: f.size }))];
      A.submitEvidence(oid, taskId, { ...d, attachments }, existing?.id);
      toast('Evidence submitted; your tutor has been told');
    },
  });
}

export { stage };
