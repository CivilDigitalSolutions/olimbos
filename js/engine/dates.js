// Date helpers. All dates are ISO strings ('YYYY-MM-DD') and are handled in UTC,
// so results never shift with the viewer's time zone.

const DAY = 86400000;

export function parse(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fmt(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  return fmt(parse(iso) + n * DAY);
}

export function diffDays(a, b) {
  // whole days from a to b (b - a)
  return Math.round((parse(b) - parse(a)) / DAY);
}

export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = daysInMonth(target.getUTCFullYear(), target.getUTCMonth() + 1);
  target.setUTCDate(Math.min(d, last));
  return fmt(target.getTime());
}

export function addYears(iso, n) {
  return addMonths(iso, n * 12);
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthStart(iso) {
  return iso.slice(0, 8) + '01';
}

export function nextMonthStart(iso) {
  return addMonths(monthStart(iso), 1);
}

export function monthEnd(iso) {
  const [y, m] = iso.split('-').map(Number);
  return `${iso.slice(0, 8)}${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

export function monthKey(iso) {
  return iso.slice(0, 7);
}

/** Every date from a to b inclusive. */
export function* eachDay(a, b) {
  for (let t = parse(a), end = parse(b); t <= end; t += DAY) yield fmt(t);
}

export function maxDate(...ds) {
  return ds.filter(Boolean).sort().at(-1) ?? null;
}

export function minDate(...ds) {
  return ds.filter(Boolean).sort()[0] ?? null;
}

/** Start of the financial year containing iso. startMonth is 1-12. */
export function fyStart(iso, startMonth) {
  const [y, m] = iso.split('-').map(Number);
  const year = m >= startMonth ? y : y - 1;
  return `${year}-${String(startMonth).padStart(2, '0')}-01`;
}

export function fyLabel(startIso) {
  const y = Number(startIso.slice(0, 4));
  return startIso.slice(5, 7) === '01' ? String(y) : `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
}

export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart <= bEnd && bStart <= aEnd;
}

export function weekday(iso) {
  return new Date(parse(iso)).getUTCDay();
}
