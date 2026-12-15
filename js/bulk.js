// Bulk upload of new joiners: read a CSV file, check every row, and turn good rows into onboarding records.
// Pure functions (no screen code) so they can be tested in Node.
import { STAFF_BANDS } from './defaults.js';

/** Columns in the upload template, in order. `req` = must be filled in. */
export const COLUMNS = [
  { key: 'rank', label: 'Rank', req: true, hint: 'PC, Sgt, Insp or Staff (police staff)' },
  { key: 'name', label: 'Name', req: true, hint: 'First and last name' },
  { key: 'staff_no', label: 'Staff number', req: true, hint: 'Must be new and unique' },
  { key: 'status', label: 'Status', req: false, hint: 'Probationer or Substantive, for officers and staff. Blank = Probationer for PC and police staff, Substantive for Sgt and Insp' },
  { key: 'band', label: 'Staff band', req: false, hint: 'Police staff only, and required for them: Band A to Band H (sample bands)' },
  { key: 'start_date', label: 'Start date', req: true, hint: 'YYYY-MM-DD or DD/MM/YYYY' },
  { key: 'team', label: 'Team', req: true, hint: 'Team or unit name' },
  { key: 'email', label: 'Email', req: false, hint: 'Blank = made up from the name' },
  { key: 'tacos', label: 'TACOS', req: false, hint: 'New or Old; blank = New' },
  { key: 'line_manager_staff_no', label: 'Line manager staff number', req: false, hint: 'An existing person' },
  { key: 'probation_completed', label: 'Probation completed', req: false, hint: 'Substantive officers: date probation ended; blank = start date' },
  { key: 'intake', label: 'Intake', req: false, hint: 'Probationers: intake reference, or "new"; blank = the current active intake' },
  { key: 'tutor_staff_no', label: 'Tutor staff number', req: false, hint: 'Probationers: blank = assign later' },
  { key: 'supervisor_staff_no', label: 'Supervisor staff number', req: false, hint: 'Probationers: blank = the line manager' },
  { key: 'rota', label: 'Rota', req: false, hint: 'shift or days; blank = shift' },
];

/** Read CSV text (commas, quoted fields with "" escapes, CRLF or LF). Returns an array of rows of strings. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const csvCell = (v) => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Match a header cell to a column key, by key or label, ignoring case, spaces and punctuation. */
function columnFor(header) {
  const h = norm(header);
  return COLUMNS.find((c) => norm(c.key) === h || norm(c.label) === h)?.key || null;
}

const RANKS = { pc: 'PC', constable: 'PC', sgt: 'Sgt', sergeant: 'Sgt', insp: 'Insp', inspector: 'Insp', staff: 'Staff', policestaff: 'Staff', civilian: 'Staff', civilianstaff: 'Staff' };

/** "2027-01-04", "04/01/2027" or "4/1/2027" (day first) to ISO, or null. */
export function readDate(v) {
  const s = String(v || '').trim();
  let y, m, d;
  let r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (r) [, y, m, d] = r;
  else if ((r = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))) [, d, m, y] = r;
  else return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const t = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso ? null : iso;
}

/**
 * Check every row against the current data.
 * Returns { rows: [{ line, values, d, errors, warnings }], unknownColumns, missingColumns }.
 * `d` is ready for the onboarding action when `errors` is empty.
 */
