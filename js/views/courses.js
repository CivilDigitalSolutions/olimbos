// Courses (TRN-04 to 07), sessions and enrolment (TRN-76 to 83), evaluation statistics (TRN-18).
import { state, today, persona, officerName, officer, commit, uid } from '../store.js';
import { html, badge, fmtDate, money, options, field, dialog, toast, table, empty, $, $$, raw, ph, phList } from '../util.js';
import { can, visibleOfficerIds } from '../access.js';
import { course, session, qual, awardsOf } from '../model.js';
import { placesLeft, missingPrerequisites, sessionDays } from '../engine/scheduling.js';
import { evaluationStats, SCALE } from '../engine/budget.js';
import * as A from '../actions.js';
import { officerLink } from './parts.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  if (route.name === 'course') return renderCourse(root, route.params[0]);
  if (route.name === 'session') return renderSession(root, route.params[0]);
  return renderList(root, route);
}

// ------------------------------------------------------------------ Course register + search

function renderList(root, route) {
  const p = persona();
  const q = route.query;
  const tab = q.tab || 'courses';
  const t = today();
  const providers = [...new Set(state.courses.map((c) => c.provider))].sort();
  const cats = [...new Set(state.courses.map((c) => c.category))];
  const text = (q.q || '').toLowerCase();
  const matches = (c) =>
    (!text || `${c.name} ${c.code} ${c.provider}`.toLowerCase().includes(text)) &&
    (!q.category || c.category === q.category) &&
    (!q.provider || c.provider === q.provider) &&
    (!q.delivery || c.delivery === q.delivery) &&
    (!q.expiry || (q.expiry === 'expires' ? c.grants.some((g) => qual(g)?.validityMonths) : q.expiry === 'none' ? c.grants.every((g) => !qual(g)?.validityMonths) : true));
  const inDates = (s) => (!q.from || s.end >= q.from) && (!q.to || s.start <= q.to);
  const courses = state.courses.filter(matches);
  const sessions = state.sessions.filter((s) => matches(course(s.courseId)) && inDates(s)).sort((a, b) => (a.start < b.start ? -1 : 1));
  const upcoming = sessions.filter((s) => s.end >= t);

  root.innerHTML = String(html`
    <div class="page-head">
      <div><h1>Courses</h1><div class="muted">The master register of training courses and their scheduled sessions.</div></div>
      <div class="actions">
        ${can(p, 'manageCourses') ? html`<button class="btn" data-act="new-course">Add course</button>` : ''}
        ${can(p, 'manageSessions') ? html`<button class="btn btn-primary" data-act="new-session">Schedule a session</button>` : ''}
      </div>
    </div>
    <nav class="subtabs" aria-label="Course views">
      <a href="#/courses?${qs({ ...q, tab: 'courses' })}" class="${tab === 'courses' ? 'active' : ''}">Course register (${courses.length})</a>
      <a href="#/courses?${qs({ ...q, tab: 'sessions' })}" class="${tab === 'sessions' ? 'active' : ''}">Sessions (${upcoming.length} upcoming)</a>
    </nav>
    <form class="filters" id="f" role="search">
      <input type="hidden" name="tab" value="${tab}">
      <label>Search<input name="q" value="${q.q || ''}" placeholder="Name, code or provider"></label>
      <label>Category<select name="category"><option value="">All</option>${options(cats.map((c) => [c, c]), q.category)}</select></label>
      <label>Provider<select name="provider"><option value="">All</option>${options(providers.map((c) => [c, c]), q.provider)}</select></label>
      <label>Delivery<select name="delivery"><option value="">All</option>${options([['Internal', 'Internal'], ['External', 'External']], q.delivery)}</select></label>
      <label>Expiry<select name="expiry"><option value="">Any</option>${options([['expires', 'Leads to a qualification that expires'], ['none', 'No expiry']], q.expiry)}</select></label>
      <label>Sessions from<input type="date" name="from" value="${q.from || ''}"></label>
      <label>to<input type="date" name="to" value="${q.to || ''}"></label>
    </form>
    ${tab === 'courses'
      ? table(
          ['Course', 'Category', 'Provider', 'Delivery', 'Hours', 'Leads to', 'Next session', 'Evaluation'],
          courses.map((c) => {
            const next = state.sessions.filter((s) => s.courseId === c.id && s.start >= t && s.status !== 'cancelled').sort((a, b) => (a.start < b.start ? -1 : 1))[0];
            return [
              html`<a href="#/course/${c.id}"><strong>${c.name}</strong></a><div class="small muted mono">${c.code}</div>`,
              c.category,
              c.provider,
              html`${c.delivery}<div class="small muted">${c.method}</div>`,
              c.hours,
              c.grants.map((g) => html`<div>${qual(g).name}${qual(g).validityMonths ? html` <span class="small muted">(${qual(g).validityMonths} months)</span>` : ''}</div>`),
              next ? html`<a href="#/session/${next.id}">${fmtDate(next.start)}</a>` : html`<span class="muted">None</span>`,
              c.requiresEvaluation ? badge('Required', 'info') : html`<span class="muted">No</span>`,
            ];
          }),
        )
      : table(
          ['Dates', 'Course', 'Location', 'Instructor', 'Places', 'Status'],
          sessions.map((s) => {
            const c = course(s.courseId);
            const left = placesLeft(s, state.enrolments);
            return [
              html`<a href="#/session/${s.id}" class="nowrap">${fmtDate(s.start)}${s.end !== s.start ? ` – ${fmtDate(s.end)}` : ''}</a>`,
              html`${c.name}<div class="small muted mono">${s.label}</div>`,
              s.location,
              s.instructor,
              html`${left} of ${s.capacity} left`,
              statusBadge(s),
            ];
          }),
        )}
  `);
  const f = $('#f', root);
  f.addEventListener('submit', (e) => e.preventDefault());
  f.addEventListener('input', () => {
    const active = document.activeElement?.name;
    const query = Object.fromEntries([...new FormData(f)].filter(([, v]) => v));
    history.replaceState(null, '', `#/courses?${qs(query)}`);
    renderList(root, { ...route, query });
    const el = active && $(`[name=${active}]`, root);
    el?.focus();
  });
  bindCommon(root, { 'new-course': () => courseDialog(), 'new-session': () => sessionDialog() });
}

