// The demo's data, kept in this browser (localStorage). "Reset demo data" puts the samples back.
import { seed } from './seed.js';
import { DEFAULT_SETTINGS } from './defaults.js';

const KEY = 'trn-demo-state-v1';
const listeners = new Set();
export let state = null;
let rev = 0;

function realToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function today() {
  return state?.settings?.demoDate || realToday();
}

function mergeDefaults(target, defaults) {
  for (const [k, v] of Object.entries(defaults)) {
    if (target[k] === undefined) target[k] = structuredClone(v);
    else if (v && typeof v === 'object' && !Array.isArray(v)) mergeDefaults(target[k], v);
  }
}

// Bring data saved by an earlier version of the demo up to date.
function migrate(st) {
  st.actings ??= [];
  for (const o of st.officers) {
    // Staff saved before staff had bands and a probation status: treat them as substantive
    if (!o.civilian || o.band !== undefined) continue;
    o.band = 'Band C';
    o.probationCompleted ??= o.startDate;
  }
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      state = JSON.parse(raw);
      mergeDefaults(state.settings, DEFAULT_SETTINGS);
      migrate(state);
    }
  } catch {
    state = null;
  }
  if (!state) state = seed(realToday());
  rev++;
  return state;
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: the demo still works for this visit */
  }
}

export function reset() {
  const persona = state?.currentPersona;
  state = seed(realToday());
  if (persona && state.personas.some((p) => p.id === persona)) state.currentPersona = persona;
  save();
  rev++;
  emit();
}

export function revision() {
  return rev;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn();
}

export function uid(prefix) {
  state.seq = (state.seq || 1000) + 1;
  return `${prefix}${state.seq}`;
}

export function persona() {
  return state.personas.find((p) => p.id === state.currentPersona) || state.personas[0];
}

export function me() {
  return officer(persona().officerId);
}

export function officer(id) {
  return state.officers.find((o) => o.id === id);
}

export function officerName(id) {
  const o = officer(id);
  if (!o) return id ? '(unknown)' : '';
  return o.rank && o.rank !== 'Staff' ? `${o.rank} ${o.name}` : o.name;
}

/**
 * Make a change. `fn` edits state; `audit` is { action, detail } for the audit trail (TRN-03).
 */
export function commit(fn, audit) {
  const out = fn(state);
  if (audit) log(audit.action, audit.detail);
  save();
  rev++;
  emit();
  return out;
}

export function log(action, detail = '') {
  const now = new Date();
  const time = now.toTimeString().slice(0, 8);
  state.audit.unshift({ id: uid('au'), at: `${today()}T${time}`, by: persona().officerId, role: persona().role, action, detail });
  if (state.audit.length > 2000) state.audit.length = 2000;
}

/**
 * Queue a (simulated) notification. `key` stops the same message being queued twice.
 * to: officer id
 */
export function notify({ to, subject, body, key, kind = 'info' }) {
  if (key && state.notifications.some((n) => n.key === key)) return false;
  state.notifications.unshift({ id: uid('nt'), to, subject, body, key, kind, date: today(), channel: state.settings.notifications.channel, read: false });
  return true;
}
