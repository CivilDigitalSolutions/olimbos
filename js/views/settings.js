// Settings: placeholder rules, configuration, demo users and roles, onboarding a new joiner, data and audit.
import { THEMES, getTheme, setTheme } from '../theme.js';
import { state, today, persona, officerName, officer, commit, save, uid } from '../store.js';
import { html, badge, fmtDate, money, options, field, dialog, toast, table, empty, $, $$, raw, initials, liveFilter, enhanceSearch, download, ph, phList } from '../util.js';
import { ASSUMPTIONS, DEFAULT_SETTINGS, getPath, setPath, RANKS, STAFF_BANDS } from '../defaults.js';
import { ROLES } from '../seed.js';
import { can } from '../access.js';
import { qual, course, intake, staffProbationEnd } from '../model.js';
import { placesLeft } from '../engine/scheduling.js';
import * as A from '../actions.js';
import { COLUMNS, parseCsv, checkJoiners, templateCsv, sampleCsv } from '../bulk.js';
import { resetDemo } from '../app.js';
import { bindCommon } from './handlers.js';

const ROLE_HELP = {
  officer: 'Sees their own courses, qualifications, allowance and duties.',
  probationer: 'Their own PDP: evidence, reviews and exams.',
  tutor: 'Assesses evidence and signs off competence for assigned probationers.',
  supervisor: 'Line manager: their team, plus supervised probationers and reviews.',
  trainingManager: 'Approvals, progression, probation decisions, budget and settings.',
  trainingTeam: 'Courses, bookings, attendance, certificates and final review comments.',
  civhr: 'Read-only allowance data and the payment export.',
  admin: 'Settings, users and the audit log.',
};

export function render(root, route) {
  const tab = route.params[0] || 'rules';
  const p = persona();
  const tabs = [
    ['rules', 'Placeholder rules'],
    ['users', 'Demo users and roles'],
    ['onboard', 'Onboard new joiners'],
    ['config', 'Configuration'],
    ['data', 'Data, migration and audit'],
  ];
  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Settings</h1><div class="muted">Everything the requirements leave open can be changed here, live. ${can(p, 'editSettings') ? '' : 'Your role can view these; switch to the Training Manager or Administrator to change them.'}</div></div>
      <div class="actions">
        <span class="small muted" aria-hidden="true">Appearance</span><fieldset class="segmented" id="theme"><legend>Appearance</legend>${THEMES.map(([k, l]) => html`<label><input type="radio" name="theme" value="${k}" ${getTheme() === k ? 'checked' : ''}> ${l}</label>`)}</fieldset>
        <button class="btn" data-act="reset">Reset demo data</button></div></div>
    <nav class="subtabs" aria-label="Settings sections">${tabs.map(([k, l]) => html`<a href="#/settings/${k}" class="${tab === k ? 'active' : ''}">${l}</a>`)}</nav>
    <div id="pane"></div>`);
  $('#theme', root).addEventListener('change', (e) => setTheme(e.target.value));
  const pane = $('#pane', root);
  ({ rules: renderRules, users: renderUsers, onboard: renderOnboardTab, config: renderConfig, data: renderData })[tab]?.(pane, route);
  bindCommon(root, { reset: () => resetDemo() });
}

// ------------------------------------------------------------------ Placeholder rules

function renderRules(pane, route) {
  const p = persona();
  const editable = can(p, 'editSettings');
  const focus = route.query.focus;
  const groups = [...new Set(ASSUMPTIONS.map((a) => a.group))];
  const confirmedCount = ASSUMPTIONS.filter((a) => state.confirmed[a.path]).length;
  const control = (a) => {
    const v = getPath(state.settings, a.path);
    const dis = editable ? '' : 'disabled';
    const id = `s-${a.path}`;
    if (a.type === 'bool') return html`<label class="check"><input type="checkbox" id="${id}" data-path="${a.path}" data-type="bool" ${v ? 'checked' : ''} ${dis}> Yes</label>`;
    if (a.type === 'select') return html`<select id="${id}" data-path="${a.path}" data-type="select" aria-label="${a.label}" ${dis}>${options(a.options, v)}</select>`;
    return html`<input id="${id}" type="number" data-path="${a.path}" data-type="number" aria-label="${a.label}" value="${v}" ${a.min != null ? raw(`min="${a.min}"`) : ''} ${a.max != null ? raw(`max="${a.max}"`) : ''} step="${a.step || 1}" ${dis}>${a.money ? html` <span class="muted">${state.settings.currency}</span>` : ''}`;
  };
  pane.innerHTML = String(html`
    <div class="alert alert-info"><div><strong>${confirmedCount} of ${ASSUMPTIONS.length}</strong> rules confirmed. A rule shows a <span class="ph" style="margin:0">Placeholder</span> tag everywhere it is used until you tick “Confirmed”. Every change is recorded in the audit log.</div></div>
    <section class="card" style="margin-bottom:14px"><h2>Demo</h2>
      <div class="assume"><div><strong>Demo date</strong><div class="hint">Pretend today is another date, to show expiry warnings, pro-rata and removal over time. Blank = today.</div></div>
        <div><input type="date" id="demo-date" aria-label="Demo date" value="${state.settings.demoDate}" ${editable ? '' : 'disabled'}> ${state.settings.demoDate ? html`<button class="btn btn-sm" data-act="clear-date">Use today</button>` : ''}</div><div></div></div>
      <div class="assume"><div><strong>Organisation name</strong></div><div><input id="org" aria-label="Organisation name" value="${state.settings.orgName}" ${editable ? '' : 'disabled'}></div><div></div></div>
    </section>
    ${groups.map(
      (g) => html`<section class="card" style="margin-bottom:14px"><h2>${g}</h2>
      ${ASSUMPTIONS.filter((a) => a.group === g).map(
        (a) => html`<div class="assume ${focus === a.path ? 'focus' : ''}" id="row-${a.path.replace(/\./g, '-')}">
          <div><label for="s-${a.path}"><strong>${a.label}</strong></label> <span class="req">${a.req}</span>${a.note ? html`<div class="hint">${a.note}</div>` : ''}
            ${String(getPath(DEFAULT_SETTINGS, a.path)) !== String(getPath(state.settings, a.path)) ? html`<div class="hint">Changed from the demo default (${String(getPath(DEFAULT_SETTINGS, a.path))}).</div>` : ''}</div>
          <div>${control(a)}</div>
          <div><label class="check"><input type="checkbox" data-confirm="${a.path}" ${state.confirmed[a.path] ? 'checked' : ''} ${editable ? '' : 'disabled'}> Confirmed</label></div>
        </div>`,
      )}</section>`,
    )}`);
  if (focus) setTimeout(() => $(`#row-${focus.replace(/\./g, '-')}`, pane)?.scrollIntoView({ block: 'center' }), 0);
  if (!editable) return;
  pane.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'demo-date') {
      commit((s) => (s.settings.demoDate = el.value), { action: 'Demo date changed', detail: el.value || 'today' });
      A.runChecks();
      toast(el.value ? `Demo date set to ${fmtDate(el.value)}` : 'Using today’s date');
      return;
    }
    if (el.id === 'org') {
      commit((s) => (s.settings.orgName = el.value || 'Demo Police Service'), { action: 'Organisation name changed', detail: el.value });
      return;
    }
    if (el.dataset.confirm) {
      commit((s) => (s.confirmed[el.dataset.confirm] = el.checked), { action: el.checked ? 'Rule confirmed' : 'Rule marked as placeholder', detail: el.dataset.confirm });
      return;
    }
    const path = el.dataset.path;
    if (!path) return;
    const a = ASSUMPTIONS.find((x) => x.path === path);
    let v = el.dataset.type === 'bool' ? el.checked : el.value;
    if (el.dataset.type === 'number') {
      v = Number(v);
      if (Number.isNaN(v) || (a.min != null && v < a.min) || (a.max != null && v > a.max)) {
        toast(`Enter a number${a.min != null ? ` from ${a.min}` : ''}${a.max != null ? ` to ${a.max}` : ''}`, 'bad');
        el.value = getPath(state.settings, path);
        return;
      }
    }
    if (el.dataset.type === 'select' && typeof getPath(DEFAULT_SETTINGS, path) === 'number') v = Number(v);
    const old = getPath(state.settings, path);
    commit((s) => setPath(s.settings, path, v), { action: 'Setting changed', detail: `${a.label}: ${old} → ${v}` });
    toast('Saved. Every screen now uses the new value.');
  });
  pane.addEventListener('click', (e) => {
    if (e.target.closest('[data-act=clear-date]')) commit((s) => (s.settings.demoDate = ''), { action: 'Demo date changed', detail: 'today' });
  });
}

