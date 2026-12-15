// Click handlers shared by several screens. Buttons carry data-act="..." and data-* details.
import { state, today, officerName, persona } from '../store.js';
import { html, dialog, toast, options, field, raw, confirmDialog, fmtDate } from '../util.js';
import * as A from '../actions.js';
import { qual, course, session, skillsOf } from '../model.js';
import { SCALE } from '../engine/budget.js';
import { effectiveDate } from '../engine/allowance.js';
import { monthStart, nextMonthStart } from '../engine/dates.js';

const handlers = {
  'approve-level'(b) {
    const oid = b.dataset.officer;
    const lvl = Number(b.dataset.level);
    const sk = skillsOf(oid);
    const eff = effectiveDate(today(), state.settings.allowance.proRata);
    dialog({
      title: `Approve Level ${lvl} for ${officerName(oid)}`,
      body: html`<p>The officer meets every requirement for Level ${lvl} of the ${sk.framework.name} framework.</p>
        ${field('Effective date', html`<input type="date" name="date" value="${today()}" required>`, raw(`The allowance follows the pro-rata rule, so a level effective today is paid from <strong>${fmtDate(eff)}</strong>.`))}
        ${field('Note', html`<input name="reason" value="Requirements met">`)}`,
      submit: 'Approve',
      onSubmit: (d) => {
        A.approveLevel(oid, lvl, d.date, d.reason);
        toast(`Level ${lvl} approved`);
      },
    });
  },
  restore(b) {
    const oid = b.dataset.officer;
    dialog({
      title: `Restore allowance for ${officerName(oid)}`,
      body: html`<p>The allowance restarts from today if the officer is eligible.</p>${field('Reason', html`<input name="note" required value="Eligibility confirmed by Training Manager">`)}`,
      submit: 'Restore',
      onSubmit: (d) => {
        A.restoreAllowance(oid, d.note);
        toast('Allowance restored');
      },
    });
  },
  'upload-cert'(b) {
    const a = state.awards.find((x) => x.id === b.dataset.award);
    dialog({
      title: `Upload certificate: ${qual(a.qualId).name}`,
      body: html`${field('Certificate file (PDF or image)', html`<input type="file" name="file" accept=".pdf,image/*" required>`, 'In the demo, only the file name and size are kept. In production the file goes to the document store (e.g. SharePoint or Azure storage) under the retention rules.')}`,
      submit: 'Upload',
      onSubmit: (d) => {
        const f = d.file?.[0];
        if (!f) return 'Choose a file';
        A.uploadCertificate(a.id, { name: f.name, size: f.size });
        toast('Certificate uploaded for verification');
      },
    });
  },
  'verify-cert'(b) {
    const a = state.awards.find((x) => x.id === b.dataset.award);
    dialog({
      title: `Verify certificate: ${qual(a.qualId).name}`,
      body: html`<p><strong>${officerName(a.officerId)}</strong> · ${a.certificate?.name || 'no file'}</p>
        <label class="check"><input type="radio" name="ok" value="yes" checked> Verified: genuine and matches the record</label>
        <label class="check"><input type="radio" name="ok" value="no"> Reject</label>
        ${field('Note (sent to the officer if rejected)', html`<input name="note">`)}`,
      submit: 'Save',
      onSubmit: (d) => {
        A.verifyCertificate(a.id, d.ok === 'yes', d.note);
        toast(d.ok === 'yes' ? 'Certificate verified' : 'Certificate rejected');
      },
    });
  },
  'decide-award'(b) {
    const a = state.awards.find((x) => x.id === b.dataset.award);
    const q = qual(a.qualId);
    const certOk = a.certificate?.status === 'verified';
    dialog({
      title: `Approve ${q.name}?`,
      body: html`<p><strong>${officerName(a.officerId)}</strong> · awarded ${fmtDate(a.awardDate)}${a.expiryDate ? `, valid until ${fmtDate(a.expiryDate)}` : ''}</p>
        <p>${a.source?.type === 'course' ? `From completing ${course(session(a.source.sessionId)?.courseId)?.name || 'a course'}.` : `Recorded without a course: ${a.source?.evidence || ''}`}</p>
        ${certOk ? '' : html`<div class="alert alert-warn"><div>The certificate has not been verified yet.</div></div>`}
        ${q.isAR ? html`<div class="alert alert-info"><div>Armed Response is assessed outside this app (TRN-33). Approving records the result only.</div></div>` : ''}
        <label class="check"><input type="radio" name="ok" value="yes" checked> Approve</label>
        <label class="check"><input type="radio" name="ok" value="no"> Reject</label>
        ${field('Note', html`<input name="note">`)}`,
      submit: 'Save decision',
      onSubmit: (d) => {
        A.decideAward(a.id, d.ok === 'yes', d.note);
        toast(d.ok === 'yes' ? 'Qualification approved' : 'Qualification rejected');
      },
    });
  },
  'award-event'(b) {
    const a = state.awards.find((x) => x.id === b.dataset.award);
    const type = b.dataset.type;
    const verbs = { suspended: 'Suspend', withdrawn: 'Withdraw', reinstated: 'Reinstate' };
    dialog({
      title: `${verbs[type]} ${qual(a.qualId).name}`,
      body: html`<p>${officerName(a.officerId)}. This takes effect today and is kept in the qualification history.</p>${field('Reason', html`<input name="note" required>`)}`,
      submit: verbs[type],
      danger: type !== 'reinstated',
      onSubmit: (d) => {
        A.awardEvent(a.id, type, d.note);
        toast(`Qualification ${type}`);
      },
    });
  },
  'manual-award'(b) {
    const oid = b.dataset.officer;
    dialog({
      title: `Record a qualification for ${officerName(oid)}`,
      body: html`<p class="hint">For qualifications gained without a course here (TRN-85), or recorded from an external process such as Armed Response (TRN-33). A Training Manager approves it.</p>
        ${field('Qualification', html`<select name="qualId" required>${options(state.quals.map((q) => [q.id, q.name + (q.isAR ? ' (external process)' : '')]))}</select>`)}
        ${field('Date awarded', html`<input type="date" name="awardDate" required value="${today()}">`)}
        ${field('Evidence', html`<textarea name="evidence" required placeholder="What shows the officer holds this qualification?"></textarea>`)}
        ${field('Certificate', html`<input type="file" name="file" accept=".pdf,image/*">`)}`,
      submit: 'Record for approval',
      onSubmit: (d) => {
        A.manualAward({ officerId: oid, qualId: d.qualId, awardDate: d.awardDate, evidence: d.evidence, certName: d.file?.[0]?.name });
        toast('Recorded: waiting for approval');
      },
    });
  },
  evaluate(b) {
    const e = state.enrolments.find((x) => x.id === b.dataset.enrolment);
    const c = course(session(e.sessionId).courseId);
    dialog({
      title: `Evaluate: ${c.name}`,
      wide: true,
      body: html`<p class="hint">Standard questions for every course (TRN-14). ${state.settings.evaluation.anonymous ? 'Your answers are anonymous.' : 'Your name is kept with your answers.'}</p>
        ${state.evalQuestions.map(
          (q, i) => html`<fieldset class="card" style="margin-bottom:10px"><legend><strong>${i + 1}. ${q}</strong></legend>
            <div class="row">${SCALE.map((label, v) => html`<label class="check"><input type="radio" name="q${i}" value="${v}" required> ${label}</label>`)}</div></fieldset>`,
        )}
        ${field('Any other comments', html`<textarea name="comment"></textarea>`)}`,
      submit: 'Submit evaluation',
      onSubmit: (d) => {
        const answers = state.evalQuestions.map((_, i) => Number(d[`q${i}`]));
        if (answers.some((x) => Number.isNaN(x))) return 'Please answer every question.';
        const neg = A.submitEvaluation(e.id, answers, d.comment);
        toast(neg ? 'Thank you. Your feedback has been passed to the Training Manager.' : 'Thank you for your feedback');
      },
    });
  },
  'cancel-enrolment'(b) {
    dialog({
      title: 'Cancel this booking?',
      body: html`${field('Reason', html`<input name="reason" required>`)}`,
      submit: 'Cancel booking',
      cancel: 'Keep booking',
      danger: true,
      onSubmit: (d) => {
        A.cancelEnrolment(b.dataset.enrolment, d.reason);
        toast('Booking cancelled');
      },
    });
  },
  print(b) {
    location.hash = `#/print/${b.dataset.officer}`;
  },
};

export function bindCommon(root, extra = {}) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !root.contains(b)) return;
    const fn = extra[b.dataset.act] || handlers[b.dataset.act];
    if (fn) {
      e.preventDefault();
      fn(b, e);
    }
  });
}

export { confirmDialog };
