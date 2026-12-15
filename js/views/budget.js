// Training budget: allocation, commitments, actuals, remaining, expenditure reports (TRN-91 to 95).
import { state, today, persona } from '../store.js';
import { html, fmtDate, money, options, dialog, field, toast, download, $ } from '../util.js';
import { can } from '../access.js';
import { course } from '../model.js';
import { budgetPosition, expenditureBy } from '../engine/budget.js';
import { fyStart, fyLabel, addMonths } from '../engine/dates.js';
import { buildXlsx } from '../xlsx.js';
import * as A from '../actions.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  const p = persona();
  const fsm = Number(state.settings.allowance.fyStartMonth) || 4;
  const cur = fyStart(today(), fsm);
  const fy = route.query.fy || cur;
  const fys = [addMonths(cur, -12), cur, addMonths(cur, 12)];
  const alloc = state.budgets.find((b) => b.fy === fy)?.allocation || 0;
  const pos = budgetPosition({ allocation: alloc, sessions: state.sessions, fy, fyStartMonth: fsm });
  const sessions = state.sessions.filter((s) => fyStart(s.start, fsm) === fy).sort((a, b) => (a.start < b.start ? -1 : 1));
  const by = expenditureBy({ sessions: state.sessions, enrolments: state.enrolments, courses: state.courses, officers: state.officers, fy, fyStartMonth: fsm });
  const used = pos.allocation ? Math.min(100, Math.round(((pos.actual + pos.committed) / pos.allocation) * 100)) : 0;
  const breakdown = (title, map) => html`<section class="card"><h2>${title}</h2><div class="table-wrap"><table class="tbl"><tbody>${[...map.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => html`<tr><td>${k}</td><td class="num">${money(v)}</td></tr>`)}</tbody></table></div></section>`;

  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Training budget</h1><div class="muted">Financial year ${fyLabel(fy)} · starts ${fmtDate(fy)}</div></div>
      <div class="actions">
        ${can(p, 'manageBudget') ? html`<button class="btn" data-act="alloc">Set approved budget</button>` : ''}
        <button class="btn btn-primary" data-act="export">Expenditure report (Excel)</button>
      </div></div>
    <form class="filters" id="f"><label>Financial year<select name="fy">${options(fys.map((x) => [x, fyLabel(x)]), fy)}</select></label></form>
    <div class="grid grid-4">
      <div class="stat"><div class="label">Approved budget</div><div class="value">${money(pos.allocation, 0)}</div></div>
      <div class="stat"><div class="label">Committed (booked, not yet paid)</div><div class="value">${money(pos.committed, 0)}</div></div>
      <div class="stat"><div class="label">Actual spend</div><div class="value">${money(pos.actual, 0)}</div></div>
      <div class="stat ${pos.remaining < 0 ? 'tone-bad' : 'tone-ok'}"><div class="label">Remaining</div><div class="value">${money(pos.remaining, 0)}</div><div class="sub">${used}% committed or spent</div></div>
    </div>
    <div class="bar section" role="img" aria-label="${used}% of the budget committed or spent"><span style="width:${used}%"></span></div>
    <section class="card section"><h2>Sessions this year</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Course</th><th>Provider</th><th class="num">Estimated</th><th class="num">Committed</th><th class="num">Actual</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${sessions.map((s) => {
        const c = course(s.courseId);
        return html`<tr><td class="nowrap">${fmtDate(s.start)}</td><td><a href="#/session/${s.id}">${c.name}</a>${s.status === 'cancelled' ? ' (cancelled)' : ''}</td><td>${c.provider}</td><td class="num">${money(s.estimatedCost, 0)}</td><td class="num">${s.actualCost == null && s.status !== 'cancelled' ? money(s.committedCost, 0) : '—'}</td><td class="num">${s.actualCost == null ? '—' : money(s.actualCost, 0)}</td>
          <td>${can(p, 'manageBudget') || can(p, 'manageSessions') ? html`<button class="btn btn-sm" data-act="costs" data-id="${s.id}">Edit</button>` : ''}</td></tr>`;
      })}</tbody></table></div>
    </section>
    <div class="grid grid-2 section">
      ${breakdown('By course', by.course)}
      ${breakdown('By provider', by.provider)}
      ${breakdown('By training category', by.category)}
      ${breakdown('By officer (session cost shared among attendees)', by.officer)}
    </div>`);
  $('#f', root).addEventListener('change', (e) => (location.hash = `#/budget?fy=${e.target.value}`));
  bindCommon(root, {
    alloc: () =>
      dialog({
        title: `Approved training budget ${fyLabel(fy)}`,
        body: field('Allocation', html`<input type="number" min="0" step="1000" name="a" value="${alloc}" required>`),
        onSubmit: (d) => {
          A.setAllocation(fy, d.a);
          toast('Budget updated');
        },
      }),
    costs: (b) => {
      const s = state.sessions.find((x) => x.id === b.dataset.id);
      dialog({
        title: `Costs: ${course(s.courseId).name}, ${fmtDate(s.start)}`,
        body: html`<div class="form-grid">${field('Estimated', html`<input type="number" min="0" name="estimatedCost" value="${s.estimatedCost}">`)}${field('Committed', html`<input type="number" min="0" name="committedCost" value="${s.committedCost}">`)}${field('Actual', html`<input type="number" min="0" name="actualCost" value="${s.actualCost ?? ''}">`, 'Blank until invoiced')}</div>`,
        onSubmit: (d) => {
          A.setSessionCosts(s.id, d);
          toast('Costs updated');
        },
      });
    },
    export: () => {
      const sheet = (name, map) => ({ name, rows: [[name.replace('By ', ''), 'Expenditure'], ...[...map.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v * 100) / 100])] });
      const sum = { name: 'Summary', rows: [['Item', 'Amount'], ['Approved budget', pos.allocation], ['Committed', pos.committed], ['Actual', pos.actual], ['Remaining', pos.remaining]] };
      const sess = { name: 'Sessions', rows: [['Date', 'Course', 'Provider', 'Category', 'Estimated', 'Committed', 'Actual', 'Status'], ...sessions.map((s) => { const c = course(s.courseId); return [s.start, c.name, c.provider, c.category, s.estimatedCost, s.committedCost, s.actualCost ?? '', s.status]; })] };
      download(buildXlsx([sum, sess, sheet('By officer', by.officer), sheet('By course', by.course), sheet('By provider', by.provider), sheet('By category', by.category)]), `training-expenditure-${fyLabel(fy).replace('/', '-')}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      toast('Excel file downloaded');
    },
  });
}