const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

function statusBadge(s) {
  if (s.status === 'cancelled') return badge('Cancelled', 'bad');
  if (s.end < today()) return badge('Completed', 'neutral');
  if (s.start <= today()) return badge('Running', 'ok');
  return badge('Scheduled', 'info');
}

function courseDialog(c) {
  const isNew = !c;
  c ??= { name: '', code: '', category: 'Specialist', provider: '', delivery: 'Internal', method: 'Classroom', hours: 7, grants: [], prerequisites: [], defaultCost: 0, requiresEvaluation: true };
  const qualChecks = (name, sel) => html`<div class="checks-box">${state.quals.map((q) => html`<label class="check"><input type="checkbox" data-multi name="${name}" value="${q.id}" ${sel.includes(q.id) ? 'checked' : ''}> ${q.name}</label>`)}</div>`;
  dialog({
    title: isNew ? 'Add a course' : `Edit ${c.name}`,
    wide: true,
    body: html`<div class="form-grid">
      ${field('Course name', html`<input name="name" required value="${c.name}">`)}
      ${field('Code', html`<input name="code" required value="${c.code}">`)}
      ${field('Category', html`<select name="category">${options(['Mandatory', 'Driving', 'Investigation', 'Specialist', 'Leadership', 'Probationer'].map((x) => [x, x]), c.category)}</select>`)}
      ${field('Provider', html`<input name="provider" required value="${c.provider}">`)}
      ${field('Internal or external', html`<select name="delivery">${options([['Internal', 'Internal'], ['External', 'External']], c.delivery)}</select>`)}
      ${field('Delivery method', html`<select name="method">${options(['Classroom', 'Practical', 'Blended', 'E-learning'].map((x) => [x, x]), c.method)}</select>`)}
      ${field('Hours', html`<input type="number" step="0.5" min="0" name="hours" value="${c.hours}">`)}
      ${field('Typical cost per session', html`<input type="number" min="0" name="defaultCost" value="${c.defaultCost}">`)}
    </div>
    <label class="check"><input type="checkbox" name="requiresEvaluation" ${c.requiresEvaluation ? 'checked' : ''}> Attendees must complete an evaluation (TRN-16)</label>
    <div class="form-grid section">
      <div><div class="field-label">Qualifications gained on completion (TRN-24)</div>${qualChecks('grants', c.grants)}</div>
      <div><div class="field-label">Prerequisites (TRN-79)</div>${qualChecks('prerequisites', c.prerequisites)}</div>
    </div>`,
    onSubmit: (d) => {
      commit(
        () => {
          const data = { ...d, hours: Number(d.hours), defaultCost: Number(d.defaultCost), grants: d.grants || [], prerequisites: d.prerequisites || [] };
          if (isNew) state.courses.push({ id: uid('c'), active: true, ...data });
          else Object.assign(c, data);
        },
        { action: isNew ? 'Course added' : 'Course updated', detail: d.name },
      );
      toast(isNew ? 'Course added' : 'Course updated');
    },
  });
}