// ------------------------------------------------------------------ Demo users and roles

function renderUsers(pane) {
  const p = persona();
  const byRole = Object.keys(ROLES).map((r) => [r, state.personas.filter((x) => x.role === r)]);
  pane.innerHTML = String(html`
    <p class="hint">Pick anyone to see the app as they would. In production, people sign in with their organisation account (for example Microsoft Entra ID single sign-on) and their role comes from group membership.</p>
    <div data-officer-search="Search people">${byRole.map(
      ([role, list]) => html`<section class="card" style="margin-bottom:12px" data-search-group><h2>${ROLES[role]} <span class="muted small">${ROLE_HELP[role]}</span></h2>
        <div class="persona-grid">${list.map((x) => {
          const o = officer(x.officerId);
          return html`<button type="button" class="persona ${x.id === p.id ? 'current' : ''}" data-row data-persona="${x.id}" aria-pressed="${x.id === p.id}">
            <span class="avatar" aria-hidden="true">${initials(o.name)}</span>
            <span><strong>${officerName(o.id)}</strong>${x.custom ? html` ${badge('New joiner', 'info')}` : ''}<div class="meta">${o.team}${x.id === p.id ? ' · current' : ''}</div></span></button>`;
        })}</div></section>`,
    )}</div>
    <section class="card"><h2>Add a demo user</h2>
      <p class="hint">Give any existing person a role, for example to show what a different tutor sees.</p>
      <form id="add-user" class="row">
        <label>Person <select name="officerId" data-person="officer">${options(state.officers.map((o) => [o.id, officerName(o.id)]))}</select></label>
        <label>Role <select name="role">${options(Object.entries(ROLES))}</select></label>
        <button class="btn">Add</button>
      </form>
      ${state.personas.some((x) => x.custom) ? html`<h3>Added users</h3><ul class="list">${state.personas.filter((x) => x.custom).map((x) => html`<li><div class="grow">${officerName(x.officerId)} · ${ROLES[x.role]}</div><button class="btn btn-sm" data-remove="${x.id}" ${x.id === p.id ? 'disabled' : ''}>Remove</button></li>`)}</ul>` : ''}
    </section>`);
  pane.addEventListener('click', (e) => {
    const b = e.target.closest('[data-persona]');
    if (b) {
      state.currentPersona = b.dataset.persona;
      save();
      toast(`Now viewing as ${officerName(state.personas.find((x) => x.id === b.dataset.persona).officerId)}`);
      location.hash = '#/home';
    }
    const r = e.target.closest('[data-remove]');
    if (r) A.removePersona(r.dataset.remove);
  });
  $('#add-user', pane).addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    commit((s) => s.personas.push({ id: uid('p-'), role: d.role, officerId: d.officerId, custom: true }), { action: 'Demo user added', detail: `${officerName(d.officerId)} as ${ROLES[d.role]}` });
    toast('User added to the role switcher');
  });
}

// ------------------------------------------------------------------ Onboarding wizard

let draft = null;
const STEPS = ['Person', 'Status and prior learning', 'Induction training', 'Access', 'Check and create'];

function blankDraft() {
  return { step: 0, name: '', staffNo: `P${2300 + state.officers.length}`, rank: 'PC', email: '', team: 'Response Team A', startDate: today(), tacos: 'New', band: 'Band C', lineManagerId: 'o5', rota: 'shift', probation: 'probationer', intakeId: state.intakes.find((i) => i.status === 'Active')?.id || 'new', tutorId: 'o3', supervisorId: 'o5', probationCompleted: '', prior: [], sessions: [], role: 'probationer' };
}

