// Officer list, limited to the records this role may see (TRN-35, TRN-97).
import { state, today, persona, officerName } from '../store.js';
import { html, badge, options, $ } from '../util.js';
import { visibleOfficerIds } from '../access.js';
import { allowanceOf, qualsOf, skillsOf, probationerOf, currentStage } from '../model.js';
import { allowanceBadge } from './parts.js';
import { levelName } from '../engine/skills.js';

export function render(root, route) {
  const p = persona();
  const ids = visibleOfficerIds(state, p, today());
  const q = route.query;
  const list = state.officers.filter((o) => ids.has(o.id) && !o.civilian && o.id !== (p.role === 'tutor' || p.role === 'supervisor' ? p.officerId : ''));
  const teams = [...new Set(list.map((o) => o.team))].sort();
  const text = (q.q || '').toLowerCase();
  const rows = list
    .filter((o) => (!text || `${o.name} ${o.staffNo}`.toLowerCase().includes(text)) && (!q.team || o.team === q.team) && (!q.rank || o.rank === q.rank) && (!q.tacos || o.tacos === q.tacos))
    .sort((a, b) => a.name.localeCompare(b.name));

  root.innerHTML = String(html`
    <div class="page-head"><div><h1>${p.role === 'tutor' ? 'My probationers' : 'Officers'}</h1><div class="muted">${p.role === 'civhr' ? 'Allowance view (read-only).' : p.role === 'tutor' || p.role === 'supervisor' ? 'Officers you are responsible for.' : 'Everyone in the organisation.'} Officer details would come from the existing officer profile table (TRN-96).</div></div></div>
    <form class="filters" id="f">
      <label>Search<input name="q" value="${q.q || ''}" placeholder="Name or staff number"></label>
      <label>Team<select name="team"><option value="">All</option>${options(teams.map((t) => [t, t]), q.team)}</select></label>
      <label>Rank<select name="rank"><option value="">All</option>${options([['PC', 'Constable'], ['Sgt', 'Sergeant'], ['Insp', 'Inspector']], q.rank)}</select></label>
      <label>TACOS<select name="tacos"><option value="">All</option>${options([['New', 'New'], ['Old', 'Old']], q.tacos)}</select></label>
    </form>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Officer</th><th>Staff no</th><th>Team</th><th>TACOS</th><th>Skills level</th><th>Allowance</th>${p.role === 'civhr' ? '' : html`<th>Qualifications</th>`}</tr></thead>
      <tbody>${rows.map((o) => {
        const pr = probationerOf(o.id);
        const sk = skillsOf(o.id);
        const a = allowanceOf(o.id);
        const qs = qualsOf(o.id);
        const exp = qs.filter((x) => x.status === 'expired').length;
        const soon = qs.filter((x) => x.status === 'expiring').length;
        return html`<tr>
          <td><a href="#/officer/${o.id}">${officerName(o.id)}</a> ${pr && !pr.outcome ? badge(`Probationer · ${currentStage(pr)?.name}`, 'info') : ''}</td>
          <td class="mono">${o.staffNo}</td><td>${o.team}</td><td>${o.tacos}</td>
          <td>${sk ? levelName(sk.framework, sk.current) : '—'} ${sk?.readyForProgression ? badge('Ready to progress', 'info') : ''}</td>
          <td>${allowanceBadge(a.status.state)}</td>
          ${p.role === 'civhr' ? '' : html`<td>${qs.filter((x) => ['valid', 'expiring'].includes(x.status)).length} held ${exp ? badge(`${exp} expired`, 'bad') : ''} ${soon ? badge(`${soon} expiring`, 'warn') : ''}</td>`}
        </tr>`;
      })}</tbody>
    </table></div>`);
  const f = $('#f', root);
  f.addEventListener('submit', (e) => e.preventDefault());
  f.addEventListener('input', () => {
    const active = document.activeElement?.name;
    const qs = new URLSearchParams([...new FormData(f)].filter(([, v]) => v)).toString();
    history.replaceState(null, '', `#/officers${qs ? `?${qs}` : ''}`);
    render(root, { ...route, query: Object.fromEntries(new URLSearchParams(qs)) });
    const el = active && $(`[name=${active}]`, root);
    if (el) {
      el.focus();
      if (el.name === 'q') el.setSelectionRange(el.value.length, el.value.length);
    }
  });
}
