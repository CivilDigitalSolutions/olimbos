// Sample data for the demo. Every person, course, provider and figure is made up.
// Dates are relative to "today", so the demo always looks current.
import { addDays, addMonths, monthStart } from './engine/dates.js';
import { DEFAULT_SETTINGS } from './defaults.js';
import { reviewSchedule } from './engine/pdp.js';
import { trainingDuties } from './engine/scheduling.js';

export const ROLES = {
  officer: 'Officer',
  probationer: 'Probationer',
  tutor: 'Tutor',
  supervisor: 'Supervisor / line manager',
  trainingManager: 'Training Manager',
  trainingTeam: 'Training Team',
  civhr: 'CivHR (read-only)',
  admin: 'Administrator',
};

export function seed(today) {
  const T = (n) => addDays(today, n);
  let seq = 0;
  const id = (p) => `${p}${++seq}`;

  const quals = [
    q('q-fa', 'First Aid at Work', 'Mandatory', 36, 300, 'Renew by attending the refresher before expiry.'),
    q('q-pst', 'Personal Safety Training', 'Mandatory', 12, 0, 'Annual refresher.'),
    q('q-drv-b', 'Basic Police Driver', 'Driving', 60, 400, 'Driving assessment every 5 years.'),
    q('q-drv-r', 'Response Driver', 'Driving', 60, 900, 'Driving assessment every 5 years.'),
    q('q-drv-a', 'Advanced Driver', 'Driving', 60, 1200, 'Driving assessment every 5 years.'),
    q('q-pip1', 'Investigator (PIP Level 1)', 'Investigation', null, 500, 'No expiry.'),
    q('q-pip2', 'Detective Investigator (PIP Level 2)', 'Investigation', null, 1500, 'No expiry; keep up professional development.'),
    q('q-crime', 'Crime Scene Preservation', 'Investigation', null, 200, 'No expiry.'),
    q('q-pos', 'Public Order Level 2', 'Specialist', 12, 1000, 'Annual refresher and fitness test.'),
    q('q-sea', 'Search Officer', 'Specialist', 36, 800, 'Re-accreditation every 3 years.'),
    q('q-marine', 'Marine Unit Boat Handler', 'Specialist', 36, 900, 'Re-accreditation every 3 years.'),
    q('q-tutor', 'Tutor Constable', 'Specialist', 36, 600, 'Re-accreditation every 3 years.'),
    { ...q('q-ar', 'Armed Response (AR)', 'Specialist', 12, 1500, 'Assessed outside this app. Only the certificate and record are kept here (TRN-33).'), isAR: true },
    q('q-sgt-ldr', 'Sergeant Leadership Programme', 'Leadership', null, 0, 'No expiry.'),
    q('q-custody', 'Custody Sergeant', 'Leadership', 36, 1200, 'Re-accreditation every 3 years.'),
    q('q-po-cmd', 'Public Order Commander (Bronze)', 'Leadership', 12, 1400, 'Annual revalidation.'),
  ];

  const frameworks = [
    {
      id: 'constable',
      name: 'Constables',
      ranks: ['PC'],
      levels: [
        { n: 1, name: 'Foundation', annualRate: 1200, rules: [rule('Mandatory safety (both)', ['q-fa', 'q-pst'], 2), rule('Any one core skill', ['q-drv-b', 'q-pip1', 'q-crime'], 1)] },
        { n: 2, name: 'Intermediate', annualRate: 3000, rules: [rule('Response or Advanced driving', ['q-drv-r', 'q-drv-a'], 1), rule('Any two specialist skills', ['q-pos', 'q-sea', 'q-marine', 'q-pip2', 'q-tutor'], 2)] },
        { n: 3, name: 'Advanced', annualRate: 5400, rules: [rule('Detective Investigator', ['q-pip2'], 1), rule('Any three advanced skills', ['q-pos', 'q-sea', 'q-marine', 'q-tutor', 'q-drv-a', 'q-ar'], 3)] },
      ],
    },
    {
      id: 'sergeant',
      name: 'Sergeants',
      ranks: ['Sgt'],
      levels: [
        { n: 1, name: 'Foundation', annualRate: 1800, rules: [rule('Leadership programme', ['q-sgt-ldr'], 1), rule('Mandatory safety (both)', ['q-fa', 'q-pst'], 2)] },
        { n: 2, name: 'Intermediate', annualRate: 3600, rules: [rule('Custody or command (any one)', ['q-custody', 'q-po-cmd'], 1), rule('Investigator', ['q-pip1', 'q-pip2'], 1)] },
        { n: 3, name: 'Advanced', annualRate: 6000, rules: [rule('Custody and command (both)', ['q-custody', 'q-po-cmd'], 2), rule('Any one specialist skill', ['q-tutor', 'q-sea', 'q-marine', 'q-drv-a'], 1)] },
      ],
    },
  ];

  const courses = [
    c('c-fa', 'FA01', 'First Aid at Work', 'Mandatory', 'Lifeline First Aid Ltd', 'External', 'Classroom', 21, ['q-fa'], [], 2400, true),
    c('c-pst', 'PST01', 'Personal Safety Training refresher', 'Mandatory', 'Training Unit', 'Internal', 'Practical', 8, ['q-pst'], [], 0, true),
    c('c-drv-b', 'DRV1', 'Basic Police Driver', 'Driving', 'Driver Training Wing', 'Internal', 'Practical', 37.5, ['q-drv-b'], [], 1800, false),
    c('c-drv-r', 'DRV2', 'Response Driver', 'Driving', 'Driver Training Wing', 'Internal', 'Practical', 75, ['q-drv-r'], ['q-drv-b'], 6000, true),
    c('c-drv-a', 'DRV3', 'Advanced Driver', 'Driving', 'Northgate Driving Academy', 'External', 'Practical', 112.5, ['q-drv-a'], ['q-drv-r'], 9500, true),
    c('c-pip1', 'INV1', "Initial Investigators' Course", 'Investigation', 'Training Unit', 'Internal', 'Blended', 30, ['q-pip1'], [], 600, true),
    c('c-pip2', 'INV2', 'Detective Training Programme', 'Investigation', 'Regional Detective College', 'External', 'Classroom', 140, ['q-pip2'], ['q-pip1'], 7200, true),
    c('c-crime', 'INV0', 'Crime Scene Preservation', 'Investigation', 'Training Unit', 'Internal', 'E-learning', 3, ['q-crime'], [], 0, false),
    c('c-pos', 'PO2', 'Public Order Level 2', 'Specialist', 'Public Order Unit', 'Internal', 'Practical', 16, ['q-pos'], ['q-pst'], 1500, true),
    c('c-sea', 'SRCH', 'Search Officer', 'Specialist', 'Specialist Operations', 'Internal', 'Practical', 37.5, ['q-sea'], [], 2800, true),
    c('c-marine', 'MAR1', 'Boat Handling', 'Specialist', 'Coastal Marine Academy', 'External', 'Practical', 30, ['q-marine'], [], 5200, true),
    c('c-tutor', 'TUT1', 'Tutor Constable Course', 'Specialist', 'Training Unit', 'Internal', 'Classroom', 30, ['q-tutor'], [], 900, true),
    c('c-sgt', 'LDR1', 'Sergeant Leadership Programme', 'Leadership', 'Training Unit', 'Internal', 'Blended', 60, ['q-sgt-ldr'], [], 3000, true),
    c('c-custody', 'CUS1', 'Custody Sergeant', 'Leadership', 'Regional Custody Centre', 'External', 'Classroom', 37.5, ['q-custody'], ['q-sgt-ldr'], 4100, true),
    c('c-pdp', 'PDP1', 'Probationer Initial Training (Academic)', 'Probationer', 'Training Unit', 'Internal', 'Classroom', 560, [], [], 0, true),
  ];

  const M = (n) => addMonths(today, n);
  const officers = [
    o('o1', 'PC', 'Alex Morgan', 'P1043', 'New', '2019-03-04', '2021-03-03', 'o5', 'Response Team A', 0),
    o('o2', 'PC', 'Jamie Clarke', 'P2210', 'New', T(-200), null, 'o5', 'Response Team A', 2),
    o('o3', 'PC', 'Sam Patel', 'P1588', 'New', '2016-09-12', '2018-09-11', 'o5', 'Response Team A', 4),
    o('o4', 'PC', 'Riley Brooks', 'P2211', 'New', T(-200), null, 'o5', 'Response Team A', 6),
    o('o5', 'Sgt', 'Chris Taylor', 'P0874', 'New', '2011-01-10', '2013-01-09', 'o6', 'Response Team A', 8),
    o('o6', 'Insp', 'Robin Hughes', 'P0412', 'New', '2004-05-17', '2006-05-16', null, 'Training & Development', 0, 'days'),
    o('o7', 'Staff', 'Taylor Evans', 'S0331', 'New', '2018-02-01', '2018-07-31', 'o6', 'Training & Development', 0, 'days', true),
    o('o8', 'Staff', 'Morgan Lee', 'S0102', 'New', '2015-06-01', '2015-11-30', null, 'CivHR', 0, 'days', true),
    o('o9', 'Staff', 'Pat Quinn', 'S0450', 'New', '2020-10-05', '2021-04-04', null, 'Digital Services', 0, 'days', true),
    o('o10', 'PC', 'Dana Whitfield', 'P0699', 'Old', '2008-04-07', '2010-04-06', 'o5', 'Response Team A', 1),
    o('o11', 'PC', 'Casey Moore', 'P1302', 'New', '2014-11-03', '2016-11-02', 'o5', 'Response Team A', 3),
    o('o12', 'PC', 'Jordan Ellis', 'P1720', 'New', '2017-07-17', '2019-07-16', 'o5', 'Response Team A', 5),
    o('o13', 'PC', 'Avery Shaw', 'P2015', 'New', addDays(M(-24), -40), addDays(today, -40), 'o15', 'Response Team B', 7),
    o('o14', 'PC', 'Quinn Harper', 'P2212', 'New', T(-200), null, 'o5', 'Response Team A', 9),
    o('o15', 'Sgt', 'Morgan Reid', 'P0951', 'New', '2010-02-15', '2012-02-14', 'o6', 'Response Team B', 2),
    o('o16', 'PC', 'Kai Bennett', 'P1890', 'New', '2018-01-08', '2020-01-07', 'o15', 'Response Team B', 4),
    o('o17', 'PC', 'Rowan Fox', 'P1955', 'New', '2018-06-04', '2020-06-03', 'o15', 'Response Team B', 6),
    o('o18', 'PC', 'Ellis Grant', 'P2105', 'New', T(-760), null, 'o15', 'Response Team B', 8),
    // Police staff on probation (no PDP: a manager confirms when probation is complete)
    o('o19', 'Staff', 'Jesse Nolan', 'S0512', 'New', addDays(M(-6), 10), null, 'o7', 'Training & Development', 0, 'days', true),
  ];
  // Police staff pay bands (PLACEHOLDER bands, see defaults.js)
  Object.entries({ o7: 'Band D', o8: 'Band E', o9: 'Band C', o19: 'Band B' }).forEach(([id, band]) => (officers.find((x) => x.id === id).band = band));

  // Acting up into a higher rank or band: current, open-ended (flagged for review) and past
  const actings = [
    { id: 'ac1', officerId: 'o1', grade: 'Sgt', from: T(-45), to: T(75), reason: 'Covering a Sergeant vacancy on Response Team A.', approvedBy: 'o6', recordedOn: T(-50), endedEarly: null },
    { id: 'ac2', officerId: 'o5', grade: 'Insp', from: T(-430), to: null, reason: 'Covering the Response Inspector post until it is filled.', approvedBy: 'o6', recordedOn: T(-432), endedEarly: null },
    { id: 'ac3', officerId: 'o7', grade: 'Band E', from: T(-20), to: T(160), reason: 'Training Coordinator post while the post holder is seconded.', approvedBy: 'o6', recordedOn: T(-25), endedEarly: null },
    { id: 'ac4', officerId: 'o16', grade: 'Sgt', from: T(-300), to: T(-210), reason: 'Summer leave cover, Response Team B.', approvedBy: 'o6', recordedOn: T(-305), endedEarly: null },
  ];
  officers.find((x) => x.id === 'o11').notes = 'Long-term sickness absence (sample).';

  const personas = [
    { id: 'p-officer', role: 'officer', officerId: 'o1' },
    { id: 'p-prob', role: 'probationer', officerId: 'o2' },
    { id: 'p-tutor', role: 'tutor', officerId: 'o3' },
    { id: 'p-sup', role: 'supervisor', officerId: 'o5' },
    { id: 'p-tm', role: 'trainingManager', officerId: 'o6' },
    { id: 'p-tt', role: 'trainingTeam', officerId: 'o7' },
    { id: 'p-civhr', role: 'civhr', officerId: 'o8' },
    { id: 'p-admin', role: 'admin', officerId: 'o9' },
  ];

  // ---- Qualification awards
  const awards = [];
  const qById = new Map(quals.map((x) => [x.id, x]));
  const aw = (officerId, qualId, awardDate, extra = {}) => {
    const qual = qById.get(qualId);
    const a = {
      id: id('aw'),
      officerId,
      qualId,
      awardDate,
      expiryDate: qual.validityMonths ? addDays(addMonths(awardDate, qual.validityMonths), -1) : null,
      source: { type: 'course' },
      approval: 'approved',
      approvedBy: 'o6',
      approvedAt: awardDate,
      events: [],
      certificate: { name: `${qual.name.replace(/[^\w]+/g, '-')}-${officerId}.pdf`, status: 'verified', by: 'o7', at: awardDate },
      ...extra,
    };
    awards.push(a);
    // Renewal history back to when the officer first held it, so there are no false gaps (TRN-84)
    if (qual.validityMonths && !extra.approval && !extra.noBackfill) {
      const off = officers.find((x) => x.id === officerId);
      const first = off.probationCompleted || off.startDate;
      for (let d = addMonths(awardDate, -qual.validityMonths); addMonths(d, qual.validityMonths) > first; d = addMonths(d, -qual.validityMonths)) {
        awards.push({ ...a, id: id('aw'), awardDate: d, expiryDate: addDays(addMonths(d, qual.validityMonths), -1), approvedAt: d, events: [], certificate: { ...a.certificate, at: d } });
      }
    }
    return a;
  };
  // PC Alex Morgan: level 2, first aid expiring soon
  aw('o1', 'q-fa', addDays(M(-36), 40));
  aw('o1', 'q-pst', M(-4));
  aw('o1', 'q-drv-b', M(-18));
  aw('o1', 'q-drv-r', M(-30));
  aw('o1', 'q-pip1', '2021-11-22');
  aw('o1', 'q-pos', M(-7));
  aw('o1', 'q-sea', M(-20));
  // PC Sam Patel (tutor)
  aw('o3', 'q-fa', M(-11));
  aw('o3', 'q-pst', M(-2));
  aw('o3', 'q-drv-b', M(-25));
  aw('o3', 'q-drv-r', M(-40));
  aw('o3', 'q-tutor', M(-18));
  aw('o3', 'q-sea', addDays(T(-118), 2));
  aw('o3', 'q-pip1', '2018-03-12');
  // Sgt Chris Taylor
  aw('o5', 'q-sgt-ldr', '2017-05-08');
  aw('o5', 'q-fa', M(-14));
  aw('o5', 'q-pst', M(-6));
  aw('o5', 'q-pip1', '2014-02-10');
  // Dana Whitfield: Old TACOS, plenty of skills but not eligible
  for (const qq of ['q-fa', 'q-pst', 'q-drv-b', 'q-drv-r', 'q-pip1', 'q-pip2', 'q-pos', 'q-sea']) aw('o10', qq, qq === 'q-pst' || qq === 'q-pos' ? M(-3) : M(-12));
  // Casey Moore: level 2, long-term sick
  for (const qq of ['q-fa', 'q-pst', 'q-drv-b', 'q-drv-r', 'q-pos', 'q-marine']) aw('o11', qq, qq === 'q-pst' || qq === 'q-pos' ? M(-5) : M(-10));
  // Jordan Ellis: level 2, public order lapsed 20 days ago
  for (const qq of ['q-fa', 'q-pst', 'q-drv-b', 'q-drv-r', 'q-sea']) aw('o12', qq, qq === 'q-pst' ? M(-3) : M(-16));
  aw('o12', 'q-pos', addDays(M(-12), -20));
  // Avery Shaw: just finished probation
  aw('o13', 'q-fa', M(-20));
  aw('o13', 'q-pst', M(-5));
  aw('o13', 'q-crime', M(-22));
  // Sgt Morgan Reid
  for (const qq of ['q-fa', 'q-pst', 'q-custody', 'q-pip1', 'q-po-cmd']) aw('o15', qq, qq === 'q-pst' || qq === 'q-po-cmd' ? M(-4) : M(-15));
  aw('o15', 'q-sgt-ldr', '2012-09-10');
  // Kai Bennett: eligible for level 2, not yet approved
  for (const qq of ['q-fa', 'q-pst', 'q-drv-b']) aw('o16', qq, qq === 'q-pst' ? M(-3) : M(-24));
  aw('o16', 'q-drv-r', T(-50));
  aw('o16', 'q-sea', T(-115));
  aw('o16', 'q-pos', M(-5));
  // Rowan Fox: response driver awaiting approval, certificate to verify
  for (const qq of ['q-fa', 'q-pst', 'q-drv-b', 'q-pip1']) aw('o17', qq, qq === 'q-pst' ? M(-2) : M(-26));
  aw('o17', 'q-drv-r', T(-50), { approval: 'pending', approvedBy: null, approvedAt: null, certificate: { name: 'Response-Driver-certificate-RFox.pdf', status: 'pending' } });
  // Manual award awaiting approval (TRN-85)
  aw('o17', 'q-marine', T(-12), { source: { type: 'manual', evidence: 'Coxswain qualification held from previous service; certificate supplied.' }, approval: 'pending', approvedBy: null, approvedAt: null, certificate: { name: 'Coxswain-certificate-previous-force.pdf', status: 'pending' } });
  // Withdrawn qualification history example (TRN-84)
  const wd = aw('o16', 'q-marine', M(-30), { noBackfill: true });
  wd.events.push({ type: 'withdrawn', date: M(-8), by: 'o6', note: 'Withdrawn after failed re-assessment (sample).' });
  // Armed response, recorded only (TRN-33)
  aw('o15', 'q-ar', M(-6), { source: { type: 'external', evidence: 'AR assessment run by the firearms unit outside this app.' } });

  // ---- Skills level decisions (history, TRN-89)
  const decisions = [];
  const dec = (officerId, frameworkId, fromLevel, toLevel, effectiveDate, reason = 'Requirements met') =>
    decisions.push({ id: id('ld'), seq: seq, officerId, frameworkId, fromLevel, toLevel, effectiveDate, approvedBy: 'o6', reason });
  dec('o1', 'constable', 0, 1, '2021-12-01');
  dec('o1', 'constable', 1, 2, monthStart(M(-7)));
  dec('o3', 'constable', 0, 1, '2019-05-01');
  dec('o3', 'constable', 1, 2, monthStart(M(-18)));
  dec('o5', 'sergeant', 0, 1, '2018-01-01');
  dec('o10', 'constable', 0, 2, '2023-01-01');
  dec('o11', 'constable', 0, 1, '2020-01-01');
  dec('o11', 'constable', 1, 2, monthStart(M(-5)));
  dec('o12', 'constable', 0, 1, '2020-02-01');
  dec('o12', 'constable', 1, 2, monthStart(M(-12)));
  dec('o13', 'constable', 0, 1, addDays(today, -40));
  dec('o15', 'sergeant', 0, 1, '2013-06-01');
  dec('o15', 'sergeant', 1, 2, monthStart(M(-4)));
  dec('o16', 'constable', 0, 1, '2021-03-01');
  dec('o17', 'constable', 0, 1, '2021-06-01');

  // ---- Sessions and enrolments
  const sessions = [];
  const enrolments = [];
  const sess = (courseId, start, days, extra = {}) => {
    const course = courses.find((x) => x.id === courseId);
    const s = {
      id: `s${sessions.length + 1}`,
      courseId,
      label: `${course.code}-${start.slice(2, 4)}${start.slice(5, 7)}`,
      start,
      end: addDays(start, days - 1),
      location: course.delivery === 'External' ? `${course.provider} premises` : 'Training Centre, Room 2',
      instructor: course.delivery === 'External' ? course.provider : 'Training Unit instructor',
      capacity: 12,
      status: start < today ? 'completed' : 'scheduled',
      estimatedCost: course.defaultCost,
      committedCost: course.defaultCost,
      actualCost: start < today ? course.defaultCost : null,
      history: [{ date: addDays(start, -40), by: 'o6', text: 'Session created' }],
      ...extra,
    };
    sessions.push(s);
    return s;
  };
  const enrol = (s, officerId, status, extra = {}) => {
    const e = { id: id('en'), sessionId: s.id, officerId, status, hours: status === 'completed' || status === 'attended' ? courses.find((x) => x.id === s.courseId).hours : 0, history: [{ date: addDays(s.start, -30), by: 'o7', text: 'Booked' }], ...extra };
    enrolments.push(e);
    return e;
  };
  const s1 = sess('c-fa', T(14), 3);
  enrol(s1, 'o1', 'booked');
  enrol(s1, 'o12', 'booked');
  const s2 = sess('c-pos', T(30), 2, { capacity: 20 });
  enrol(s2, 'o12', 'booked');
  const s3 = sess('c-drv-r', T(-60), 10, { capacity: 4, actualCost: 6300 });
  enrol(s3, 'o16', 'completed');
  enrol(s3, 'o17', 'completed');
  enrol(s3, 'o12', 'did-not-attend');
  const s4 = sess('c-sea', T(-120), 5, { capacity: 8 });
  enrol(s4, 'o16', 'completed');
  enrol(s4, 'o3', 'completed');
  sess('c-pst', T(7), 1, { capacity: 16 });
  const s6 = sess('c-tutor', T(45), 5);
  enrol(s6, 'o1', 'booked');
  sess('c-sgt', T(60), 5, { capacity: 10 });
  const s8 = sess('c-marine', T(21), 4, { capacity: 6 });
  s8.history.push({ date: T(-10), by: 'o6', text: `Rescheduled from ${T(-5)} – ${T(-2)}: provider's boat unavailable` });
  enrol(s8, 'o1', 'cancelled', { history: [{ date: T(-40), by: 'o7', text: 'Booked' }, { date: T(-9), by: 'o7', text: 'Cancelled: clashes with annual leave after the reschedule' }] });
  const s9 = sess('c-fa', addDays(M(-11), 0), 3, { actualCost: 2250 });
  for (const oid of ['o3', 'o5', 'o16']) enrol(s9, oid, 'completed');
  enrol(s9, 'o11', 'failed');
  const s10 = sess('c-pdp', T(-200), 112, { capacity: 12, estimatedCost: 0, committedCost: 0, actualCost: 0 });
  for (const oid of ['o2', 'o4', 'o14']) enrol(s10, oid, 'completed');
  const s11 = sess('c-custody', T(-90), 5, { capacity: 6, actualCost: 4380 });
  enrol(s11, 'o15', 'completed');
  sess('c-drv-a', T(75), 15, { capacity: 3, estimatedCost: 9500, committedCost: 9500 });

  // ---- Duties: rota + recorded entries (as Duty Planning would hold them)
  const duties = [];
  for (let i = -45; i <= 10; i++) duties.push({ officerId: 'o11', date: T(i), code: 'SICK', source: 'recorded' });
  for (let i = -38; i <= -36; i++) duties.push({ officerId: 'o1', date: T(i), code: 'SICK', source: 'recorded' });
  for (let i = 15; i <= 18; i++) duties.push({ officerId: 'o1', date: T(i), code: 'AL', source: 'recorded' });
  for (const e of enrolments.filter((x) => x.status === 'booked')) {
    const s = sessions.find((x) => x.id === e.sessionId);
    for (const d of trainingDuties(s, e.officerId, e.id)) {
      const i = duties.findIndex((x) => x.officerId === d.officerId && x.date === d.date);
      if (i < 0) duties.push(d);
    }
  }

  // ---- Evaluations
  const evalQuestions = [
    'The course met its stated objectives.',
    'The content was relevant to my role.',
    'The instructor was knowledgeable and well prepared.',
    'The venue and materials supported my learning.',
    'I feel able to apply what I learned at work.',
  ];
  const evaluations = [
    { id: id('ev'), sessionId: s9.id, courseId: 'c-fa', officerId: null, date: addDays(s9.end, 1), answers: [0, 0, 1, 1, 0], comment: 'Very practical.', negative: false },
    { id: id('ev'), sessionId: s9.id, courseId: 'c-fa', officerId: null, date: addDays(s9.end, 2), answers: [1, 1, 1, 3, 1], comment: 'Room too small for the practical scenarios.', negative: true, flagReviewed: false },
    { id: id('ev'), sessionId: s9.id, courseId: 'c-fa', officerId: null, date: addDays(s9.end, 2), answers: [1, 0, 0, 2, 1], comment: '', negative: false },
    { id: id('ev'), sessionId: s3.id, courseId: 'c-drv-r', officerId: null, date: addDays(s3.end, 1), answers: [0, 0, 0, 1, 0], comment: 'Excellent instructors.', negative: false },
    { id: id('ev'), sessionId: s4.id, courseId: 'c-sea', officerId: null, date: addDays(s4.end, 1), answers: [1, 1, 2, 4, 1], comment: 'Equipment was out of date.', negative: true, flagReviewed: true },
  ];

  // ---- PDP configuration
  const stages = [
    { id: 'st-acad', seq: 1, name: 'Academic', durationWeeks: 16, requirements: 'Classroom law and procedure; academic examinations passed.' },
    { id: 'st-acc', seq: 2, name: 'Accompanied patrol', durationWeeks: 20, requirements: 'Tutored patrol; accompanied tasks signed off as competent.' },
    { id: 'st-ind', seq: 3, name: 'Independent patrol', durationWeeks: 68, requirements: 'Independent patrol; independent tasks signed off; final review and board.' },
  ];
  const tasks = [
    t('AP-01', 'Conduct a stop and search', 'st-acc'),
    t('AP-02', 'Deal with a road traffic collision', 'st-acc'),
    t('AP-03', 'Make an arrest and present to custody', 'st-acc', 3),
    t('AP-04', 'Take a witness statement', 'st-acc'),
    t('AP-05', 'Respond to a domestic abuse incident', 'st-acc', 3),
    t('AP-06', 'Protect a crime scene', 'st-acc'),
    t('IP-01', 'Lead an arrest and interview', 'st-ind', 3),
    t('IP-02', 'Prepare a prosecution case file', 'st-ind', 3),
    t('IP-03', 'Manage a missing person enquiry', 'st-ind'),
    t('IP-04', 'Give evidence in court', 'st-ind', 1),
    t('IP-05', 'Deal with a public order incident', 'st-ind'),
  ];
  const competencies = [
    { id: 'cp1', name: 'Communication' },
    { id: 'cp2', name: 'Decision making' },
    { id: 'cp3', name: 'Integrity and professionalism' },
    { id: 'cp4', name: 'Working with others' },
    { id: 'cp5', name: 'Serving the public' },
    { id: 'cp6', name: 'Problem solving' },
  ];

  const intakes = [
    { id: 'in1', ref: `INT-${T(-200).slice(0, 4)}-01`, startDate: T(-200), endDate: addDays(addMonths(T(-200), 24), -1), status: 'Active' },
    { id: 'in0', ref: `INT-${T(-760).slice(0, 4)}-02`, startDate: T(-760), endDate: addDays(addMonths(T(-760), 24), -1), status: 'Active', legacyId: 'PRS-INT-0087' },
  ];

  const probationers = [];
  const prob = (officerId, intakeId, startDate, stageHistory, assignments, extra = {}) =>
    probationers.push({ officerId, intakeId, startDate, stageHistory, assignments, extensions: [], outcome: null, ...extra });
  const S = (d) => addDays(T(-200), d);
  prob('o2', 'in1', T(-200), [
    { stageId: 'st-acad', start: S(0), end: S(111), outcome: 'Progressed', approvedBy: 'o6' },
    { stageId: 'st-acc', start: S(112), end: null },
  ], [
    { role: 'supervisor', officerId: 'o5', from: S(0), to: null },
    { role: 'tutor', officerId: 'o1', from: S(112), to: S(140), reason: 'Interim tutor' },
    { role: 'tutor', officerId: 'o3', from: S(141), to: null, reason: 'Permanent tutor assigned' },
  ]);
  prob('o4', 'in1', T(-200), [{ stageId: 'st-acad', start: S(0), end: null }], [
    { role: 'supervisor', officerId: 'o5', from: S(0), to: null },
    { role: 'tutor', officerId: 'o3', from: S(0), to: null },
  ]);
  prob('o14', 'in1', T(-200), [
    { stageId: 'st-acad', start: S(0), end: S(111), outcome: 'Progressed', approvedBy: 'o6' },
    { stageId: 'st-acc', start: S(112), end: null },
  ], [
    { role: 'supervisor', officerId: 'o5', from: S(0), to: null },
    { role: 'tutor', officerId: 'o3', from: S(112), to: null },
  ]);
  const G = (d) => addDays(T(-760), d);
  prob('o18', 'in0', T(-760), [
    { stageId: 'st-acad', start: G(0), end: G(111), outcome: 'Progressed', approvedBy: 'o6', legacyId: 'PRS-STG-2231' },
    { stageId: 'st-acc', start: G(112), end: G(251), outcome: 'Progressed', approvedBy: 'o6', legacyId: 'PRS-STG-2232' },
    { stageId: 'st-ind', start: G(252), end: null },
  ], [
    { role: 'supervisor', officerId: 'o15', from: G(0), to: null },
    { role: 'tutor', officerId: 'o3', from: G(112), to: G(251) },
  ], { legacyId: 'PRS-PRB-0412' });
  probationers.find((p) => p.officerId === 'o18').extensions.push({ id: id('x'), months: 6, reason: 'Board decision: additional development needed on case file quality.', requestedBy: 'o15', approvedBy: 'o6', date: T(-140), status: 'approved', newEnd: null });

  // ---- Evidence
  const evidence = [];
  const ev = (officerId, taskId, status, daysAgo, text, extra = {}) => {
    const e = {
      id: id('evd'),
      officerId,
      taskId,
      status,
      versions: [{ v: 1, submittedAt: T(-daysAgo), activityDate: T(-daysAgo - 1), description: text, reflection: 'What went well, and what I would do differently next time (sample reflection).', competencies: ['cp1', 'cp2'], attachments: [] }],
      decisions: status === 'submitted' ? [] : [{ v: 1, decision: status === 'accepted' ? 'accept' : status === 'returned' ? 'return' : 'reject', by: 'o3', date: T(-daysAgo + 2), comment: status === 'accepted' ? 'Good account, clear grounds.' : 'Please add the grounds for the search and what you recorded.' }],
      ...extra,
    };
    evidence.push(e);
    return e;
  };
  ev('o2', 'AP-01', 'accepted', 70, 'Stop and search of a male seen leaving a vehicle with tools, at night, on Harbour Road.');
  ev('o2', 'AP-01', 'accepted', 52, 'Search of a person suspected of carrying a bladed article outside a nightclub.');
  ev('o2', 'AP-02', 'accepted', 45, 'Minor two-vehicle collision; exchanged details, recorded scene, advised on reporting.');
  ev('o2', 'AP-02', 'submitted', 6, 'Single vehicle collision with injury; first aid, scene management and handover to ambulance.');
  const r1 = ev('o2', 'AP-03', 'submitted', 20, 'Arrest for shoplifting, cautioned and transported to custody.');
  r1.decisions.push({ v: 1, decision: 'return', by: 'o3', date: T(-18), comment: 'Add the necessity criteria you used for the arrest.' });
  r1.versions.push({ v: 2, submittedAt: T(-4), activityDate: T(-21), description: 'Arrest for shoplifting. Necessity: to prevent loss of evidence and to allow prompt investigation. Cautioned and transported to custody.', reflection: 'I now state necessity at the time of arrest.', competencies: ['cp2', 'cp3'], attachments: [{ name: 'pocket-notebook-entry.jpg', size: 184213 }] });
  const r2 = ev('o2', 'AP-04', 'returned', 8, 'Statement from a witness to a burglary, written in their words and read back.');
  r2.decisions[0].comment = 'Good start. Add how you checked the witness could see clearly, and the time the statement was taken.';
  ev('o2', 'AP-06', 'submitted', 2, 'Cordoned and logged a scene after a commercial burglary until CSI arrived.');
  ev('o14', 'AP-01', 'accepted', 60, 'Search of a vehicle following intelligence report.');
  ev('o14', 'AP-02', 'returned', 15, 'Damage-only collision on the coast road.');
  for (const [k, tId] of [['1', 'AP-01'], ['2', 'AP-02'], ['3', 'AP-03'], ['4', 'AP-04'], ['5', 'AP-05'], ['6', 'AP-06']]) {
    ev('o18', tId, 'accepted', 400 + Number(k) * 5, `Migrated evidence record ${k} (accompanied patrol).`, { legacyId: `PRS-EVD-90${k}1` });
  }
  ev('o18', 'IP-01', 'accepted', 120, 'Led arrest and interview for an assault.');
  ev('o18', 'IP-02', 'accepted', 90, 'Prosecution file for criminal damage.');

  const signoffs = [];
  signoffs.push({ id: id('so'), officerId: 'o2', taskId: 'AP-01', outcome: 'competent', by: 'o3', date: T(-50) });
  signoffs.push({ id: id('so'), officerId: 'o14', taskId: 'AP-01', outcome: 'competent', by: 'o3', date: T(-55) });
  for (const tId of ['AP-01', 'AP-02', 'AP-03', 'AP-04', 'AP-05', 'AP-06']) signoffs.push({ id: id('so'), officerId: 'o18', taskId: tId, outcome: 'competent', by: 'o3', date: G(240), legacyId: `PRS-SGN-${tId}` });

  // ---- Reviews
  const reviews = [];
  for (const p of probationers) {
    const sched = reviewSchedule(p.startDate, addDays(addMonths(p.startDate, 24), -1), DEFAULT_SETTINGS.pdp.reviewIntervalWeeks);
    for (const r of sched) {
      const past = r.dueDate < T(-40);
      reviews.push({ id: id('rv'), officerId: p.officerId, period: r.period, dueDate: r.dueDate, status: past ? 'complete' : 'due', self: past ? 'Progressing well against the programme (sample).' : '', assessorComment: past ? 'Agreed; continue to build confidence (sample).' : '', teamComment: past ? 'Reviewed by the Training Team.' : '', history: past ? [{ date: r.dueDate, by: 'o7', text: 'Completed' }] : [] });
    }
  }
  const pend = reviews.filter((r) => r.officerId === 'o2' && r.status === 'due' && r.dueDate <= T(0))[0];
  if (pend) Object.assign(pend, { status: 'self', self: 'I have grown in confidence with arrests; I need more experience of domestic incidents.', history: [{ date: T(-3), by: 'o2', text: 'Self-assessment submitted' }] });

  const actionPlans = [
    { id: id('ap'), officerId: 'o4', need: 'Legal knowledge for Law & Procedure 2 re-sit', createdBy: 'o7', createdAt: T(-40), status: 'open', actions: [
      { id: id('ac'), text: 'Weekly revision session with tutor', owner: 'o3', deadline: T(10), status: 'in-progress', updates: [{ date: T(-20), by: 'o3', text: 'Three sessions held.' }] },
      { id: id('ac'), text: 'Complete the practice paper', owner: 'o4', deadline: T(-5), status: 'open', updates: [] },
    ] },
    { id: id('ap'), officerId: 'o18', need: 'Case file quality', createdBy: 'o15', createdAt: T(-150), status: 'open', actions: [
      { id: id('ac'), text: 'Shadow the case file unit for 2 days', owner: 'o18', deadline: T(-100), status: 'done', updates: [{ date: T(-105), by: 'o18', text: 'Completed.' }] },
      { id: id('ac'), text: 'Submit two case files for supervisor quality check', owner: 'o18', deadline: T(20), status: 'in-progress', updates: [] },
    ] },
  ];

  const boards = [
    { id: id('bd'), officerId: 'o18', reason: 'Not meeting the required standard for case file preparation at the end of the planned probation.', evidence: 'Supervisor reports; two returned case files.', referralDate: T(-160), referredBy: 'o15', decision: 'Extension', justification: 'Good progress in all other areas; 6-month extension with an action plan.', decidedBy: 'o6', decisionDate: T(-140), status: 'decided' },
  ];

  // ---- Exams
  const exams = [
    { id: 'ex1', name: 'Law & Procedure 1', intakeId: 'in1', stageId: 'st-acad', officerIds: [], date: S(30), grading: 'percentage', passMark: 60, maxScore: 100, contributes: true },
    { id: 'ex2', name: 'Law & Procedure 2', intakeId: 'in1', stageId: 'st-acad', officerIds: [], date: S(70), grading: 'percentage', passMark: 60, maxScore: 100, contributes: true },
    { id: 'ex3', name: 'Officer Safety practical', intakeId: 'in1', stageId: 'st-acad', officerIds: [], date: S(90), grading: 'competency', passMark: null, maxScore: null, contributes: false },
    { id: 'ex4', name: 'Legislation module 3', intakeId: 'in1', stageId: 'st-acad', officerIds: [], date: S(100), grading: 'numeric', passMark: 30, maxScore: 50, contributes: true },
    { id: 'ex5', name: 'Law & Procedure 2 (re-sit)', intakeId: null, stageId: 'st-acad', officerIds: ['o4'], date: T(12), grading: 'percentage', passMark: 60, maxScore: 100, contributes: false, resitOf: 'ex2' },
  ];
  const results = [];
  const res = (examId, officerId, attempt, score, percent, outcome, date) => results.push({ id: id('r'), examId, officerId, attempt, score, percent, outcome, date, by: 'o7' });
  res('ex1', 'o2', 1, 72, 72, 'pass', S(30));
  res('ex2', 'o2', 1, 68, 68, 'pass', S(70));
  res('ex3', 'o2', 1, 'Competent', null, 'pass', S(90));
  res('ex4', 'o2', 1, 41, 82, 'pass', S(100));
  res('ex1', 'o14', 1, 65, 65, 'pass', S(30));
  res('ex2', 'o14', 1, 58, 58, 'fail', S(70));
  res('ex2', 'o14', 2, 64, 64, 'pass', S(84));
  res('ex3', 'o14', 1, 'Competent', null, 'pass', S(90));
  res('ex4', 'o14', 1, 35, 70, 'pass', S(100));
  res('ex1', 'o4', 1, 61, 61, 'pass', S(30));
  res('ex2', 'o4', 1, 55, 55, 'fail', S(70));
  res('ex2', 'o4', 2, 52, 52, 'fail', S(98));
  res('ex3', 'o4', 1, 'Competent', null, 'pass', S(90));
  res('ex4', 'o4', 1, 33, 66, 'pass', S(100));

  const fy = (d) => {
    const [y, m] = d.split('-').map(Number);
    return `${m >= 4 ? y : y - 1}-04-01`;
  };
  const budgets = [
    { fy: fy(today), allocation: 120000 },
    { fy: addMonths(fy(today), -12), allocation: 110000 },
  ];

  const retention = [
    { id: 'rt1', category: 'Training and course records', years: 6, from: 'leaving date' },
    { id: 'rt2', category: 'PDP evidence and assessments', years: 6, from: 'end of probation' },
    { id: 'rt3', category: 'Certificates', years: 6, from: 'expiry of the qualification' },
    { id: 'rt4', category: 'Probation board records', years: 10, from: 'decision date' },
    { id: 'rt5', category: 'Course evaluations', years: 3, from: 'submission date' },
    { id: 'rt6', category: 'Audit log', years: 7, from: 'entry date' },
  ];

  const audit = [
    { id: id('au'), at: `${T(-3)}T09:12:00`, by: 'o2', action: 'Evidence resubmitted', detail: 'AP-03 version 2' },
    { id: id('au'), at: `${T(-9)}T14:30:00`, by: 'o7', action: 'Booking cancelled', detail: 'Alex Morgan, Boat Handling' },
    { id: id('au'), at: `${T(-10)}T10:01:00`, by: 'o6', action: 'Session rescheduled', detail: s8.label },
    { id: id('au'), at: `${T(-40)}T11:45:00`, by: 'o6', action: 'Skills level approved', detail: 'Avery Shaw: Level 1' },
    { id: id('au'), at: `${T(-40)}T11:40:00`, by: 'o6', action: 'Probation completed', detail: 'Avery Shaw: successful' },
  ];

  return {
    version: 1,
    settings: structuredClone(DEFAULT_SETTINGS),
    confirmed: {},
    personas,
    currentPersona: 'p-tm',
    officers,
    quals,
    frameworks,
    courses,
    sessions,
    enrolments,
    awards,
    decisions,
    restorations: [],
    actings,
    duties,
    rota: { pattern: ['E', 'E', 'L', 'L', 'N', 'N', 'RD', 'RD', 'RD', 'RD'], anchor: '2026-01-05' },
    evalQuestions,
    evaluations,
    stages,
    tasks,
    competencies,
    intakes,
    probationers,
    evidence,
    signoffs,
    reviews,
    actionPlans,
    boards,
    exams,
    results,
    budgets,
    retention,
    notifications: [],
    audit,
    seq,
  };

  function q(id, name, category, validityMonths, annualValue, renewal) {
    return { id, name, category, validityMonths, annualValue, renewal };
  }
  function rule(label, qualIds, min) {
    return { id: `r-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`, label, qualIds, min };
  }
  function c(id, code, name, category, provider, delivery, method, hours, grants, prerequisites, defaultCost, requiresEvaluation) {
    return { id, code, name, category, provider, delivery, method, hours, grants, prerequisites, defaultCost, requiresEvaluation, active: true };
  }
  function o(id, rank, name, staffNo, tacos, startDate, probationCompleted, lineManagerId, team, rotaOffset, rota = 'shift', civilian = false) {
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.org`;
    return { id, rank, name, staffNo, tacos, startDate, probationCompleted, lineManagerId, team, rotaOffset, rota, civilian, email, status: 'Active' };
  }
  function t(ref, title, stageId, minEvidence = null) {
    return { id: ref, ref, title, stageId, minEvidence, active: true };
  }
}