function renderOnboardTab(pane, route) {
  const bulkMode = route.query.mode === 'bulk';
  pane.innerHTML = String(html`<nav class="segmented-nav" aria-label="How to onboard">
      <a href="#/settings/onboard" class="${bulkMode ? '' : 'active'}" ${bulkMode ? '' : raw('aria-current="page"')}>One person</a>
      <a href="#/settings/onboard?mode=bulk" class="${bulkMode ? 'active' : ''}" ${bulkMode ? raw('aria-current="page"') : ''}>Bulk upload (CSV)</a>
    </nav><div id="onboard-pane"></div>`);
  (bulkMode ? renderBulk : renderOnboard)($('#onboard-pane', pane));
}

// ------------------------------------------------------------------ Bulk upload of new joiners

let bulk = null; // { fileName, table, created }

function renderBulk(pane) {
  if (!can(persona(), 'onboard')) return renderOnboard(pane); // shows the "switch role" message
  const t = today();
  const check = bulk?.table ? checkJoiners(bulk.table, state) : null;
  const good = check ? check.rows.filter((r) => !r.errors.length) : [];
  const bad = check ? check.rows.filter((r) => r.errors.length) : [];
  const STATUS = { probationer: 'Probationer', completed: 'Substantive' };

  let result = '';
  if (bulk?.created) {
    result = html`<div class="alert alert-ok"><div><strong>${bulk.created.length} new joiner${bulk.created.length === 1 ? '' : 's'} created from ${bulk.fileName}.</strong>
      Probationers have a PDP and review dates; everyone has welcome notifications, and their line managers have been told. One audit entry covers the upload, plus one per person.
      <div class="row" style="margin-top:8px"><a class="btn btn-sm" href="#/officers">Open the officer list</a><a class="btn btn-sm" href="#/pdp?tab=intakes">See intakes</a><button type="button" class="btn btn-sm" data-bulk="clear">Upload another file</button></div></div></div>`;
  }

  pane.innerHTML = String(html`
    <section class="card">
      <h2>Bulk upload new joiners</h2>
      <p class="hint">For an intake of recruits or a group of transferees. Fill in the template in Excel (or any spreadsheet), save it as <strong>CSV</strong> and choose it here. Every row is checked before anything is created. In production this would also accept the HR system's starters report ${raw('<span class="ph" title="Placeholder: confirm the HR starters feed with the client">Placeholder</span>')}.</p>
      <div class="row">
        <button type="button" class="btn" data-bulk="template">Download the template</button>
        <button type="button" class="btn" data-bulk="sample">Try a sample file</button>
        <label class="btn btn-primary file-btn">Choose a CSV file<input type="file" accept=".csv,text/csv" id="bulk-file"></label>
      </div>
      <details class="section"><summary>Columns in the file</summary>
        ${table(['Column', 'Required', 'What to put'], COLUMNS.map((c) => [html`<span class="mono">${c.key}</span>`, c.req ? 'Yes' : 'No', c.hint]))}
        <p class="hint">Headings can be the column names above or their labels (for example "Staff number"). Columns in any order; extra columns are ignored.</p>
      </details>
    </section>
    ${result}
    ${check && !bulk.created
      ? html`<section class="card section"><h2>Check ${bulk.fileName} <span class="muted small">${check.rows.length} row${check.rows.length === 1 ? '' : 's'}</span></h2>
        ${check.missingColumns.length ? html`<div class="alert alert-bad"><div><strong>Required columns are missing:</strong> ${check.missingColumns.join(', ')}. Download the template to see the layout.</div></div>` : ''}
        ${check.unknownColumns.length ? html`<div class="alert alert-warn"><div>These columns were not recognised and are ignored: ${check.unknownColumns.join(', ')}.</div></div>` : ''}
        <div class="row" style="margin-bottom:10px">${badge(`${good.length} ready`, 'ok')} ${bad.length ? badge(`${bad.length} with problems`, 'bad') : ''}
          ${badge(`${good.filter((r) => r.d.probation === 'probationer').length} probationers`, 'info')} ${badge(`${good.filter((r) => r.d.probation === 'completed').length} substantive`, 'neutral')}</div>
        ${table(
          ['Row', 'Name', 'Staff no', 'Rank or band', 'Status', 'Team', 'Start', 'Line manager', 'Programme', 'Check'],
          check.rows.map((r) => [
            r.line,
            r.d.name || html`<span class="muted">—</span>`,
            html`<span class="mono">${r.d.staffNo}</span>`,
            r.d.rank === 'Staff' ? html`Police staff<div class="small muted">${r.d.band || r.values.band || ''}</div>` : r.d.rank || r.values.rank,
            STATUS[r.d.probation] && r.d.rank ? STATUS[r.d.probation] : r.values.status || '',
            r.d.team,
            r.d.startDate ? fmtDate(r.d.startDate) : r.values.start_date,
            r.d.lineManagerId ? officerName(r.d.lineManagerId) : '',
            r.d.probation === 'probationer'
              ? html`<span class="small">${r.d.intakeId === 'new' ? 'New intake' : intake(r.d.intakeId)?.ref || ''}${r.d.tutorId ? html`<br>Tutor ${officerName(r.d.tutorId)}` : ''}</span>`
              : '',
            r.errors.length
              ? html`${badge('Fix', 'bad')}<ul class="small issues">${r.errors.map((e) => html`<li>${e}</li>`)}</ul>`
              : html`${badge('Ready', 'ok')}${r.warnings.length ? html`<ul class="small issues muted">${r.warnings.map((e) => html`<li>${e}</li>`)}</ul>` : ''}`,
          ]),
          { search: 'Search rows' },
        )}
        <p class="form-error" role="alert" hidden></p>
        <div class="row between section">
          <span class="small muted">${bad.length ? `${bad.length} row${bad.length === 1 ? '' : 's'} with problems will be left out. Fix them in the file and upload it again to add them.` : 'Every row is ready.'}</span>
          <button type="button" class="btn btn-primary" data-bulk="create" ${good.length && !check.missingColumns.length ? '' : 'disabled'}>Create ${good.length} record${good.length === 1 ? '' : 's'}</button>
        </div>
      </section>`
      : ''}`);

  const load = (fileName, text) => {
    bulk = { fileName, table: parseCsv(text) };
    renderBulk(pane);
    enhanceSearch(pane);
  };
  $('#bulk-file', pane).addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (f) load(f.name, await f.text());
  });
  pane.querySelectorAll('[data-bulk]').forEach((b) =>
    b.addEventListener('click', () => {
      const act = b.dataset.bulk;
      if (act === 'template') download(templateCsv(state, t), 'new-joiners-template.csv', 'text/csv');
      if (act === 'sample') load('sample-new-joiners.csv', sampleCsv(state, t));
      if (act === 'clear') {
        bulk = null;
        renderBulk(pane);
      }
      if (act === 'create') {
        const rows = good.map((r) => r.d);
        const res = A.onboardMany(rows, bulk.fileName);
        bulk = { ...bulk, created: res };
        toast(`${res.length} new joiner${res.length === 1 ? '' : 's'} created`);
      }
    }),
  );
}

