// Light / dark mode. A viewer preference, kept apart from the demo data so "Reset demo data" leaves it alone.
const KEY = 'trn-demo-theme';
export const THEMES = [['system', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']];
const media = matchMedia('(prefers-color-scheme: dark)');

export function getTheme() {
  const t = localStorage.getItem(KEY);
  return THEMES.some(([k]) => k === t) ? t : 'system';
}

export function applyTheme() {
  const t = getTheme();
  document.documentElement.dataset.theme = t === 'system' ? (media.matches ? 'dark' : 'light') : t;
  document.documentElement.dataset.themeChoice = t;
}

export function setTheme(t) {
  if (t === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, t);
  applyTheme();
}

media.addEventListener('change', applyTheme);
applyTheme();
