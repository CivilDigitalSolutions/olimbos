// Qualifications: approvals (TRN-25), certificate verification (TRN-13), expiry (TRN-19, 90),
// catalogue with validity and renewal (TRN-86), and the skills frameworks (TRN-22, 23, 88).
import { state, today, persona, officerName } from '../store.js';
import { html, badge, fmtDate, money, table, empty, ph, phList } from '../util.js';
import { can } from '../access.js';
import { qual, qualsOf, skillsOf } from '../model.js';
import { diffDays } from '../engine/dates.js';
import { officerLink, qualBadge, certBadge } from './parts.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  const p = persona();
  const tab = route.query.tab || 'approvals';
  const t = today();
  const pending = state.awards.filter((a) => a.approval === 'pending');
  const certs = state.awards.filter((a) => a.certificate?.status === 'pending' && a.approval !== 'pending');
  const risk = [];
  for (const o of state.officers.filter((x) => !x.civilian && x.status === 'Active'))
    for (const q of qualsOf(o.id)) if (['expiring', 'expired', 'withdrawn', 'suspended'].includes(q.status)) risk.push({ o, q });
  risk.sort((a, b) => ((a.q.award.expiryDate || '') < (b.q.award.expiryDate || '') ? -1 : 1));

  const tabs = [
    ['approvals', `Approvals (${pending.length + certs.length})`],
    ['expiry', `Expiry and impact (${risk.length})`],
    ['catalogue', 'Qualification catalogue'],
    ['frameworks', 'Skills frameworks'],
  ];
  let body;
  if (tab === 'approvals') {
    body = html`
      <section class="card"><h2>Waiting for approval</h2>
        <p class="hint">Qualifications from completed courses, recorded manually, or from an external process such as Armed Response. Only approved qualifications count towards the skills matrix and allowance (TRN-25).</p>
        ${table(
          ['Officer', 'Qualification', 'Source', 'Awarded', 'Certificate', ''],
          pending.map((a) => [
            officerLink(a.officerId),
            html`${qual(a.qualId).name}${qual(a.qualId).isAR ? html` ${badge('External process', 'neutral')}` : ''}`,
            a.source?.type === 'course' ? 'Course completed' : html`${a.source?.type === 'external' ? 'External' : 'Manual'}: <span class="small">${a.source?.evidence}</span>`,
            fmtDate(a.awardDate),
            html`${certBadge(a.certificate)} ${a.certificate?.name ? html`<div class="small muted">${a.certificate.name}</div>` : ''}`,
            html`${a.certificate?.status === 'pending' && can(p, 'verifyCertificates') ? html`<button class="btn btn-sm" data-act="verify-cert" data-award="${a.id}">Verify</button> ` : ''}${can(p, 'approveQualifications') ? html`<button class="btn btn-sm btn-primary" data-act="decide-award" data-award="${a.id}">Approve…</button>` : html`<span class="small muted">Training Manager approves</span>`}`,
          ]),
          { search: 'Search officers' },
        )}
      </section>
      <section class="card section"><h2>Certificates to verify</h2>
        ${table(
          ['Officer', 'Qualification', 'File', 'Uploaded', ''],
          certs.map((a) => [officerLink(a.officerId), qual(a.qualId).name, a.certificate.name, fmtDate(a.certificate.uploadedAt || a.awardDate), can(p, 'verifyCertificates') ? html`<button class="btn btn-sm" data-act="verify-cert" data-award="${a.id}">Verify</button>` : '']),
          { search: 'Search officers' },
        )}
      </section>`;
  } else if (tab === 'expiry') {
    body = html`<section class="card"><h2>Expired, expiring, suspended and withdrawn</h2>
      <p class="hint">Officers are told ${state.settings.qualifications.expiryWarningDays} days ${ph('qualifications.expiryWarningDays')} before expiry; line managers are told when a qualification expires ${ph('qualifications.notifyManagerOnExpiry')}. The last column shows the effect on the skills matrix (TRN-90).</p>
      ${table(
        ['Officer', 'Qualification', 'Status', 'Date', 'Skills matrix impact'],
        risk.map(({ o, q }) => {
          const sk = skillsOf(o.id);
          const impacts = sk ? sk.levels.filter((l) => l.level.n <= sk.current && l.rules.some((r) => r.rule.qualIds.includes(q.award.qualId) && !r.met)) : [];
          return [
            officerLink(o.id),
            qual(q.award.qualId).name,
            qualBadge(q.status),
            q.award.expiryDate ? html`${fmtDate(q.award.expiryDate)} <span class="small muted">${q.status === 'expiring' ? `(${diffDays(t, q.award.expiryDate)} days)` : ''}</span>` : '',
            impacts.length ? html`${badge(`Level ${impacts.map((l) => l.level.n).join(', ')} no longer met`, 'bad')}` : html`<span class="muted small">None</span>`,
          ];
        }),
        { search: 'Search officers' },
      )}</section>`;
  } else if (tab === 'catalogue') {
    body = html`<section class="card"><h2>Qualification catalogue ${phList('quals')}</h2>
      <p class="hint">Validity, renewal rules and allowance values are sample values. Edit them under <a href="#/settings/config">Settings › Configuration</a>.</p>
      ${table(
        ['Qualification', 'Category', 'Valid for', 'Renewal', 'Allowance value (per-qualification basis)', 'Held by'],
        state.quals.map((q) => {
          const holders = state.officers.filter((o) => qualsOf(o.id).some((x) => x.award.qualId === q.id && ['valid', 'expiring'].includes(x.status))).length;
          return [html`<strong>${q.name}</strong>${q.isAR ? html` ${badge('External process (TRN-33)', 'neutral')}` : ''}`, q.category, q.validityMonths ? `${q.validityMonths} months` : 'No expiry', q.renewal, html`${money(q.annualValue, 0)} a year ${ph('list:quals')}`, holders];
        }),
      )}</section>`;
  } else {
    body = html`${state.frameworks.map(
      (f) => html`<section class="card" style="margin-bottom:14px"><h2>${f.name} ${phList('frameworks')}</h2>
        <p class="hint">Applies to rank${f.ranks.length > 1 ? 's' : ''}: ${f.ranks.join(', ')} (TRN-23). Each level needs every rule met, plus all lower levels (TRN-88).</p>
        <div class="levels">${f.levels.map(
          (l) => html`<div class="level"><h3><span>Level ${l.n} · ${l.name}</span><span class="small">${money(l.annualRate, 0)}/yr</span></h3>
            ${l.rules.map((r) => html`<div class="rule"><strong>${r.label}</strong>: at least ${r.min} of<div class="qchips">${r.qualIds.map((q) => html`<span class="qchip">${qual(q)?.name}</span>`)}</div></div>`)}
            <div class="small muted">${state.officers.filter((o) => skillsOf(o.id)?.framework.id === f.id && skillsOf(o.id).current === l.n).length} officers at this level</div></div>`,
        )}</div>
        <p class="section"><a href="#/settings/config">Edit levels and rules</a></p></section>`,
    )}`;
  }

  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Qualifications</h1><div class="muted">This app is the system of record for qualifications (TRN-41).</div></div></div>
    <nav class="subtabs" aria-label="Qualification views">${tabs.map(([k, l]) => html`<a href="#/quals?tab=${k}" class="${tab === k ? 'active' : ''}">${l}</a>`)}</nav>
    ${body}`);
  bindCommon(root);
}

export { officerName, empty };