function renderOnboard(pane) {
  const p = persona();
  if (!can(p, 'onboard')) {
    pane.innerHTML = String(html`<div class="alert alert-warn"><div>Onboarding is done by the Training Manager, Training Team or an Administrator. <button class="btn btn-sm" data-switch="p-tm">Switch to the Training Manager</button></div></div>`);
    pane.querySelector('[data-switch]').addEventListener('click', () => {
      state.currentPersona = 'p-tm';
      save();
      location.hash = '#/settings/onboard';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    return;
  }
  draft ??= blankDraft();
  const d = draft;
  if (d.done) return renderDone(pane);
  const teams = [...new Set(state.officers.map((o) => o.team))];
  const managers = state.officers.filter((o) => ['Sgt', 'Insp'].includes(o.rank) || o.id === 'o6');
  const tutors = state.officers.filter((o) => o.rank === 'PC' && o.probationCompleted);
  const sups = state.officers.filter((o) => o.rank === 'Sgt');
  const upcoming = state.sessions.filter((s) => s.start > today() && s.status !== 'cancelled' && placesLeft(s, state.enrolments) > 0).sort((a, b) => (a.start < b.start ? -1 : 1));
  const civilian = d.rank === 'Staff';
  let body;
  if (d.step === 0) {
    body = html`<div class="form-grid">
      ${field('Full name', html`<input name="name" required value="${d.name}" placeholder="e.g. Sam Rivers" autocomplete="off">`)}
      ${field('Staff number', html`<input name="staffNo" required value="${d.staffNo}">`, 'From the officer profile table in production (TRN-96)')}
      ${field('Rank, or police staff', html`<select name="rank">${options([['PC', 'Constable'], ['Sgt', 'Sergeant'], ['Insp', 'Inspector'], ['Staff', 'Police staff']], d.rank)}</select>`)}
      ${civilian ? field('Staff band', html`<select name="band">${options(STAFF_BANDS.map((b) => [b, b]), d.band)}</select>`, raw(`Sample bands ${String(phList('bands'))}`)) : ''}
      ${field('Email', html`<input type="email" name="email" value="${d.email}" placeholder="name@example.org">`)}
      ${field('Team or department', html`<input name="team" list="teams" required value="${d.team}"><datalist id="teams">${teams.map((t) => html`<option value="${t}">`)}</datalist>`)}
      ${field('Start date', html`<input type="date" name="startDate" required value="${d.startDate}">`)}
      ${civilian ? '' : field('Terms and conditions (TACOS)', html`<select name="tacos">${options([['New', 'New TACOS'], ['Old', 'Old TACOS']], d.tacos)}</select>`, 'Decides allowance eligibility (TRN-01)')}
      ${field('Line manager', html`<select name="lineManagerId" data-person="officer"><option value="">None</option>${options(managers.map((o) => [o.id, officerName(o.id)]), d.lineManagerId)}</select>`)}
      ${field('Working pattern', html`<select name="rota">${options([['shift', 'Shift rota (E/L/N)'], ['days', 'Monday to Friday']], d.rota)}</select>`)}
    </div>`;
  } else if (d.step === 1) {
    body = civilian
      ? html`<fieldset class="card" style="margin-bottom:12px"><legend><strong>Status</strong></legend>
        <label class="check"><input type="radio" name="probation" value="probationer" ${d.probation === 'probationer' ? 'checked' : ''}> <span><strong>Probationer</strong>: on probation for ${state.settings.staff.probationMonths} months ${ph('staff.probationMonths')}, until ${fmtDate(staffProbationEnd({ startDate: d.startDate }))}. Their line manager or the Training Manager confirms when it is complete.</span></label>
        <label class="check"><input type="radio" name="probation" value="completed" ${d.probation === 'completed' ? 'checked' : ''}> <span><strong>Substantive</strong>: probation already completed (for example a transfer from another force)</span></label>
      </fieldset>
      ${d.probation === 'completed' ? field('Date probation was completed', html`<input type="date" name="probationCompleted" value="${d.probationCompleted || d.startDate}">`) : ''}
      <p class="hint">Police staff do not follow the officer Probationer Development Programme, the skills matrix or the skills allowance. They can attend training and hold qualifications.</p>`
      : html`
      <fieldset class="card" style="margin-bottom:12px"><legend><strong>Status</strong></legend>
        <label class="check"><input type="radio" name="probation" value="probationer" ${d.probation === 'probationer' ? 'checked' : ''}> <span><strong>Probationer</strong>: new recruit, starts the Probationer Development Programme</span></label>
        <label class="check"><input type="radio" name="probation" value="completed" ${d.probation === 'completed' ? 'checked' : ''}> <span><strong>Substantive</strong>: experienced officer (for example a transferee), probation already completed</span></label>
      </fieldset>
      ${d.probation === 'probationer'
        ? html`<div class="form-grid">
            ${field('Intake (TRN-42)', html`<select name="intakeId">${options([...state.intakes.filter((i) => i.status === 'Active').map((i) => [i.id, `${i.ref} (started ${fmtDate(i.startDate)})`]), ['new', 'Create a new intake starting on their start date']], d.intakeId)}</select>`)}
            ${field('Tutor', html`<select name="tutorId" data-person="officer"><option value="">Assign later</option>${options(tutors.map((o) => [o.id, officerName(o.id)]), d.tutorId)}</select>`)}
            ${field('Supervisor', html`<select name="supervisorId" data-person="officer">${options(sups.map((o) => [o.id, officerName(o.id)]), d.supervisorId)}</select>`)}
          </div>
          <p class="hint">Starts in the ${[...state.stages].sort((a, b) => a.seq - b.seq)[0].name} stage. Progress reviews are scheduled every ${state.settings.pdp.reviewIntervalWeeks} weeks. No allowance accrues until probation is formally completed (TRN-02).</p>`
        : html`${field('Date probation was completed', html`<input type="date" name="probationCompleted" value="${d.probationCompleted || d.startDate}">`)}
          <h3>Prior qualifications (recognition of prior learning)</h3>
          <p class="hint">Recorded for Training Manager approval, with certificates to follow (TRN-85).</p>
          <div class="checks-box">${state.quals.map((q) => {
            const has = d.prior.find((x) => x[0] === q.id);
            return html`<div class="row"><label class="check" style="flex:1"><input type="checkbox" data-prior="${q.id}" ${has ? 'checked' : ''}> ${q.name}</label><input type="date" data-prior-date="${q.id}" aria-label="${q.name} date awarded" value="${has?.[1] || d.startDate}"></div>`;
          })}</div>`}`;
  } else if (d.step === 2) {
    const mandatory = state.courses.filter((c) => c.category === 'Mandatory' || (d.probation === 'probationer' && c.category === 'Probationer'));
    body = html`<p class="hint">Book induction training now. Places, prerequisites and duty clashes are checked again on the session page; booked days become TRG duties (TRN-09).</p>
      ${upcoming.length
        ? html`<div class="checks-box" style="max-height:none">${upcoming.map((s) => {
            const c = course(s.courseId);
            const suggested = mandatory.some((m) => m.id === c.id);
            return html`<label class="check"><input type="checkbox" data-session="${s.id}" ${d.sessions.includes(s.id) ? 'checked' : ''}> <span><strong>${c.name}</strong> · ${fmtDate(s.start)} · ${placesLeft(s, state.enrolments)} places ${suggested ? badge('Suggested for new joiners', 'info') : ''}</span></label>`;
          })}</div>`
        : empty('No upcoming sessions with places.')}`;
  } else if (d.step === 3) {
    body = html`<p class="hint">Add them to the role switcher so you can show the app from their point of view straight away.</p>
      ${field('Role in the demo', html`<select name="role"><option value="">Don’t add to the role switcher</option>${options(Object.entries(ROLES).filter(([r]) => (civilian ? !['probationer', 'officer', 'tutor', 'supervisor'].includes(r) : true)), d.role)}</select>`)}`;
  } else {
    const lm = officer(d.lineManagerId);
    body = html`<dl class="kv">
      <dt>Name</dt><dd>${d.rank !== 'Staff' ? d.rank : ''} ${d.name}</dd><dt>Staff number</dt><dd>${d.staffNo}</dd><dt>Team</dt><dd>${d.team}</dd>
      <dt>Start date</dt><dd>${fmtDate(d.startDate)}</dd><dt>TACOS</dt><dd>${d.tacos}</dd><dt>Line manager</dt><dd>${lm ? officerName(lm.id) : 'None'}</dd>
      ${civilian ? html`<dt>Band</dt><dd>${d.band}</dd><dt>Status</dt><dd>${d.probation === 'probationer' ? `Probationer until ${fmtDate(staffProbationEnd({ startDate: d.startDate }))}` : `Substantive · probation completed ${fmtDate(d.probationCompleted || d.startDate)}`}</dd>` : html`<dt>Status</dt><dd>${d.probation === 'probationer' ? `Probationer · ${d.intakeId === 'new' ? 'new intake' : intake(d.intakeId)?.ref} · tutor ${d.tutorId ? officerName(d.tutorId) : 'later'} · supervisor ${officerName(d.supervisorId)}` : `Substantive · probation completed ${fmtDate(d.probationCompleted || d.startDate)}`}</dd>`}
      ${d.prior.length ? html`<dt>Prior qualifications</dt><dd>${d.prior.map(([q, dt]) => `${qual(q).name} (${fmtDate(dt)})`).join(', ')}</dd>` : ''}
      <dt>Training booked</dt><dd>${d.sessions.length ? d.sessions.map((s) => `${course(state.sessions.find((x) => x.id === s).courseId).name}`).join(', ') : 'None'}</dd>
      <dt>Demo role</dt><dd>${d.role ? ROLES[d.role] : 'Not added'}</dd>
    </dl>
    <div class="alert alert-info section"><div>Creating the record will: add them to the people list${civilian ? '' : d.probation === 'probationer' ? ', start their PDP with review dates' : ', record prior qualifications for approval'}, book the training and update their duties, and send welcome notifications to them and their line manager.</div></div>`;
  }
  pane.innerHTML = String(html`
    <section class="card">
      <h2>Onboard a new joiner</h2>
      <ol class="steps">${STEPS.map((s, i) => html`<li class="${i === d.step ? 'active' : i < d.step ? 'done' : ''}" ${i === d.step ? raw('aria-current="step"') : ''}>${s}</li>`)}</ol>
      <form id="wiz" novalidate>${body}
        <p class="form-error" role="alert" hidden style="margin:10px 0"></p>
        <div class="row between section">
          <div>${d.step > 0 ? html`<button type="button" class="btn" data-nav="back">Back</button>` : ''} <button type="button" class="btn" data-nav="restart">Start again</button></div>
          <button class="btn btn-primary">${d.step === STEPS.length - 1 ? 'Create record' : 'Continue'}</button>
        </div>
      </form>
    </section>`);
  const form = $('#wiz', pane);
  const capture = () => {
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'radio') {
        if (el.checked) d[el.name] = el.value;
      } else d[el.name] = el.value;
    }
    if (d.step === 1) d.prior = $$('[data-prior]', form).filter((c) => c.checked).map((c) => [c.dataset.prior, $(`[data-prior-date="${c.dataset.prior}"]`, form).value]);
    if (d.step === 2) d.sessions = $$('[data-session]', form).filter((c) => c.checked).map((c) => c.dataset.session);
  };
  form.addEventListener('change', (e) => {
    if (e.target.name === 'probation' || e.target.name === 'rank') {
      capture();
      renderOnboard(pane);
    }
  });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]');
    if (!b) return;
    if (b.dataset.nav === 'back') {
      capture();
      d.step--;
    } else draft = blankDraft();
    renderOnboard(pane);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    capture();
    const err = $('.form-error', form);
    const fail = (m) => {
      err.textContent = m;
      err.hidden = false;
    };
    if (d.step === 0) {
      if (!d.name.trim()) return fail('Enter their name.');
      if (!d.staffNo.trim()) return fail('Enter a staff number.');
      if (state.officers.some((o) => o.staffNo.toLowerCase() === d.staffNo.trim().toLowerCase())) return fail(`Staff number ${d.staffNo} is already in use.`);
      if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return fail('Check the email address.');
      if (!d.email) d.email = `${d.name.trim().toLowerCase().replace(/[^a-z]+/g, '.')}@example.org`;
      if (d.rank === 'Staff') d.role = 'trainingTeam' === d.role ? d.role : '';
      else if (!d.role || d.role === '') d.role = d.probation === 'probationer' ? 'probationer' : 'officer';
    }
    if (d.step === 1 && d.rank !== 'Staff' && d.probation === 'probationer' && !d.role) d.role = 'probationer';
    if (d.step === 1 && d.probation === 'completed' && d.role === 'probationer') d.role = 'officer';
    if (d.step < STEPS.length - 1) {
      d.step++;
      renderOnboard(pane);
      $('#wiz input, #wiz select', pane)?.focus();
      return;
    }
    const res = A.onboard({ ...d, prior: d.rank === 'Staff' || d.probation !== 'completed' ? [] : d.prior });
    draft = { done: true, ...res, name: d.name };
    toast(`${d.name} onboarded`);
  });
}

