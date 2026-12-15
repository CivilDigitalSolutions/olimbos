// App shell: top bar, role switcher and hash router.
import './theme.js';
import { watchPickers } from './picker.js';
import { load, state, persona, me, subscribe, today, reset, officerName, save } from './store.js';
import { ROLES } from './seed.js';
import { html, $, toast, fmtDate, confirmDialog, enhanceSearch } from './util.js';
import { can } from './access.js';
import { runChecks } from './actions.js';

const views = {
  home: () => import('./views/home.js'),
  me: () => import('./views/officer.js'),
  officer: () => import('./views/officer.js'),
  officers: () => import('./views/officers.js'),
  courses: () => import('./views/courses.js'),
  course: () => import('./views/courses.js'),
  session: () => import('./views/courses.js'),
  quals: () => import('./views/quals.js'),
  pdp: () => import('./views/pdp.js'),
  exams: () => import('./views/exams.js'),
  allowances: () => import('./views/allowances.js'),
  budget: () => import('./views/budget.js'),
  reports: () => import('./views/reports.js'),
  inbox: () => import('./views/inbox.js'),
  settings: () => import('./views/settings.js'),
  print: () => import('./views/print.js'),
};

export function navItems(p) {
  const r = p.role;
  // Everyone, officer or police staff, has their own record
  const items = [['home', 'Home'], ['me', 'My record']];
  if (r === 'probationer') items.push([`pdp/${p.officerId}`, 'My PDP']);
  if (['supervisor', 'trainingManager', 'trainingTeam', 'admin', 'civhr'].includes(r)) items.push(['officers', r === 'supervisor' ? 'My team' : r === 'civhr' ? 'Officers' : 'People']);
  if (['tutor', 'supervisor', 'trainingManager', 'trainingTeam', 'admin'].includes(r)) items.push(['pdp', r === 'tutor' ? 'My probationers' : 'PDP']);
  if (r !== 'civhr') items.push(['courses', 'Courses']);
  if (can(p, 'approveQualifications') || can(p, 'verifyCertificates') || r === 'admin') items.push(['quals', 'Qualifications']);
  if (can(p, 'manageExams') || r === 'admin') items.push(['exams', 'Exams']);
  if (['trainingManager', 'trainingTeam', 'civhr', 'admin'].includes(r)) items.push(['allowances', 'Allowances']);
  if (can(p, 'viewBudget')) items.push(['budget', 'Budget']);
  if (can(p, 'viewReports')) items.push(['reports', 'Reports']);
  items.push(['settings', 'Settings']);
  return items;
}

function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = h.split('?');
  const [name, ...params] = path.split('/').filter(Boolean);
  return { name: name || 'home', params, query: Object.fromEntries(new URLSearchParams(qs)), path };
}

function unread() {
  const p = persona();
  return state.notifications.filter((n) => n.to === p.officerId && !n.read).length;
}

function renderShell() {
  const p = persona();
  const route = parseRoute();
  const nav = navItems(p);
  const groups = {};
  for (const x of state.personas) (groups[ROLES[x.role]] ??= []).push(x);
  $('#app').innerHTML = String(html`
    <header class="topbar">
      <a class="brand" href="#/home"><img src="icons/icon.svg" alt="" width="28" height="28" /><span>Training &amp; Development</span></a>
      <nav class="tabs" aria-label="Main">
        ${nav.map(([k, label]) => html`<a href="#/${k}" data-nav="${k}" class="${route.path === k || (route.name === k.split('/')[0] && !k.includes('/') && !(k === 'pdp' && p.role === 'probationer')) ? 'active' : ''}">${label}</a>`)}
      </nav>
      <a class="bell" href="#/inbox" aria-label="Notifications (${unread()} unread)" title="Notifications">🔔${unread() ? html`<span class="count">${unread()}</span>` : ''}</a>
    </header>
    <div class="demo-strip" role="region" aria-label="Demo controls">
      <div class="role-switch">
        <label for="persona">Viewing as</label>
        <select id="persona" data-person="persona">
          ${Object.entries(groups).map(
            ([role, list]) => html`<optgroup label="${role}">${list.map((x) => html`<option value="${x.id}">${officerName(x.officerId)} · ${ROLES[x.role]}${x.custom ? ' (new joiner)' : ''}</option>`)}</optgroup>`,
          )}
        </select>
      </div>
      <span><strong>Demo</strong> · ${state.settings.orgName} · made-up people and data. <span class="ph" style="margin:0">Placeholder</span> marks assumptions to confirm.</span>
      <span class="muted">Demo date ${fmtDate(today())}${state.settings.demoDate ? ' (changed in Settings)' : ''}</span>
      <a href="#/settings" class="small">Settings, onboarding and roles</a>
    </div>
    <main id="view" tabindex="-1"></main>
  `);
  $('#persona').value = p.id;
  $('#persona').addEventListener('change', (e) => {
    state.currentPersona = e.target.value;
    save();
    toast(`Now viewing as ${officerName(persona().officerId)}, ${ROLES[persona().role]}`);
    if (location.hash === '#/home') rerender();
    else location.hash = '#/home';
  });
}

let token = 0;
let lastRouteKey = '';
export async function rerender({ keepScroll = true } = {}) {
  const t = ++token;
  const route = parseRoute();
  const key = location.hash;
  const scroll = keepScroll && key === lastRouteKey ? window.scrollY : 0;
  const focusId = document.activeElement?.id;
  const loader = views[route.name];
  if (!loader) {
    location.replace('#/home');
    return;
  }
  // Load the screen first, then draw the shell and the screen together, so the page never shows empty
  let mod;
  try {
    mod = await loader();
  } catch (e) {
    mod = { render: () => { throw e; } };
  }
  if (t !== token) return;
  renderShell();
  const view = $('#view');
  try {
    const container = document.createElement('div');
    view.innerHTML = '';
    view.append(container);
    await mod.render(container, route);
    enhanceSearch(container);
    document.title = `${$('h1', container)?.textContent || 'Training & Development'} · Training & Development (demo)`;
  } catch (e) {
    console.error(e);
    view.innerHTML = String(html`<div class="alert alert-bad"><div><strong>Something went wrong.</strong> ${e.message}</div></div>`);
  }
  if (key !== lastRouteKey) {
    window.scrollTo(0, 0);
    view.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, scroll);
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  }
  lastRouteKey = key;
  document.body.dataset.rendered = `${key}|${t}`;
}

function boot() {
  load();
  watchPickers();
  // Daily checks (expiry, overdue reviews, exam failures) run each time the app opens
  const key = `checks:${today()}`;
  if (state.lastChecks !== key) {
    runChecks();
    state.lastChecks = key;
    save();
  }
  subscribe(() => rerender());
  window.addEventListener('hashchange', () => rerender({ keepScroll: false }));
  rerender({ keepScroll: false });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

export function resetDemo() {
  confirmDialog('Reset demo data?', 'This puts back all the sample people, courses and settings, and removes anything you have added in this browser.', () => {
    reset();
    runChecks();
    toast('Demo data reset');
  }, { submit: 'Reset', danger: true });
}

boot();
