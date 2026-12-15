// Examinations: scheduling, results, grading types, re-sits and escalation (TRN-70 to 75).
import { state, today, persona, officerName } from '../store.js';
import { html, badge, fmtDate, options, field, dialog, toast, table, raw, ph } from '../util.js';
import { can } from '../access.js';
import { intake, stage } from '../model.js';
import { GRADING, attemptsFor, academicAverage, failureExceptions } from '../engine/exams.js';
import * as A from '../actions.js';
import { officerLink } from './parts.js';
import { bindCommon } from './handlers.js';

function candidates(ex) {
  const ids = new Set(ex.officerIds);
  if (ex.intakeId) for (const p of state.probationers.filter((x) => x.intakeId === ex.intakeId)) ids.add(p.officerId);
  return [...ids];
}

export function render(root, route) {
  const p = persona();
  const manage = can(p, 'manageExams');
  const threshold = Number(state.settings.exams.escalateAfterFails);
  const fails = failureExceptions({ exams: state.exams, results: state.results, threshold });
  const sel = route.query.exam;
  const exams = [...state.exams].sort((a, b) => (a.date < b.date ? 1 : -1));
  const probs = state.probationers.filter((x) => !x.outcome);
  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Examinations</h1><div class="muted">Academic training for probationer intakes and individual officers.</div></div>
      <div class="actions">${manage ? html`<button class="btn btn-primary" data-act="new-exam">Schedule an exam</button>` : ''}</div></div>
    ${fails.length
      ? html`<div class="alert alert-bad"><div><strong>Repeated failures (${threshold}+ fails, not yet passed) ${ph('exams.escalateAfterFails')}</strong>
        <ul>${fails.map((f) => html`<li>${officerLink(f.officerId)}: ${f.exam.name}, ${f.fails} failed attempts. ${manage ? html`<button class="btn btn-sm" data-act="resit" data-exam="${f.exam.id}" data-officer="${f.officerId}">Schedule re-sit</button>` : ''} <a href="#/pdp/${f.officerId}?tab=boards">Escalate to a board</a></li>`)}</ul></div></div>`
      : ''}
    <section class="card"><h2>Exams</h2>
      ${table(
        ['Exam', 'Date', 'For', 'Grading', 'Pass mark', 'Average', 'Results', ''],
        exams.map((ex) => {
          const who = candidates(ex);
          const base = ex.resitOf || ex.id;
          const done = who.filter((oid) => attemptsFor(state.results, base, oid).length).length;
          return [
            html`<strong>${ex.name}</strong>${ex.resitOf ? html` ${badge('Re-sit', 'warn')}` : ''}${ex.stageId ? html`<div class="small muted">${stage(ex.stageId)?.name} stage</div>` : ''}`,
            fmtDate(ex.date),
            ex.intakeId ? intake(ex.intakeId)?.ref : who.map((x) => html`<div>${officerName(x)}</div>`),
            GRADING[ex.grading],
            ex.passMark != null ? `${ex.passMark}${ex.grading === 'percentage' ? '%' : ex.maxScore ? ` / ${ex.maxScore}` : ''}` : '—',
            ex.contributes ? badge('Counts', 'info') : html`<span class="muted small">No</span>`,
            `${done} of ${who.length}`,
            manage ? html`<button class="btn btn-sm" data-act="results" data-exam="${ex.id}">Record results</button>` : '',
          ];
        }),
      )}
    </section>
    <section class="card section"><h2>Probationer academic averages</h2>
      <p class="hint">Average of the latest ${ph('exams.resitScoreUsed')} percentage score in exams marked as counting (TRN-73).</p>
      ${table(
        ['Probationer', 'Average', 'Exams counted', 'Failed attempts'],
        probs.map((pr) => {
          const myExams = state.exams.filter((e) => !e.resitOf && (e.officerIds.includes(pr.officerId) || e.intakeId === pr.intakeId));
          const avg = academicAverage({ exams: myExams, results: state.results, officerId: pr.officerId, rule: state.settings.exams.resitScoreUsed });
          const f = state.results.filter((r) => r.officerId === pr.officerId && r.outcome === 'fail').length;
          return [html`<a href="#/pdp/${pr.officerId}?tab=exams">${officerName(pr.officerId)}</a>`, avg.average != null ? `${avg.average}%` : '—', avg.used.length, f ? badge(String(f), f >= threshold ? 'bad' : 'warn') : '0'];
        }),
        { search: 'Search probationers' },
      )}
    </section>`);

  bindCommon(root, {
    'new-exam': () => examDialog(),
    resit: (b) => {
      const ex = state.exams.find((x) => x.id === b.dataset.exam);
      examDialog({ ...ex, name: `${ex.name} (re-sit)`, resitOf: ex.id, officerIds: [b.dataset.officer], intakeId: null, contributes: false });
    },
    results: (b) => {
      const ex = state.exams.find((x) => x.id === b.dataset.exam);
      const base = ex.resitOf || ex.id;
      const who = candidates(ex);
      const input = (oid) => {
        if (ex.grading === 'passfail' || ex.grading === 'competency') return html`<select name="r-${oid}"><option value="">—</option>${options([['pass', ex.grading === 'passfail' ? 'Pass' : 'Competent'], ['fail', ex.grading === 'passfail' ? 'Fail' : 'Not yet competent']])}</select>`;
        return html`<input type="number" name="r-${oid}" min="0" max="${ex.maxScore || 100}" step="0.5" style="width:90px">`;
      };
      dialog({
        title: `Results: ${ex.name}`,
        wide: true,
        body: html`<p class="hint">${GRADING[ex.grading]}${ex.passMark != null ? `, pass mark ${ex.passMark}` : ''}. Each entry is a new attempt; earlier attempts are kept (TRN-74).</p>
          ${table(['Officer', 'Previous attempts', 'New result'], who.map((oid) => [officerName(oid), attemptsFor(state.results, base, oid).map((a) => html`<div class="small">#${a.attempt}: ${a.score} ${badge(a.outcome, a.outcome === 'pass' ? 'ok' : 'bad')}</div>`), input(oid)]), { search: 'Search officers' })}`,
        submit: 'Save results',
        onSubmit: (d) => {
          let n = 0;
          for (const oid of who) {
            const v = d[`r-${oid}`];
            if (v !== '' && v != null) {
              A.recordResult(ex.id, oid, ex.grading === 'passfail' || ex.grading === 'competency' ? v : Number(v));
              n++;
            }
          }
          toast(`${n} result${n === 1 ? '' : 's'} recorded`);
        },
      });
    },
  });
}

function examDialog(pre = {}) {
  dialog({
    title: pre.resitOf ? 'Schedule a re-sit' : 'Schedule an exam',
    wide: true,
    body: html`<div class="form-grid">
      ${field('Name', html`<input name="name" required value="${pre.name || ''}">`)}
      ${field('Date', html`<input type="date" name="date" required value="${today()}">`)}
      ${field('Grading (TRN-72)', html`<select name="grading">${options(Object.entries(GRADING), pre.grading || 'percentage')}</select>`)}
      ${field('Pass mark', html`<input type="number" name="passMark" value="${pre.passMark ?? state.settings.exams.defaultPassMark}">`, raw(`Default ${state.settings.exams.defaultPassMark} ${ph('exams.defaultPassMark')}`))}
      ${field('Maximum score (numerical only)', html`<input type="number" name="maxScore" value="${pre.maxScore || ''}">`)}
      ${field('Programme stage', html`<select name="stageId"><option value="">None</option>${options(state.stages.map((s) => [s.id, s.name]), pre.stageId)}</select>`)}
      ${field('Intake', html`<select name="intakeId"><option value="">Individual officers</option>${options(state.intakes.map((i) => [i.id, i.ref]), pre.intakeId)}</select>`)}
    </div>
    <div class="field"><span class="field-label">Or individual officers</span><div class="checks-box" data-officer-search="Search officers">${state.officers.filter((o) => !o.civilian).map((o) => html`<label class="check"><input type="checkbox" data-multi name="officerIds" value="${o.id}" ${(pre.officerIds || []).includes(o.id) ? 'checked' : ''}> ${officerName(o.id)}</label>`)}</div></div>
    <label class="check"><input type="checkbox" name="contributes" ${pre.contributes ? 'checked' : ''}> Counts towards the academic average (TRN-73)</label>
    <input type="hidden" name="resitOf" value="${pre.resitOf || ''}">`,
    submit: 'Schedule',
    onSubmit: (d) => {
      if (!d.intakeId && !d.officerIds?.length) return 'Choose an intake or at least one officer.';
      A.createExam(d);
      toast('Exam scheduled; candidates have been told');
    },
  });
}