function renderDone(pane) {
  const d = draft;
  const o = officer(d.officerId);
  pane.innerHTML = String(html`<section class="card">
    <div class="alert alert-ok"><div><strong>${officerName(o.id)} has been onboarded.</strong> Their record, ${state.probationers.some((x) => x.officerId === o.id) ? 'PDP, review schedule, ' : ''}bookings and welcome notifications are ready. Every step is in the audit log.</div></div>
    <div class="row">
      ${d.personaId ? html`<button class="btn btn-primary" data-switch="${d.personaId}">Switch to ${o.name.split(' ')[0]} now</button>` : ''}
      <a class="btn" href="#/officer/${o.id}">Open their record</a>
      <button class="btn" data-again>Onboard someone else</button>
    </div></section>`);
  pane.addEventListener('click', (e) => {
    const s = e.target.closest('[data-switch]');
    if (s) {
      state.currentPersona = s.dataset.switch;
      save();
      draft = null;
      location.hash = '#/home';
    }
    if (e.target.closest('[data-again]')) {
      draft = null;
      renderOnboard(pane);
    }
  });
}

// ------------------------------------------------------------------ Configuration lists

function renderConfig(pane) {
  const p = persona();
  const ed = can(p, 'editSettings');
  const dis = ed ? '' : 'disabled';
  const confirmBox = (name) => html`<label class="check small"><input type="checkbox" data-confirm-list="${name}" ${state.confirmed[`list:${name}`] ? 'checked' : ''} ${dis}> Confirmed by the client</label>`;
  const num = (attrs, v, label) => html`<input type="number" ${raw(attrs)} value="${v ?? ''}" aria-label="${label}" style="width:100px" ${dis}>`;
  pane.innerHTML = String(html`
    <div class="alert alert-info"><div>These lists are <strong>sample configuration</strong> (marked <span class="ph" style="margin:0">Sample</span>). Replace them with the client's frameworks, rates and rules. Changes apply at once.</div></div>
    <section class="card" style="margin-bottom:14px"><h2>Ranks and police staff bands ${confirmBox('bands')}</h2>
      <p class="hint">Used for each person's substantive grade and for acting up, which is only into a higher rank or band. Staff bands are sample names: replace them with the client's grading structure.</p>
      <dl class="kv"><dt>Police ranks (lowest first)</dt><dd>${RANKS.map(([r, l]) => `${l} (${r})`).join(' · ')}</dd><dt>Police staff bands (lowest first)</dt><dd>${STAFF_BANDS.join(' · ')}</dd></dl>
    </section>
    <section class="card" style="margin-bottom:14px"><h2>Skills frameworks and allowance rates ${confirmBox('frameworks')}</h2>
      ${state.frameworks.map(
        (f) => html`<h3>${f.name} (ranks: ${f.ranks.join(', ')})</h3>${table(
          ['Level', 'Annual allowance', 'Rules (all must be met)', ''],
          f.levels.map((l) => [html`Level ${l.n} · <input value="${l.name}" data-level-name="${f.id}:${l.n}" aria-label="Level ${l.n} name" ${dis}>`, html`${state.settings.currency} ${num(`data-level-rate="${f.id}:${l.n}" min="0" step="100"`, l.annualRate, `Level ${l.n} annual rate`)}`, l.rules.map((r) => html`<div class="small">${r.label}: ${r.min} of ${r.qualIds.map((q) => qual(q)?.name).join(', ')}</div>`), ed ? html`<button class="btn btn-sm" data-edit-rules="${f.id}:${l.n}">Edit rules</button>` : '']),
        )}`,
      )}
    </section>
    <section class="card" style="margin-bottom:14px"><h2>Qualifications ${confirmBox('quals')}</h2>
      ${table(['Qualification', 'Valid for (months, blank = no expiry)', 'Annual value (per-qualification basis)', 'Renewal rule'], state.quals.map((q) => [q.name, num(`data-q-valid="${q.id}" min="1"`, q.validityMonths, `${q.name} validity`), html`${state.settings.currency} ${num(`data-q-value="${q.id}" min="0" step="50"`, q.annualValue, `${q.name} value`)}`, html`<input value="${q.renewal}" data-q-renewal="${q.id}" aria-label="${q.name} renewal" style="width:100%" ${dis}>`]))}
      ${ed ? html`<p class="section"><button class="btn btn-sm" data-act="add-qual">Add qualification</button></p>` : ''}
    </section>
    <section class="card" style="margin-bottom:14px"><h2>Probationer programme stages ${confirmBox('stages')}</h2>
      ${table(['Order', 'Stage', 'Planned weeks', 'Requirements'], [...state.stages].sort((a, b) => a.seq - b.seq).map((s) => [s.seq, html`<input value="${s.name}" data-st-name="${s.id}" aria-label="Stage name" ${dis}>`, num(`data-st-weeks="${s.id}" min="1"`, s.durationWeeks, `${s.name} weeks`), html`<input value="${s.requirements}" data-st-req="${s.id}" aria-label="${s.name} requirements" style="width:100%" ${dis}>`]))}
    </section>
    <section class="card" style="margin-bottom:14px"><h2>Policing tasks ${confirmBox('tasks')}</h2>
      ${table(['Ref', 'Task', 'Stage', 'Accepted evidence needed (blank = default)'], state.tasks.map((t) => [html`<span class="mono">${t.ref}</span>`, html`<input value="${t.title}" data-t-title="${t.id}" aria-label="${t.ref} title" style="width:100%" ${dis}>`, html`<select data-t-stage="${t.id}" aria-label="${t.ref} stage" ${dis}>${options(state.stages.map((s) => [s.id, s.name]), t.stageId)}</select>`, num(`data-t-min="${t.id}" min="1" max="10"`, t.minEvidence, `${t.ref} minimum evidence`)]))}
      ${ed ? html`<p class="section"><button class="btn btn-sm" data-act="add-task">Add task</button></p>` : ''}
    </section>
    <div class="grid grid-2">
      <section class="card"><h2>Behavioural competencies ${confirmBox('competencies')}</h2>
        ${state.competencies.map((c) => html`<div class="field"><input value="${c.name}" data-comp="${c.id}" aria-label="Competency name" ${dis}></div>`)}
        ${ed ? html`<button class="btn btn-sm" data-act="add-comp">Add competency</button>` : ''}</section>
      <section class="card"><h2>Evaluation questions ${confirmBox('evalQuestions')}</h2>
        <p class="hint">Answered on the scale Strongly agree to Strongly disagree (TRN-15).</p>
        ${state.evalQuestions.map((q, i) => html`<div class="field"><input value="${q}" data-evq="${i}" aria-label="Question ${i + 1}" ${dis}></div>`)}
        ${ed ? html`<button class="btn btn-sm" data-act="add-evq">Add question</button>` : ''}</section>
      <section class="card"><h2>Records retention ${confirmBox('retention')}</h2>
        ${table(['Category', 'Years', 'From'], state.retention.map((r) => [r.category, num(`data-ret="${r.id}" min="1" max="100"`, r.years, `${r.category} years`), r.from]))}</section>
      <section class="card"><h2>Rota pattern ${confirmBox('rota')}</h2>
        <p class="hint">Stands in for duties from Duty Planning, used for clash checks (TRN-82).</p>
        ${field('Repeating pattern (space separated: E L N RD D)', html`<input value="${state.rota.pattern.join(' ')}" data-rota ${dis}>`)}</section>
    </div>`);
  if (!ed) return;
  const set = (fn, detail) => commit(fn, { action: 'Configuration changed', detail });
  pane.addEventListener('change', (e) => {
    const el = e.target;
    const ds = el.dataset;
    const n = el.value === '' ? null : Number(el.value);
    if (ds.confirmList) return set((s) => (s.confirmed[`list:${ds.confirmList}`] = el.checked), `${ds.confirmList} ${el.checked ? 'confirmed' : 'sample'}`);
    if (ds.levelRate) {
      const [f, l] = ds.levelRate.split(':');
      return set((s) => (s.frameworks.find((x) => x.id === f).levels.find((x) => x.n === Number(l)).annualRate = n || 0), `${f} level ${l} rate ${n}`);
    }
    if (ds.levelName) {
      const [f, l] = ds.levelName.split(':');
      return set((s) => (s.frameworks.find((x) => x.id === f).levels.find((x) => x.n === Number(l)).name = el.value), `${f} level ${l} name`);
    }
    if (ds.qValid) return set((s) => (s.quals.find((q) => q.id === ds.qValid).validityMonths = n), `${ds.qValid} validity ${n}`);
    if (ds.qValue) return set((s) => (s.quals.find((q) => q.id === ds.qValue).annualValue = n || 0), `${ds.qValue} value ${n}`);
    if (ds.qRenewal) return set((s) => (s.quals.find((q) => q.id === ds.qRenewal).renewal = el.value), `${ds.qRenewal} renewal`);
    if (ds.stName) return set((s) => (s.stages.find((x) => x.id === ds.stName).name = el.value), 'stage name');
    if (ds.stWeeks) return set((s) => (s.stages.find((x) => x.id === ds.stWeeks).durationWeeks = n), 'stage weeks');
    if (ds.stReq) return set((s) => (s.stages.find((x) => x.id === ds.stReq).requirements = el.value), 'stage requirements');
    if (ds.tTitle) return set((s) => (s.tasks.find((x) => x.id === ds.tTitle).title = el.value), `${ds.tTitle} title`);
    if (ds.tStage) return set((s) => (s.tasks.find((x) => x.id === ds.tStage).stageId = el.value), `${ds.tStage} stage`);
    if (ds.tMin) return set((s) => (s.tasks.find((x) => x.id === ds.tMin).minEvidence = n), `${ds.tMin} minimum evidence ${n}`);
    if (ds.comp) return set((s) => (s.competencies.find((x) => x.id === ds.comp).name = el.value), 'competency');
    if (ds.evq) return set((s) => (s.evalQuestions[Number(ds.evq)] = el.value), 'evaluation question');
    if (ds.ret) return set((s) => (s.retention.find((x) => x.id === ds.ret).years = n), 'retention years');
    if (ds.rota != null) {
      const pat = el.value.toUpperCase().split(/\s+/).filter((x) => ['E', 'L', 'N', 'RD', 'D'].includes(x));
      if (!pat.length) return toast('Use codes E, L, N, RD or D', 'bad');
      return set((s) => (s.rota.pattern = pat), `rota ${pat.join(' ')}`);
    }
  });
  pane.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.editRules) return rulesDialog(...b.dataset.editRules.split(':'));
    const act = b.dataset.act;
    if (act === 'add-comp') set((s) => s.competencies.push({ id: uid('cp'), name: 'New competency' }), 'competency added');
    if (act === 'add-evq') set((s) => s.evalQuestions.push('New question'), 'evaluation question added');
    if (act === 'add-task')
      dialog({
        title: 'Add a policing task',
        body: html`${field('Reference', html`<input name="ref" required>`)}${field('Task', html`<input name="title" required>`)}${field('Stage', html`<select name="stageId">${options(state.stages.map((s) => [s.id, s.name]))}</select>`)}`,
        onSubmit: (d) => {
          if (state.tasks.some((t) => t.id === d.ref)) return 'That reference is already used.';
          set((s) => s.tasks.push({ id: d.ref, ref: d.ref, title: d.title, stageId: d.stageId, minEvidence: null, active: true }), `task ${d.ref} added`);
        },
      });
    if (act === 'add-qual')
      dialog({
        title: 'Add a qualification',
        body: html`${field('Name', html`<input name="name" required>`)}${field('Category', html`<select name="category">${options(['Mandatory', 'Driving', 'Investigation', 'Specialist', 'Leadership'].map((x) => [x, x]))}</select>`)}${field('Valid for (months)', html`<input type="number" name="validityMonths" min="1">`, 'Blank = no expiry')}${field('Annual value', html`<input type="number" name="annualValue" min="0" value="0">`)}${field('Renewal rule', html`<input name="renewal">`)}`,
        onSubmit: (d) => set((s) => s.quals.push({ id: uid('q-'), name: d.name, category: d.category, validityMonths: d.validityMonths ? Number(d.validityMonths) : null, annualValue: Number(d.annualValue) || 0, renewal: d.renewal }), `qualification ${d.name} added`),
      });
  });
}