function sessionDialog(courseId) {
  dialog({
    title: 'Schedule a session',
    body: html`
      ${field('Course', html`<select name="courseId" required>${options(state.courses.map((c) => [c.id, c.name]), courseId)}</select>`)}
      <div class="form-grid">
        ${field('Start date', html`<input type="date" name="start" required>`)}
        ${field('End date', html`<input type="date" name="end">`, 'Leave blank for a one-day session')}
        ${field('Location', html`<input name="location" required value="Training Centre, Room 2">`)}
        ${field('Instructor', html`<input name="instructor" required>`)}
        ${field('Maximum places', html`<input type="number" min="1" name="capacity" value="12" required>`)}
        ${field('Estimated cost', html`<input type="number" min="0" name="estimatedCost" value="${course(courseId)?.defaultCost ?? 0}">`)}
      </div>`,
    submit: 'Schedule',
    onSubmit: (d) => {
      if (d.end && d.end < d.start) return 'The end date is before the start date.';
      const s = A.createSession(d);
      toast('Session scheduled');
      location.hash = `#/session/${s.id}`;
    },
  });
}

// ------------------------------------------------------------------ Course detail

function renderCourse(root, id) {
  const c = course(id);
  const p = persona();
  if (!c) return (root.innerHTML = '<h1>Course not found</h1>');
  const sessions = state.sessions.filter((s) => s.courseId === id).sort((a, b) => (a.start < b.start ? 1 : -1));
  const evals = state.evaluations.filter((e) => e.courseId === id);
  const stats = evaluationStats(evals, state.evalQuestions);
  const staff = ['trainingManager', 'trainingTeam', 'admin'].includes(p.role);
  root.innerHTML = String(html`
    <div class="page-head">
      <div><div class="crumbs"><a href="#/courses">Courses</a> ›</div><h1>${c.name}</h1>
        <div class="muted">${c.code} · ${c.category} · ${c.provider} (${c.delivery}) · ${c.method} · ${c.hours} hours</div></div>
      <div class="actions">
        ${can(p, 'manageCourses') ? html`<button class="btn" data-act="edit-course">Edit</button>` : ''}
        ${can(p, 'manageSessions') ? html`<button class="btn btn-primary" data-act="new-session">Schedule a session</button>` : ''}
      </div>
    </div>
    <div class="grid grid-2">
      <section class="card"><h2>About this course</h2>
        <dl class="kv">
          <dt>Leads to</dt><dd>${c.grants.length ? c.grants.map((g) => html`<div>${qual(g).name} ${qual(g).validityMonths ? html`<span class="muted small">valid ${qual(g).validityMonths} months</span>` : html`<span class="muted small">no expiry</span>`}</div>`) : 'No qualification'}</dd>
          <dt>Prerequisites</dt><dd>${c.prerequisites.length ? c.prerequisites.map((g) => qual(g).name).join(', ') : 'None'}</dd>
          <dt>Evaluation</dt><dd>${c.requiresEvaluation ? 'Required after attending' : 'Not required'}</dd>
          <dt>Typical cost</dt><dd>${money(c.defaultCost, 0)}</dd>
          <dt>Duty code</dt><dd><span class="mono">TRG</span>: attendance is recorded as a training duty for timesheets (TRN-08)</dd>
        </dl>
      </section>
      <section class="card"><h2>Evaluation summary <span class="muted small">${evals.length} responses</span></h2>
        ${evals.length
          ? html`${staff ? '' : html`<p class="hint">Summary only.</p>`}<div class="table-wrap"><table class="tbl"><thead><tr><th>Question</th><th class="num">Agree</th><th>Responses (SA · A · N · D · SD)</th></tr></thead><tbody>
            ${stats.map((s) => html`<tr><td>${s.question}</td><td class="num">${s.agreePct}%</td><td class="mono small">${s.counts.join(' · ')}</td></tr>`)}
            </tbody></table></div>
            ${staff
              ? html`<h3>Flagged negative feedback</h3>${evals.filter((e) => e.negative).length
                  ? html`<ul class="list">${evals.filter((e) => e.negative).map((e) => html`<li><div class="grow">${fmtDate(e.date)} · ${e.answers.map((a, i) => (a >= 3 ? `Q${i + 1}: ${SCALE[a]}` : '')).filter(Boolean).join(', ')}${e.comment ? html`<div class="small">“${e.comment}”</div>` : ''}${e.officerId ? html`<div class="small muted">${officerName(e.officerId)}</div>` : html`<div class="small muted">Anonymous ${ph('evaluation.anonymous')}</div>`}</div>${e.flagReviewed ? badge('Reviewed', 'neutral') : can(p, 'manageCourses') ? html`<button class="btn btn-sm" data-act="fb-reviewed" data-id="${e.id}">Mark reviewed</button>` : badge('Flagged', 'bad')}</li>`)}</ul>`
                  : empty('None.')}`
              : ''}`
          : empty('No evaluations yet.')}
      </section>
    </div>
    <section class="card section"><h2>Sessions</h2>
      ${table(['Dates', 'Location', 'Instructor', 'Places', 'Status'], sessions.map((s) => [html`<a href="#/session/${s.id}">${fmtDate(s.start)}${s.end !== s.start ? ` – ${fmtDate(s.end)}` : ''}</a>`, s.location, s.instructor, `${placesLeft(s, state.enrolments)} of ${s.capacity} left`, statusBadge(s)]))}
    </section>`);
  bindCommon(root, {
    'edit-course': () => courseDialog(c),
    'new-session': () => sessionDialog(c.id),
    'fb-reviewed': (b) => {
      A.markFeedbackReviewed(b.dataset.id);
      toast('Marked as reviewed');
    },
  });
}