export function checkJoiners(table, state) {
  const [header = [], ...body] = table;
  const keys = header.map(columnFor);
  const unknownColumns = header.filter((h, i) => h.trim() && !keys[i]);
  const missingColumns = COLUMNS.filter((c) => c.req && !keys.includes(c.key)).map((c) => c.label);
  const byStaffNo = new Map(state.officers.map((o) => [o.staffNo.toLowerCase(), o]));
  const seen = new Map();
  const activeIntake = state.intakes.find((i) => i.status === 'Active');

  const rows = body.map((cells, n) => {
    const v = {};
    keys.forEach((k, i) => k && (v[k] = String(cells[i] ?? '').trim()));
    const errors = [];
    const warnings = [];
    for (const c of COLUMNS) if (c.req && !v[c.key]) errors.push(`${c.label} is missing.`);

    const rank = RANKS[norm(v.rank)];
    if (v.rank && !rank) errors.push(`Rank "${v.rank}" is not PC, Sgt, Insp or Staff.`);
    const civilian = rank === 'Staff';

    const staffNo = v.staff_no || '';
    if (staffNo) {
      if (byStaffNo.has(staffNo.toLowerCase())) errors.push(`Staff number ${staffNo} is already in use.`);
      if (seen.has(staffNo.toLowerCase())) errors.push(`Staff number ${staffNo} is also on row ${seen.get(staffNo.toLowerCase())}.`);
      seen.set(staffNo.toLowerCase(), n + 2);
    }

    const startDate = v.start_date ? readDate(v.start_date) : null;
    if (v.start_date && !startDate) errors.push(`Start date "${v.start_date}" is not a date.`);

    let probation = 'none';
    if (rank) {
      const st = norm(v.status);
      if (!st) probation = rank === 'PC' || civilian ? 'probationer' : 'completed';
      else if (st === 'probationer' || st === 'probation') probation = 'probationer';
      else if (st === 'substantive') probation = 'completed';
      else {
        probation = null;
        errors.push(`Status "${v.status}" must be Probationer or Substantive.`);
      }
    }
    let band = null;
    if (civilian) {
      band = STAFF_BANDS.find((b) => norm(b) === norm(v.band) || norm(b) === `band${norm(v.band)}`) || null;
      if (!v.band) errors.push('Staff band is missing (police staff need one).');
      else if (!band) errors.push(`Staff band "${v.band}" is not one of ${STAFF_BANDS[0]} to ${STAFF_BANDS[STAFF_BANDS.length - 1]}.`);
    } else if (v.band) warnings.push('Staff band is only used for police staff.');

    let probationCompleted = '';
    if (probation === 'completed') {
      probationCompleted = v.probation_completed ? readDate(v.probation_completed) : startDate;
      if (v.probation_completed && !probationCompleted) errors.push(`Probation completed "${v.probation_completed}" is not a date.`);
    }

    const who = (col, label) => {
      if (!v[col]) return null;
      const o = byStaffNo.get(v[col].toLowerCase());
      if (!o) errors.push(`${label} ${v[col]} is not a known staff number.`);
      return o || null;
    };
    const lm = who('line_manager_staff_no', 'Line manager');

    let intakeId = null;
    let tutor = null;
    let supervisor = null;
    if (probation === 'probationer' && !civilian) {
      if (!v.intake) {
        intakeId = activeIntake?.id || 'new';
        if (!activeIntake) warnings.push('No active intake: a new one will be created.');
      } else if (norm(v.intake) === 'new') intakeId = 'new';
      else {
        intakeId = state.intakes.find((i) => norm(i.ref) === norm(v.intake))?.id || null;
        if (!intakeId) errors.push(`Intake ${v.intake} does not exist (use "new" to create one).`);
      }
      tutor = who('tutor_staff_no', 'Tutor');
      if (tutor && !tutor.probationCompleted) errors.push(`Tutor ${tutor.staffNo} must be a substantive officer.`);
      supervisor = who('supervisor_staff_no', 'Supervisor') || lm;
      if (!tutor) warnings.push('No tutor yet: assign one later.');
    } else if (v.intake || v.tutor_staff_no || v.supervisor_staff_no) warnings.push(civilian ? 'Intake, tutor and supervisor are only used for officers on probation (the PDP).' : 'Intake, tutor and supervisor are only used for probationers.');

    const tacos = !v.tacos ? 'New' : norm(v.tacos) === 'old' ? 'Old' : norm(v.tacos) === 'new' ? 'New' : null;
    if (!tacos) errors.push(`TACOS "${v.tacos}" must be New or Old.`);
    const rota = !v.rota ? (civilian ? 'days' : 'shift') : ['shift', 'days'].includes(norm(v.rota)) ? norm(v.rota) : null;
    if (!rota) errors.push(`Rota "${v.rota}" must be shift or days.`);
    if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) errors.push(`Email "${v.email}" does not look right.`);

    const d = {
      rank,
      band,
      name: v.name || '',
      staffNo,
      email: v.email || `${(v.name || '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@example.org`,
      team: v.team || '',
      startDate,
      tacos,
      lineManagerId: lm?.id || null,
      rota,
      probation,
      probationCompleted,
      intakeId,
      tutorId: tutor?.id || null,
      supervisorId: supervisor?.id || null,
      prior: [],
      sessions: [],
      role: '',
    };
    return { line: n + 2, values: v, d, errors, warnings };
  });
  return { rows, unknownColumns, missingColumns };
}