function rulesDialog(fid, n) {
  const f = state.frameworks.find((x) => x.id === fid);
  const l = f.levels.find((x) => x.n === Number(n));
  const ruleBlock = (r, i) => html`<fieldset class="card" style="margin-bottom:10px"><legend>Rule ${i + 1}</legend>
    <div class="form-grid">${field('Label', html`<input name="label${i}" value="${r?.label || ''}">`)}${field('At least this many', html`<input type="number" min="1" name="min${i}" value="${r?.min || 1}">`)}</div>
    <div class="checks-box">${state.quals.map((q) => html`<label class="check"><input type="checkbox" data-multi name="q${i}" value="${q.id}" ${r?.qualIds.includes(q.id) ? 'checked' : ''}> ${q.name}</label>`)}</div></fieldset>`;
  dialog({
    title: `${f.name}: Level ${l.n} rules`,
    wide: true,
    body: html`<p class="hint">Each rule is “at least N of these qualifications” (TRN-88). Leave a rule's label blank to remove it.</p>${[0, 1, 2].map((i) => ruleBlock(l.rules[i], i))}`,
    onSubmit: (d) => {
      const rules = [0, 1, 2].filter((i) => d[`label${i}`] && d[`q${i}`]?.length).map((i) => ({ id: `r${i}`, label: d[`label${i}`], min: Math.min(Number(d[`min${i}`]) || 1, d[`q${i}`].length), qualIds: d[`q${i}`] }));
      if (!rules.length) return 'A level needs at least one rule.';
      commit(() => (l.rules = rules), { action: 'Skills level rules changed', detail: `${f.name} level ${l.n}` });
      toast('Rules updated');
    },
  });
}