// ------------------------------------------------------------------ Session detail: enrolment, attendance, clashes

function renderSession(root, id) {
  const s = session(id);
  if (!s) return (root.innerHTML = '<h1>Session not found</h1>');
  const c = course(s.courseId);
  const p = persona();
  const manage = can(p, 'manageSessions');
  const visible = visibleOfficerIds(state, p, today());
  const enrols = state.enrolments.filter((e) => e.sessionId === id);
  const shown = manage ? enrols : enrols.filter((e) => visible.has(e.officerId));
  const left = placesLeft(s, state.enrolments);
  const days = sessionDays(s).length;
  const booked = enrols.find((e) => e.officerId === p.officerId && e.status === 'booked');

  root.innerHTML = String(html`
    <div class="page-head">
      <div><div class="crumbs"><a href="#/courses?tab=sessions">Sessions</a> › <a href="#/course/${c.id}">${c.name}</a> ›</div>
        <h1>${c.name}: ${fmtDate(s.start)}${s.end !== s.start ? ` – ${fmtDate(s.end)}` : ''}</h1>
        <div class="muted">${s.label} · ${days} day${days === 1 ? '' : 's'} · ${s.location} · Instructor: ${s.instructor}</div>
        <div class="row" style="margin-top:6px">${statusBadge(s)} ${badge(`${left} of ${s.capacity} places left`, left ? 'neutral' : 'warn')}</div>
      </div>
      <div class="actions">
        ${manage && s.status !== 'cancelled' && s.end >= today() ? html`<button class="btn btn-primary" data-act="enrol">Enrol officers</button><button class="btn" data-act="reschedule">Reschedule</button><button class="btn" data-act="cancel-session">Cancel session</button>` : ''}
        ${!manage && !booked && s.status !== 'cancelled' && s.start > today() && !officer(p.officerId).civilian ? html`<button class="btn btn-primary" data-act="self-book">Check and book myself</button>` : ''}
      </div>
    </div>
    <div class="grid grid-2">
      <section class="card"><h2>Attendees</h2>
        ${table(
          ['Officer', 'Status', 'Hours', ''],
          shown.map((e) => [
            officerLink(e.officerId),
            badge(A.ATTENDANCE[e.status], { completed: 'ok', attended: 'ok', booked: 'info', failed: 'bad', 'did-not-attend': 'bad', cancelled: 'neutral' }[e.status]),
            e.hours || '',
            html`${manage && can(p, 'recordAttendance') && e.status !== 'cancelled' && s.start <= today() ? html`<button class="btn btn-sm" data-act="attendance" data-enrolment="${e.id}">Record outcome</button>` : ''}
              ${(manage || e.officerId === p.officerId) && e.status === 'booked' ? html`<button class="btn btn-sm" data-act="cancel-enrolment" data-enrolment="${e.id}">Cancel</button>` : ''}
              <details><summary class="small">History</summary><ul class="small">${e.history.map((h) => html`<li>${fmtDate(h.date)} · ${h.text} <span class="muted">(${officerName(h.by)})</span></li>`)}</ul></details>`,
          ]),
        )}
        ${manage ? '' : html`<p class="hint section">You can see only yourself and officers you are responsible for.</p>`}
      </section>
      <section class="card"><h2>Session record</h2>
        <dl class="kv">
          <dt>Maximum places</dt><dd>${s.capacity}</dd>
          <dt>Estimated cost</dt><dd>${money(s.estimatedCost)}</dd>
          <dt>Committed</dt><dd>${money(s.committedCost)}</dd>
          <dt>Actual cost</dt><dd>${s.actualCost == null ? html`<span class="muted">Not yet recorded</span>` : money(s.actualCost)}</dd>
        </dl>
        ${can(p, 'manageBudget') || can(p, 'manageSessions') ? html`<p class="section"><button class="btn btn-sm" data-act="costs">Update costs</button></p>` : ''}
        <h3>History</h3>
        <ul class="timeline">${s.history.map((h) => html`<li><span class="muted small">${fmtDate(h.date)}</span> ${h.text} <span class="muted small">(${officerName(h.by)})</span></li>`)}</ul>
      </section>
    </div>`);

  bindCommon(root, {
    enrol: () => enrolDialog(s),
    'self-book': () => enrolDialog(s, [p.officerId]),
    attendance: (b) => {
      const e = state.enrolments.find((x) => x.id === b.dataset.enrolment);
      dialog({
        title: `Attendance: ${officerName(e.officerId)}`,
        body: html`${field('Outcome (TRN-81)', html`<select name="status">${options(Object.entries(A.ATTENDANCE).filter(([k]) => k !== 'booked'), e.status === 'booked' ? 'completed' : e.status)}</select>`, raw('“Completed successfully” marks the course as passed (TRN-26) and sends its qualifications for approval.'))}
          ${field('Hours attended (TRN-11)', html`<input type="number" step="0.5" min="0" name="hours" value="${e.hours || c.hours}">`)}`,
        onSubmit: (d) => {
          A.setAttendance(e.id, d.status, d.hours);
          toast('Attendance recorded');
        },
      });
    },
    reschedule: () =>
      dialog({
        title: 'Reschedule session',
        body: html`<p class="hint">Bookings are kept and moved. Officers and their managers are told, and training duties move with the session (TRN-80, TRN-83).</p>
          <div class="form-grid">${field('New start', html`<input type="date" name="start" required value="${s.start}">`)}${field('New end', html`<input type="date" name="end" value="${s.end}">`)}</div>
          ${field('Reason', html`<input name="reason" required>`)}`,
        onSubmit: (d) => {
          if (d.end && d.end < d.start) return 'The end date is before the start date.';
          A.rescheduleSession(s.id, d.start, d.end, d.reason);
          toast('Session rescheduled');
        },
      }),
    'cancel-session': () =>
      dialog({
        title: 'Cancel this session?',
        body: html`<p>Every booking is cancelled and kept in the history. Officers and managers are told, and their duties are put back.</p>${field('Reason', html`<input name="reason" required>`)}`,
        submit: 'Cancel session',
        cancel: 'Keep session',
        danger: true,
        onSubmit: (d) => {
          A.cancelSession(s.id, d.reason);
          toast('Session cancelled');
        },
      }),
    costs: () =>
      dialog({
        title: 'Session costs',
        body: html`<div class="form-grid">${field('Estimated', html`<input type="number" min="0" name="estimatedCost" value="${s.estimatedCost}">`)}${field('Committed', html`<input type="number" min="0" name="committedCost" value="${s.committedCost}">`, 'Booked but not yet paid (TRN-93)')}${field('Actual', html`<input type="number" min="0" name="actualCost" value="${s.actualCost ?? ''}">`, 'Leave blank until invoiced')}</div>`,
        onSubmit: (d) => {
          A.setSessionCosts(s.id, d);
          toast('Costs updated');
        },
      }),
  });
}

