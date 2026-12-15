// Bulk upload of new joiners: CSV reading and the row checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, toCsv, checkJoiners, readDate, sampleCsv, templateCsv } from '../js/bulk.js';
import { seed } from '../js/seed.js';

const T = '2026-12-15';

test('CSV: quotes, commas, line endings and a byte-order mark', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n\n1,\n'), [['a', 'b'], ['x, y', 'say "hi"'], ['1', '']]);
  assert.deepEqual(parseCsv(toCsv([['a,b', 'c"d', 'e\nf']])), [['a,b', 'c"d', 'e\nf']]);
});

test('dates: ISO or day first, impossible dates refused', () => {
  assert.equal(readDate('2027-01-04'), '2027-01-04');
  assert.equal(readDate('4/1/2027'), '2027-01-04');
  assert.equal(readDate('31/02/2027'), null);
  assert.equal(readDate('next week'), null);
});

test('sample file: good rows ready, mistakes caught row by row', () => {
  const state = seed(T);
  const { rows, missingColumns } = checkJoiners(parseCsv(sampleCsv(state, T)), state);
  assert.deepEqual(missingColumns, []);
  const byName = Object.fromEntries(rows.map((r) => [r.d.name, r]));
  for (const n of ['Harley Dunn', 'Sasha Rowe', 'Drew Okafor', 'Frankie Lowe', 'Noel Varga', 'Indy Marsh', 'Kit Ramos']) assert.deepEqual(byName[n].errors, [], n);
  assert.equal(byName['Harley Dunn'].d.probation, 'probationer');
  assert.equal(byName['Frankie Lowe'].d.probation, 'probationer', 'blank status for a PC = probationer');
  assert.equal(byName['Noel Varga'].d.probation, 'completed');
  assert.equal(byName['Noel Varga'].d.probationCompleted, '2014-09-01');
  assert.equal(byName['Indy Marsh'].d.probation, 'probationer', 'police staff can be probationers');
  assert.equal(byName['Indy Marsh'].d.band, 'Band B');
  assert.equal(byName['Indy Marsh'].d.intakeId, null, 'staff do not join a PDP intake');
  assert.equal(byName['Kit Ramos'].d.probation, 'completed');
  assert.equal(byName['Kit Ramos'].d.probationCompleted, '2023-05-01');
  assert.equal(byName['Harley Dunn'].d.tutorId, 'o3');
  assert.equal(byName['Drew Okafor'].d.supervisorId, 'o15', 'supervisor defaults to the line manager');
  assert.match(byName['Remy Stone'].errors.join(' '), /P2210 is already in use/);
  assert.match(byName['Remy Stone'].errors.join(' '), /Intake INT-1999-01 does not exist/);
  const lou = byName['Lou Carter'].errors.join(' ');
  for (const re of [/Status "Trainee"/, /Start date/, /Line manager P9999/]) assert.match(lou, re);
});

test('template: headings recognised, duplicate rows and missing columns reported', () => {
  const state = seed(T);
  const tbl = parseCsv(templateCsv(state, T));
  assert.equal(checkJoiners(tbl, state).rows.every((r) => !r.errors.length), true);
  const dup = checkJoiners([...tbl, tbl[1]], state);
  assert.match(dup.rows.at(-1).errors.join(' '), /also on row 2/);
  const noBand = checkJoiners([['Rank', 'Name', 'Staff number', 'Start date', 'Team', 'Band'], ['Staff', 'A Person', 'S7777', '2027-01-04', 'HR', ''], ['Staff', 'B Person', 'S7778', '2027-01-04', 'HR', 'Band Z'], ['Staff', 'C Person', 'S7779', '2027-01-04', 'HR', 'c']], state);
  assert.match(noBand.rows[0].errors.join(' '), /Staff band is missing/);
  assert.match(noBand.rows[1].errors.join(' '), /"Band Z" is not one of/);
  assert.equal(noBand.rows[2].d.band, 'Band C', 'a bare letter is read as a band');
  const partial = checkJoiners([['Name', 'Staff number'], ['A Person', 'P7777']], state);
  assert.deepEqual(partial.missingColumns, ['Rank', 'Start date', 'Team']);
});