// ------------------------------------------------------------------ Data, migration and audit

function renderData(pane, route) {
  const p = persona();
  const q = (route.query.q || '').toLowerCase();
  const legacy = [
    ['Probationer records', state.probationers.filter((x) => x.legacyId)],
    ['Intakes', state.intakes.filter((x) => x.legacyId)],
    ['Programme stage history', state.probationers.flatMap((x) => x.stageHistory.filter((h) => h.legacyId).map((h) => ({ ...h, officerId: x.officerId })))],
    ['Evidence', state.evidence.filter((x) => x.legacyId)],
    ['Competence sign-offs', state.signoffs.filter((x) => x.legacyId)],
  ];
  const audit = state.audit.filter((a) => !q || `${a.action} ${a.detail} ${officerName(a.by)}`.toLowerCase().includes(q));
  pane.innerHTML = String(html`
    <div class="grid grid-2">
      <section class="card"><h2>Demo data</h2>
        <p>Everything is stored in this browser only (local storage). Nothing is sent anywhere. Other people opening the demo see the original sample data.</p>
        <p><button class="btn btn-danger" data-act="reset">Reset demo data</button></p>
      </section>
      <section class="card"><h2>Legacy migration from PRS-PDP</h2>
        <p class="hint">Migrated records keep their original legacy ID next to the new record ID, for reconciliation (TRN-99, TRN-100). Sample records shown.</p>
        ${table(['Record type', 'Migrated', 'Example'], legacy.map(([k, list]) => [k, list.length, list[0] ? html`<span class="mono small">${list[0].legacyId}</span> → <span class="mono small">${list[0].id || list[0].officerId}</span>` : '—']))}
      </section>
    </div>
    <section class="card section"><h2>Audit log <span class="muted small">${state.audit.length} entries (TRN-03)</span></h2>
      ${can(p, 'viewAudit')
        ? html`<form class="filters" id="af"><label>Search<input name="q" value="${route.query.q || ''}" placeholder="Action, detail or person"></label></form>
          ${table(['When', 'Who', 'Role', 'Action', 'Detail'], audit.slice(0, 300).map((a) => [html`<span class="nowrap">${fmtDate(a.at)} ${a.at.slice(11, 16)}</span>`, officerName(a.by), a.role ? ROLES[a.role] : '', a.action, a.detail]))}`
        : html`<p class="muted">Only the Training Manager and Administrator can view the audit log.</p>`}
    </section>`);
  const af = $('#af', pane);
  if (af) liveFilter(af, (query) => {
    history.replaceState(null, '', `#/settings/data${query.q ? `?q=${encodeURIComponent(query.q)}` : ''}`);
    renderData(pane, { ...route, query });
  });
}

export { money };
