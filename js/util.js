// Small UI helpers: safe HTML templates, formatting, dialogs and toasts.
import { state } from './store.js';

class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Raw(String(s));

export function esc(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(esc).join('');
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => (out += esc(v) + strings[i + 1]));
  return new Raw(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
export function fmtMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
export function money(n, dp = 2) {
  const cur = state?.settings?.currency ?? '€';
  const v = Number(n) || 0;
  return `${v < 0 ? '−' : ''}${cur}${Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
}

export function badge(text, tone = 'neutral') {
  return html`<span class="badge badge-${tone}">${text}</span>`;
}

/** Marks a value that comes from an unconfirmed placeholder setting. */
export function ph(path, title = 'Placeholder value: confirm with the client') {
  if (state?.confirmed?.[path]) return '';
  return html`<a class="ph" href="#/settings?focus=${encodeURIComponent(path)}" title="${title}">Placeholder</a>`;
}

export function phList(name) {
  if (state?.confirmed?.[`list:${name}`]) return '';
  return html`<a class="ph" href="#/settings/config" title="Sample configuration: replace with the client's">Sample</a>`;
}

export function empty(text) {
  return html`<p class="empty">${text}</p>`;
}

let toastTimer;
export function toast(text, tone = 'ok') {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.className = `toast toast-${tone} show`;
  el.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

/**
 * Open a dialog with a form.
 * onSubmit(data: object of form values, form) -> return false to keep it open, or a string error.
 */
export function dialog({ title, body, submit = 'Save', cancel = 'Cancel', onSubmit, wide = false, danger = false }) {
  const dlg = document.createElement('dialog');
  dlg.className = `dlg${wide ? ' dlg-wide' : ''}`;
  dlg.setAttribute('aria-labelledby', 'dlg-title');
  dlg.innerHTML = String(html`<form method="dialog" class="dlg-form" novalidate>
    <header class="dlg-head"><h2 id="dlg-title">${title}</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></header>
    <div class="dlg-body">${body}</div>
    <p class="form-error" role="alert" hidden></p>
    <footer class="dlg-foot">
      ${cancel ? html`<button type="button" class="btn" data-close>${cancel}</button>` : ''}
      ${submit ? html`<button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${submit}</button>` : ''}
    </footer>
  </form>`);
  document.body.append(dlg);
  const form = dlg.querySelector('form');
  const close = () => {
    dlg.close();
    dlg.remove();
  };
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    const data = formData(form);
    const r = onSubmit ? onSubmit(data, form) : true;
    if (typeof r === 'string') {
      const err = form.querySelector('.form-error');
      err.textContent = r;
      err.hidden = false;
      return;
    }
    if (r !== false) close();
  });
  dlg.showModal();
  const first = form.querySelector('.dlg-body input:not([type=hidden]), .dlg-body select, .dlg-body textarea');
  (first || form.querySelector('[type=submit]'))?.focus();
  return { dlg, form, close };
}

export function confirmDialog(title, text, onYes, { submit = 'Confirm', danger = false } = {}) {
  return dialog({ title, body: html`<p>${text}</p>`, submit, danger, onSubmit: () => (onYes(), true) });
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') {
      if (el.dataset.multi != null) {
        out[el.name] ??= [];
        if (el.checked) out[el.name].push(el.value);
      } else out[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type === 'file') out[el.name] = el.files;
    else if (el.tagName === 'SELECT' && el.multiple) out[el.name] = [...el.selectedOptions].map((o) => o.value);
    else out[el.name] = el.value;
  }
  return out;
}

export function options(list, selected) {
  return list.map(([v, label]) => html`<option value="${v}" ${String(v) === String(selected) ? raw('selected') : ''}>${label}</option>`);
}

export function field(label, control, hint) {
  return html`<label class="field"><span class="field-label">${label}</span>${control}${hint ? html`<span class="hint">${hint}</span>` : ''}</label>`;
}

export function download(bytes, name, type) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function table(headers, rows, { cls = '', caption } = {}) {
  return html`<div class="table-wrap"><table class="tbl ${cls}">
    ${caption ? html`<caption>${caption}</caption>` : ''}
    <thead><tr>${headers.map((h) => html`<th scope="col">${h === '' ? html`<span class="sr-only">Actions</span>` : h}</th>`)}</tr></thead>
    <tbody>${rows.length ? rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`) : html`<tr><td colspan="${headers.length}" class="empty">Nothing to show</td></tr>`}</tbody>
  </table></div>`;
}

export function initials(name) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