/** Enrol with prerequisite and clash checks shown before confirming (TRN-78, 79, 82). */
function enrolDialog(s, fixed) {
  const c = course(s.courseId);
  const p = persona();
  const already = new Set(state.enrolments.filter((e) => e.sessionId === s.id && e.status === 'booked').map((e) => e.officerId));
  const candidates = state.officers.filter((o) => !o.civilian && o.status === 'Active' && !already.has(o.id)).sort((a, b) => a.name.localeCompare(b.name));
  const teams = [...new Set(candidates.map((o) => o.team))];
  const check = (oid) => {
    const missing = missingPrerequisites(c, awardsOf(oid), s.start);
    const cl = A.bookingClashes(s.id, oid);
    const blocks = cl.filter((x) => x.level === 'block');
    return { missing, cl, blocks };
  };
  const row = (o) => {
    const r = check(o.id);
    const flag = r.blocks.length ? badge('Clash', 'bad') : r.missing.length ? badge('Missing prerequisite', 'warn') : r.cl.some((x) => x.level === 'warn') ? badge('Check duties', 'warn') : badge('OK', 'ok');
    return html`<label class="check"><input type="checkbox" data-multi name="ids" value="${o.id}" data-team="${o.team}" ${fixed?.includes(o.id) ? 'checked' : ''}> <span>${officerName(o.id)} <span class="muted small">${o.team}</span> ${flag}</span></label>`;
  };
  const { form } = dialog({
    title: `Enrol on ${c.name}`,
    wide: true,
    body: html`
      <p class="muted">${fmtDate(s.start)}${s.end !== s.start ? ` – ${fmtDate(s.end)}` : ''} · ${placesLeft(s, state.enrolments)} places left</p>
      ${fixed
        ? html`<input type="hidden" name="ids" value="${fixed[0]}">`
        : html`<div class="row" style="margin-bottom:8px"><span class="small muted">Select a whole team:</span>${teams.map((t) => html`<button type="button" class="btn btn-sm" data-team-pick="${t}">${t}</button>`)}</div>
          <div class="checks-box" style="max-height:260px">${candidates.map(row)}</div>`}
      <div id="checks" class="section" aria-live="polite"></div>`,
    submit: 'Confirm booking',
    onSubmit: (d) => {
      const ids = Array.isArray(d.ids) ? d.ids : d.ids ? [d.ids] : [];
      if (!ids.length) return 'Choose at least one officer.';
      if (ids.length > placesLeft(s, state.enrolments)) return `Only ${placesLeft(s, state.enrolments)} places are left.`;
      const blocked = ids.filter((oid) => check(oid).blocks.length);
      if (blocked.length) return `Cannot book ${blocked.map(officerName).join(', ')}: see the clashes listed.`;
      A.enrol(s.id, ids);
      toast(`${ids.length} booking${ids.length === 1 ? '' : 's'} confirmed. Notifications sent and duties updated.`);
    },
  });
  const show = () => {
    const ids = fixed || $$('input[name=ids]:checked', form).map((i) => i.value);
    const out = ids.map((oid) => {
      const r = check(oid);
      if (!r.cl.length && !r.missing.length) return html`<div class="alert alert-ok"><div><strong>${officerName(oid)}</strong>: no clashes; rostered duties become TRG.</div></div>`;
      return html`<div class="alert ${r.blocks.length ? 'alert-bad' : r.missing.length || r.cl.some((x) => x.level === 'warn') ? 'alert-warn' : 'alert-info'}"><div><strong>${officerName(oid)}</strong>
        ${r.missing.length ? html`<div>Missing prerequisite: ${r.missing.map((q) => qual(q).name).join(', ')} (TRN-79)</div>` : ''}
        <ul class="small" style="margin:4px 0 0">${r.cl.map((x) => html`<li class="clash-${x.level}">${fmtDate(x.date)}: ${x.text}</li>`)}</ul></div></div>`;
    });
    $('#checks', form).innerHTML = String(html`${ids.length ? html`<h3>Checks against duties and other training (TRN-82) ${ph('scheduling.restDayRule')}</h3>` : ''}${out}`);
  };
  form.addEventListener('change', show);
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-team-pick]');
    if (!b) return;
    $$(`input[name=ids][data-team="${b.dataset.teamPick}"]`, form).forEach((i) => (i.checked = true));
    show();
  });
  show();
}

export { phList };
