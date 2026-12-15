// People list: officers and police staff, limited to the records this role may see (TRN-35, TRN-97).
import { state, today, persona, officerName } from '../store.js';
import { html, badge, options, $, liveFilter, fmtDate } from '../util.js';
import { visibleOfficerIds } from '../access.js';
import { allowanceOf, qualsOf, skillsOf, probationerOf, currentStage, serviceStatus, gradeOf, actingOn, staffProbationEnd } from '../model.js';
import { RANKS, STAFF_BANDS } from '../defaults.js';
import { allowanceBadge } from './parts.js';
import { levelName } from '../engine/skills.js';

export function render(root, route) {
  const p = persona();
  const ids = visibleOfficerIds(state, p, today());
  const q = route.query;
  const list = state.officers.filter((o) => ids.has(o.id) && o.id !== (p.role === 'tutor' || p.role === 'supervisor' ? p.officerId : ''));
  const teams = [...new Set(list.map((o) => o.team))].sort();
  const text = (q.q || '').toLowerCase();
  const rows = list
    .filter(
      (o) =>
        (!text || `${o.name} ${o.staffNo} ${o.team}`.toLowerCase().includes(text)) &&
        (!q.type || (q.type === 'staff') === !!o.civilian) &&
        (!q.team || o.team === q.team) &&
        (!q.grade || gradeOf(o) === q.grade) &&
        (!q.tacos || (!o.civilian && o.tacos === q.tacos)) &&
        (!q.status || serviceStatus(o) === q.status) &&
        (!q.acting || !!actingOn(o.id)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  root.innerHTML = String(html`
    <div class="page-head"><div><h1>${p.role === 'tutor' ? 'My probationers' : p.role === 'supervisor' ? 'My team' : p.role === 'civhr' ? 'Officers' : 'People'}</h1><div class="muted">${p.role === 'civhr' ? 'Allowance view (read-only).' : p.role === 'tutor' || p.role === 'supervisor' ? 'People you are responsible for.' : 'Everyone in the organisation: police officers and police staff. Each person is Substantive or a Probationer, and can act up into a higher rank or band.'} Details would come from the existing officer and staff profile tables (TRN-96).</div></div></div>
    <form class="filters" id="f">
      <label>Search<input name="q" value="${q.q || ''}" placeholder="Name, staff number or team"></label>
      ${p.role === 'civhr' ? '' : html`<label>Type<select name="type"><option value="">Officers and staff</option>${options([['officer', 'Police officers'], ['staff', 'Police staff']], q.type)}</select></label>`}
      <label>Status<select name="status"><option value="">All</option>${options([['substantive', 'Substantive'], ['probationer', 'Probationer']], q.status)}</select></label>
      <label>Team<select name="team"><option value="">All</option>${options(teams.map((t) => [t, t]), q.team)}</select></label>
      <label>Rank or band<select name="grade"><option value="">All</option><optgroup label="Ranks">${options(RANKS.filter(([r]) => list.some((o) => o.rank === r)), q.grade)}</optgroup>${p.role === 'civhr' ? '' : html`<optgroup label="Staff bands">${options(STAFF_BANDS.filter((b) => list.some((o) => o.band === b)).map((b) => [b, b]), q.grade)}</optgroup>`}</select></label>
      <label>Acting up<select name="acting"><option value="">Any</option>${options([['yes', 'Acting up now']], q.acting)}</select></label>
      <label>TACOS<select name="tacos"><option value="">All</option>${options([['New', 'New'], ['Old', 'Old']], q.tacos)}</select></label>
    </form>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Name</th><th>Rank or band</th><th>Status</th><th>Staff no</th><th>Team</th><th>TACOS</th><th>Skills level</th><th>Allowance</th>${p.role === 'civhr' ? '' : html`<th>Qualifications</th>`}</tr></thead>
      <tbody>${rows.map((o) => {
        const pr = probationerOf(o.id);
        const sk = o.civilian ? null : skillsOf(o.id);
        const act = actingOn(o.id);
        const a = allowanceOf(o.id);
        const qs = qualsOf(o.id);
        const exp = qs.filter((x) => x.status === 'expired').length;
        const soon = qs.filter((x) => x.status === 'expiring').length;
        return html`<tr>
          <td><a href="#/officer/${o.id}">${officerName(o.id)}</a>${o.civilian ? html`<div class="small muted">Police staff</div>` : ''}</td>
          <td class="nowrap">${gradeOf(o)}${act ? html`<div>${badge(`Acting ${act.grade}`, 'info')}</div>` : ''}</td>
          <td>${serviceStatus(o) === 'probationer'
            ? html`${badge('Probationer', 'info')}${pr && !pr.outcome ? html` <a class="small" href="#/pdp/${o.id}">${currentStage(pr)?.name} stage</a>` : o.civilian ? html`<div class="small muted">ends ${fmtDate(staffProbationEnd(o))}</div>` : ''}`
            : badge('Substantive', 'ok')}</td>
          <td class="mono">${o.staffNo}</td><td>${o.team}</td><td>${o.civilian ? html`<span class="muted">—</span>` : o.tacos}</td>
          <td>${sk ? levelName(sk.framework, sk.current) : '—'} ${sk?.readyForProgression ? badge('Ready to progress', 'info') : ''}</td>
          <td>${o.civilian ? html`<span class="muted">—</span>` : allowanceBadge(a.status.state)}</td>
          ${p.role === 'civhr' ? '' : html`<td>${qs.filter((x) => ['valid', 'expiring'].includes(x.status)).length} held ${exp ? badge(`${exp} expired`, 'bad') : ''} ${soon ? badge(`${soon} expiring`, 'warn') : ''}</td>`}
        </tr>`;
      })}</tbody>
    </table></div>`);
  liveFilter($('#f', root), (query) => {
    const q = new URLSearchParams(query).toString();
    history.replaceState(null, '', `#/officers${q ? `?${q}` : ''}`);
    render(root, { ...route, query });
  });
}