/** Template with column headings, guidance and two example rows (fictional). */
export function templateCsv(state, today) {
  const intake = state.intakes.find((i) => i.status === 'Active')?.ref || 'new';
  return toCsv([
    COLUMNS.map((c) => c.key),
    ['PC', 'Example Probationer', 'P9001', 'Probationer', '', today, 'Response Team A', '', 'New', 'P0874', '', intake, 'P1588', 'P0874', 'shift'],
    ['Sgt', 'Example Transferee', 'P9002', 'Substantive', '', today, 'Response Team B', '', 'New', 'P0412', '2015-04-01', '', '', '', 'shift'],
    ['Staff', 'Example Staff Member', 'S9003', 'Probationer', 'Band C', today, 'Training & Development', '', '', 'P0412', '', '', '', '', 'days'],
  ]);
}

/** A ready-made sample upload for the demo: mostly good rows, plus a few with mistakes to show the checks. */
export function sampleCsv(state, today) {
  const intake = state.intakes.find((i) => i.status === 'Active')?.ref || 'new';
  return toCsv([
    COLUMNS.map((c) => c.label),
    ['PC', 'Harley Dunn', 'P2401', 'Probationer', '', today, 'Response Team A', '', 'New', 'P0874', '', 'new', 'P1588', 'P0874', 'shift'],
    ['PC', 'Sasha Rowe', 'P2402', 'Probationer', '', today, 'Response Team A', '', 'New', 'P0874', '', 'new', 'P1043', 'P0874', 'shift'],
    ['PC', 'Drew Okafor', 'P2403', 'Probationer', '', today, 'Response Team B', '', 'New', 'P0951', '', 'new', '', '', 'shift'],
    ['PC', 'Frankie Lowe', 'P2404', '', '', today, 'Response Team B', '', 'New', 'P0951', '', intake, 'P1890', 'P0951', 'shift'],
    ['Sgt', 'Noel Varga', 'P2405', 'Substantive', '', today, 'Response Team B', 'noel.varga@example.org', 'New', 'P0412', '2014-09-01', '', '', '', 'shift'],
    ['Staff', 'Indy Marsh', 'S2406', '', 'Band B', today, 'Training & Development', '', '', 'P0412', '', '', '', '', 'days'],
    ['Staff', 'Kit Ramos', 'S2407', 'Substantive', 'Band D', today, 'Digital Services', '', '', 'S0450', '2023-05-01', '', '', '', 'days'],
    ['PC', 'Remy Stone', 'P2210', 'Probationer', '', today, 'Response Team A', '', 'New', 'P0874', '', 'INT-1999-01', '', '', 'shift'],
    ['PC', 'Lou Carter', 'P2408', 'Trainee', '', '31/02/2027', 'Response Team A', '', 'New', 'P9999', '', '', '', '', 'shift'],
  ]);
}
