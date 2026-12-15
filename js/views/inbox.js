// Notifications (TRN-20, 21, 65, 83). In the demo nothing is sent; messages are kept here.
import { state, persona, officerName, commit, today } from '../store.js';
import { html, badge, fmtDate, toast, empty, ph } from '../util.js';
import { runChecks } from '../actions.js';
import { bindCommon } from './handlers.js';

export function render(root, route) {
  const p = persona();
  const all = route.query.all === '1' && ['trainingManager', 'admin'].includes(p.role);
  const list = state.notifications.filter((n) => all || n.to === p.officerId);
  root.innerHTML = String(html`
    <div class="page-head"><div><h1>Notifications</h1><div class="muted">Would be sent by ${state.settings.notifications.channel} ${ph('notifications.channel')}. In this demo they are kept here instead.</div></div>
      <div class="actions">
        ${['trainingManager', 'admin'].includes(p.role) ? html`<a class="btn" href="#/inbox${all ? '' : '?all=1'}">${all ? 'Only mine' : 'Everyone’s messages'}</a>` : ''}
        <button class="btn" data-act="read">Mark all read</button>
        <button class="btn btn-primary" data-act="checks">Run daily checks now</button>
      </div></div>
    <p class="hint">Daily checks look for qualifications expiring or expired, overdue progress reviews and repeated exam failures. They run automatically once a day when the app opens.</p>
    ${list.length
      ? html`<ul class="list card">${list.map(
          (n) => html`<li><div class="grow">${n.read ? '' : html`<span class="badge badge-info">New</span> `}<strong>${n.subject}</strong>
            <div class="small">${n.body}</div>
            <div class="small muted">${fmtDate(n.date)} · ${n.channel}${all ? ` · to ${officerName(n.to)}` : ''}</div></div>
            ${badge({ alert: 'Alert', action: 'Action', booking: 'Booking', info: 'Info' }[n.kind] || n.kind, { alert: 'bad', action: 'warn', booking: 'info', info: 'neutral' }[n.kind])}</li>`,
        )}</ul>`
      : empty('No notifications.')}`);
  bindCommon(root, {
    read: () => {
      commit(() => state.notifications.filter((n) => all || n.to === p.officerId).forEach((n) => (n.read = true)));
      toast('Marked as read');
    },
    checks: () => {
      const n = runChecks();
      toast(n ? `${n} new notification${n === 1 ? '' : 's'} queued` : 'Checks run: nothing new');
    },
  });
}

export { today };
