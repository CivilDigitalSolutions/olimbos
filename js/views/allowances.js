// Skills allowances across the organisation and the CivHR Excel export (TRN-28 to 32, 37, 40).
import { state, today, persona, officerName, officer, log, save } from '../store.js';
import { html, badge, fmtMonth, money, options, dialog, download, toast, ph, $ } from '../util.js';
import { can } from '../access.js';
import { allowanceOf, skillsOf, actingEnd, gradeOf } from '../model.js';
import { fyStart, monthEnd, addMonths, monthStart, addDays, diffDays } from '../engine/dates.js';
import { levelName } from '../engine/skills.js';
import { buildXlsx } from '../xlsx.js';
import { allowanceBadge, allowancePanel, ALLOWANCE_STATE } from './parts.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  const p = persona();
  const t = today();
  const month = route.query.month || t.slice(0, 7);
  const show = route.query.show || 'eligible';
  const fyStartMonth = Number(state.settings.allowance.fyStartMonth) || 4;
  const from = fyStart(`${month}-01`, fyStartMonth);
  const to = monthEnd(`${month}-01`);
  const months = [];
  for (let d = monthStart(addMonths(t, -12)); d <= monthStart(addMonths(t, 3)); d = addMonths(d, 1)) months.push(d.slice(0, 7));
  const rows = state.officers
    .filter((o) => !o.civilian)
    .map((o) => {
      const a = allowanceOf(o.id, from, to);
      const m = a.months.find((x) => x.month === month) || { amount: 0 };
      return { o, a, m, sk: skillsOf(o.id, to) };
    })
    .filter((r) => show === 'all' || !['ineligible', 'na'].includes(r.a.status.state))
    .sort((x, y) => x.o.name.localeCompare(y.o.name));
  const total = rows.reduce((n, r) => n + r.m.amount, 0);

  root.innerHTML = String(html`
    <div class="page-head">
      <div><h1>Skills allowances</h1><div class="muted">${p.role === 'civhr' ? 'Read-only for CivHR (TRN-37).' : 'Worked out from approved qualifications, levels, probation, sickness and the cap.'}</div></div>
      <div class="actions">${can(p, 'exportAllowances') ? html`<button class="btn btn-primary" data-act="export">Excel export for CivHR</button>` : ''}</div>
    </div>
    <div class="alert alert-info"><div>Basis: <strong>${state.settings.allowance.basis === 'level' ? 'skills level reached' : 'each approved qualification'}</strong> ${ph('allowance.basis')} · pro-rata ${ph('allowance.proRata')} · cap ${money(state.settings.allowance.capAmount, 0)} per ${state.settings.allowance.capPeriod === 'lifetime' ? 'officer' : 'financial year'} ${ph('allowance.capAmount')} · payment export due on day ${state.settings.allowance.exportDay} ${ph('allowance.exportDay')}. <a href="#/settings">Change the rules</a> and every figure here updates.</div></div>
    <form class="filters" id="f">
      <label>Month<select name="month">${options(months.map((m) => [m, fmtMonth(m)]), month)}</select></label>
      <label>Show<select name="show">${options([['eligible', 'Officers with an allowance status'], ['all', 'All officers, including not eligible']], show)}</select></label>
    </form>
    <div class="table-wrap" data-officer-search="Search officers"><table class="tbl">
      <thead><tr><th>Officer</th><th>Staff no</th><th>TACOS</th><th>Skills level</th><th class="num">Annual rate</th><th class="num">${fmtMonth(month)}</th><th class="num">Year to date</th><th>Status</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${rows.map(
        (r) => html`<tr><td>${r.o.civilian ? officerName(r.o.id) : html`<a href="#/officer/${r.o.id}">${officerName(r.o.id)}</a>`}</td><td class="mono">${r.o.staffNo}</td><td>${r.o.tacos}</td>
          <td>${r.sk ? levelName(r.sk.framework, r.sk.current) : '—'}</td><td class="num">${money(r.a.annualNow || 0, 0)}</td><td class="num"><strong>${money(r.m.amount)}</strong></td><td class="num">${money(r.m.periodToDate || 0)}</td>
          <td>${allowanceBadge(r.a.status.state)}<div class="small muted">${r.a.status.reason}</div></td>
          <td><button class="btn btn-sm" data-act="detail" data-officer="${r.o.id}">Breakdown</button></td></tr>`,
      )}</tbody>
      <tfoot><tr><td colspan="5">Total for ${fmtMonth(month)}</td><td class="num">${money(total)}</td><td colspan="3"></td></tr></tfoot>
    </table></div>`);

  const f = $('#f', root);
  f.addEventListener('change', () => {
    location.hash = `#/allowances?${new URLSearchParams(new FormData(f)).toString()}`;
  });
  bindCommon(root, {
    detail: (b) => {
      dialog({ title: `Allowance: ${officerName(b.dataset.officer)}`, wide: true, body: allowancePanel(b.dataset.officer), submit: null, cancel: 'Close' });
    },
    export: () => {
      const header = ['Staff number', 'Name', 'Rank', 'TACOS', 'Skills level', 'Annual rate', `Amount ${fmtMonth(month)}`, 'Year to date', 'Days paid', 'Days suspended', 'Days paused (acting up)', 'Status', 'Notes'];
      const data = state.officers
        .filter((o) => !o.civilian)
        .map((o) => {
          const a = allowanceOf(o.id, from, to);
          const m = a.months.find((x) => x.month === month) || {};
          const sk = skillsOf(o.id, to);
          return [o.staffNo, o.name, o.rank, o.tacos, sk ? sk.current : '', a.annualNow || 0, m.amount || 0, m.periodToDate || 0, m.paidDays || 0, m.suspendedDays || 0, m.actingDays || 0, ALLOWANCE_STATE[a.status.state]?.[0] || a.status.state, a.status.reason];
        });
      const rules = [
        ['Rule', 'Value', 'Status'],
        ['Basis', state.settings.allowance.basis, state.confirmed['allowance.basis'] ? 'Confirmed' : 'PLACEHOLDER'],
        ['Pro-rata', state.settings.allowance.proRata, state.confirmed['allowance.proRata'] ? 'Confirmed' : 'PLACEHOLDER'],
        ['Cap', state.settings.allowance.capAmount, state.confirmed['allowance.capAmount'] ? 'Confirmed' : 'PLACEHOLDER'],
        ['Cap period', state.settings.allowance.capPeriod, state.confirmed['allowance.capPeriod'] ? 'Confirmed' : 'PLACEHOLDER'],
        ['Sickness grace days', state.settings.allowance.sicknessGraceDays, state.confirmed['allowance.sicknessGraceDays'] ? 'Confirmed' : 'PLACEHOLDER'],
        ['Removal after days', state.settings.allowance.removalAfterDays, state.confirmed['allowance.removalAfterDays'] ? 'Confirmed' : 'PLACEHOLDER'],
        ['Skills allowance while acting up', state.settings.actingUp.allowanceDuringActing, state.confirmed['actingUp.allowanceDuringActing'] ? 'Confirmed' : 'PLACEHOLDER'],
        ['Produced', today(), ''],
        ['Demo data', 'Made-up people and figures', ''],
      ];
      // Acting up in the month, officers and police staff, for acting pay (a payroll matter)
      const mStart = `${month}-01`;
      const mEnd = addDays(addMonths(mStart, 1), -1);
      const acting = [
        ['Staff number', 'Name', 'Officer or staff', 'Substantive grade', 'Acting as', 'From', 'To', `Days acting in ${fmtMonth(month)}`, 'Reason', 'Approved by'],
        ...state.actings
          .filter((a) => a.from <= mEnd && (!actingEnd(a) || actingEnd(a) >= mStart))
          .map((a) => {
            const o = officer(a.officerId);
            const first = a.from > mStart ? a.from : mStart;
            const last = actingEnd(a) && actingEnd(a) < mEnd ? actingEnd(a) : mEnd;
            return [o.staffNo, o.name, o.civilian ? 'Police staff' : 'Police officer', gradeOf(o), a.grade, a.from, actingEnd(a) || 'Open-ended', diffDays(first, last) + 1, a.reason, officerName(a.approvedBy)];
          }),
      ];
      download(buildXlsx([{ name: `Allowances ${month}`, rows: [header, ...data] }, { name: 'Acting up', rows: acting }, { name: 'Rules used', rows: rules }]), `skills-allowances-${month}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      log('Allowance export downloaded', `${month} for CivHR`);
      save();
      toast('Excel file downloaded');
    },
  });
}

export { badge };
