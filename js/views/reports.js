// Reports: training per officer (TRN-36), evaluation statistics (TRN-18), records retention (TRN-103).
import { state, today, persona, officerName } from '../store.js';
import { html, badge, money, table, download, toast, ph, phList } from '../util.js';
import { visibleOfficerIds } from '../access.js';
import { course, session } from '../model.js';
import { evaluationStats } from '../engine/budget.js';
import { costPerOfficer } from '../engine/budget.js';
import { buildXlsx } from '../xlsx.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  const p = persona();
  const tab = route.query.tab || (p.role === 'civhr' ? 'allowance' : 'training');
  const visible = visibleOfficerIds(state, p, today());
  const officers = state.officers.filter((o) => !o.civilian && visible.has(o.id) && o.id !== (p.role === 'supervisor' ? p.officerId : ''));
  const training = officers.map((o) => {
    const ens = state.enrolments.filter((e) => e.officerId === o.id);
    const att = ens.filter((e) => ['attended', 'completed', 'failed'].includes(e.status));
    const cost = att.reduce((n, e) => {
      const s = session(e.sessionId);
      const { each } = costPerOfficer(s, state.enrolments);
      return n + each;
    }, 0);
    return { o, courses: att.length, completed: ens.filter((e) => e.status === 'completed').length, dna: ens.filter((e) => e.status === 'did-not-attend').length, hours: att.reduce((n, e) => n + (Number(e.hours) || 0), 0), cost };
  });
  const tabs = [
    ['training', 'Training per officer'],
    ['courses', 'Courses: attendance, cost and evaluation'],
    ['retention', 'Records retention'],
  ];
  let body;
  if (tab === 'courses') {
    body = html`${state.courses.map((c) => {
      const sess = state.sessions.filter((s) => s.courseId === c.id && s.status !== 'cancelled');
      const ens = state.enrolments.filter((e) => sess.some((s) => s.id === e.sessionId));
      const ev = state.evaluations.filter((e) => e.courseId === c.id);
      const stats = evaluationStats(ev, state.evalQuestions);
      const agree = stats.filter((s) => s.agreePct != null);
      const cost = sess.reduce((n, s) => n + Number(s.actualCost ?? s.estimatedCost ?? 0), 0);
      return { c, sess, ens, ev, agree, cost };
    }).filter((x) => x.sess.length).map((x) => html`<tr><td><a href="#/course/${x.c.id}">${x.c.name}</a></td><td class="num">${x.sess.length}</td><td class="num">${x.ens.filter((e) => ['attended', 'completed', 'failed'].includes(e.status)).length}</td><td class="num">${x.ens.filter((e) => e.status === 'did-not-attend').length}</td><td class="num">${money(x.cost, 0)}</td><td class="num">${x.ev.length}</td><td class="num">${x.agree.length ? `${Math.round(x.agree.reduce((n, s) => n + s.agreePct, 0) / x.agree.length)}%` : '—'}</td><td>${x.ev.some((e) => e.negative) ? badge(`${x.ev.filter((e) => e.negative).length} negative`, 'bad') : ''}</td></tr>`)}`;
    body = html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Course</th><th class="num">Sessions</th><th class="num">Attended</th><th class="num">Did not attend</th><th class="num">Cost</th><th class="num">Evaluations</th><th class="num">Average agree</th><th>Flags</th></tr></thead><tbody>${body}</tbody></table></div>`;
  } else if (tab === 'retention') {
    body = html`<section class="card"><h2>Retention and disposal rules ${phList('retention')}</h2>
      <p class="hint">Sample rules (TRN-103). Records past their retention date would be listed for review and disposal; disposal itself is logged in the audit trail, which keeps the record's reference but not its content.</p>
      ${table(['Record category', 'Keep for', 'From'], state.retention.map((r) => [r.category, `${r.years} years`, r.from]))}
      <p class="section"><a href="#/settings/config">Edit retention rules</a></p></section>`;
  } else {
    body = html`<p><button class="btn" data-act="export">Download as Excel</button></p>
      ${table(
        ['Officer', 'Team', 'Courses attended', 'Completed', 'Did not attend', 'Hours', 'Training cost'],
        training.map((r) => [html`<a href="#/officer/${r.o.id}">${officerName(r.o.id)}</a>`, r.o.team, r.courses, r.completed, r.dna ? badge(String(r.dna), 'warn') : 0, r.hours, money(r.cost)]),
        { search: 'Search officers' },
      )}`;
  }
  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Reports</h1><div class="muted">${p.role === 'supervisor' ? 'For your team.' : 'Across the organisation.'} Budget and expenditure are under <a href="#/budget">Budget</a>; the printable history is on each officer's record.</div></div></div>
    <nav class="subtabs">${tabs.map(([k, l]) => html`<a href="#/reports?tab=${k}" class="${tab === k ? 'active' : ''}">${l}</a>`)}</nav>
    ${body}`);
  bindCommon(root, {
    export: () => {
      download(buildXlsx([{ name: 'Training per officer', rows: [['Staff number', 'Name', 'Team', 'Courses attended', 'Completed', 'Did not attend', 'Hours', 'Cost'], ...training.map((r) => [r.o.staffNo, r.o.name, r.o.team, r.courses, r.completed, r.dna, r.hours, Math.round(r.cost * 100) / 100])] }]), 'training-per-officer.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      toast('Excel file downloaded');
    },
  });
}

export { course, ph };
