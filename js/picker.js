// Searchable person picker. Any <select data-person="officer|persona"> becomes a combobox:
// type part of a name, staff number or team, and pick from the filtered list.
// The original <select> stays in the page (hidden) and keeps the value, so forms and
// change listeners work exactly as before. Follows the ARIA 1.2 combobox pattern.
import { state } from './store.js';

let seq = 0;

/** Extra text shown under each option and used for searching. */
function detailFor(kind, value) {
  if (!value || !state) return '';
  const officerId = kind === 'persona' ? state.personas.find((p) => p.id === value)?.officerId : value;
  const o = state.officers.find((x) => x.id === officerId);
  if (!o) return '';
  return [o.staffNo, o.civilian ? `Police staff, ${o.band || ''}`.replace(/, $/, '') : null, o.team].filter(Boolean).join(' · ');
}

function enhance(select) {
  if (select.dataset.pickerReady) return;
  select.dataset.pickerReady = '1';
  const n = ++seq;
  const kind = select.dataset.person;
  const wrap = document.createElement('span');
  wrap.className = 'picker';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = `picker-${n}`;
  input.className = 'picker-input';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = 'Type a name or staff number';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', `picker-${n}-list`);
  const list = document.createElement('ul');
  list.id = `picker-${n}-list`;
  list.className = 'picker-list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  const live = document.createElement('span');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  wrap.append(input, list, live);
  select.before(wrap);

  // The label now belongs to the text box; the select is kept only for its value
  if (select.id) {
    const lab = document.querySelector(`label[for="${CSS.escape(select.id)}"]`);
    if (lab) {
      lab.htmlFor = input.id;
      lab.id ||= `picker-${n}-label`;
      list.setAttribute('aria-labelledby', lab.id);
    }
  }
  if (select.getAttribute('aria-label')) input.setAttribute('aria-label', select.getAttribute('aria-label'));
  const fieldLabel = select.closest('label')?.querySelector('.field-label');
  if (fieldLabel) {
    fieldLabel.id ||= `picker-${n}-label`;
    list.setAttribute('aria-labelledby', fieldLabel.id);
  }
  select.classList.add('sr-only');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  if (select.required) input.required = true;
  if (select.disabled) input.disabled = true;

  const items = () =>
    [...select.options].map((o) => ({ value: o.value, text: o.textContent.trim(), group: o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : '', detail: detailFor(kind, o.value) }));
  const selectedText = () => select.selectedOptions[0]?.textContent.trim() || '';
  let shown = [];
  let active = -1;
  let typed = false;

  const show = () => (input.value = selectedText());
  const close = () => {
    list.hidden = true;
    window.removeEventListener('resize', place);
    document.removeEventListener('scroll', place, true);
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };
  const setActive = (i) => {
    active = i;
    [...list.children].forEach((li, k) => li.classList.toggle('active', k === i));
    const li = list.children[i];
    if (li && shown[i]) {
      input.setAttribute('aria-activedescendant', li.id);
      li.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const draw = (query) => {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    shown = items().filter((it) => words.every((w) => `${it.text} ${it.detail} ${it.group}`.toLowerCase().includes(w)));
    list.innerHTML = '';
    shown.forEach((it, i) => {
      const li = document.createElement('li');
      li.id = `picker-${n}-opt-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(it.value === select.value));
      const main = document.createElement('span');
      main.textContent = it.text || '—';
      li.append(main);
      if (it.detail) {
        const sub = document.createElement('span');
        sub.className = 'picker-sub';
        sub.textContent = it.detail;
        li.append(sub);
      }
      li.addEventListener('click', () => choose(i));
      list.append(li);
    });
    if (!shown.length) {
      const li = document.createElement('li');
      li.className = 'picker-empty';
      li.textContent = 'No matches';
      li.setAttribute('aria-hidden', 'true');
      list.append(li);
    }
    live.textContent = words.length ? `${shown.length} match${shown.length === 1 ? '' : 'es'}` : '';
  };
  // The list is placed against the window, so a scrolling dialog or table never cuts it off.
  // It opens upwards when there is more room above.
  const place = () => {
    if (list.hidden) return;
    const r = input.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 200 && above > below;
    list.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - Math.max(r.width, 240) - 4))}px`;
    list.style.width = `${Math.max(r.width, 240)}px`;
    list.style.maxHeight = `${Math.min(280, up ? above : below)}px`;
    list.style.top = up ? '' : `${r.bottom + 2}px`;
    list.style.bottom = up ? `${window.innerHeight - r.top + 2}px` : '';
  };
  const open = (query = '') => {
    draw(query);
    list.hidden = false;
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    place();
    input.setAttribute('aria-expanded', 'true');
    const cur = shown.findIndex((it) => it.value === select.value);
    setActive(query ? (shown.length ? 0 : -1) : cur);
  };
  const choose = (i) => {
    const it = shown[i];
    if (!it) return;
    typed = false;
    close();
    if (select.value !== it.value) {
      select.value = it.value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    show();
    input.focus();
  };

  // Keep focus in the text box while clicking an option
  list.addEventListener('mousedown', (e) => e.preventDefault());
  input.addEventListener('focus', () => input.select());
  input.addEventListener('click', () => (list.hidden ? open() : close()));
  input.addEventListener('input', () => {
    typed = true;
    open(input.value);
  });
  input.addEventListener('keydown', (e) => {
    const isOpen = !list.hidden;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) open(typed ? input.value : '');
      else if (shown.length) setActive(Math.min(active + 1, shown.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen && shown.length) setActive(Math.max(active - 1, 0));
    } else if (e.key === 'Enter') {
      if (isOpen) {
        e.preventDefault();
        if (active >= 0) choose(active);
      }
    } else if (e.key === 'Escape') {
      if (isOpen || typed) {
        // Close the list (and undo typing) without closing a dialog around it
        e.preventDefault();
        e.stopPropagation();
        typed = false;
        close();
        show();
      }
    } else if (e.key === 'Tab' && isOpen && typed && active >= 0) {
      choose(active);
    }
  });
  input.addEventListener('blur', () => {
    typed = false;
    close();
    show();
  });
  // If code changes the select, show it
  select.addEventListener('change', show);
  show();
}

/** Turn every person drop-down in `root` into a searchable picker. */
export function enhancePickers(root = document) {
  root.querySelectorAll('select[data-person]').forEach(enhance);
}

/** Watch the page so pickers drawn later (screens, dialogs, wizard steps) are enhanced too. */
export function watchPickers() {
  enhancePickers();
  new MutationObserver((records) => {
    for (const r of records) for (const node of r.addedNodes) if (node.nodeType === 1) {
      if (node.matches?.('select[data-person]')) enhance(node);
      else if (node.querySelector) enhancePickers(node);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
