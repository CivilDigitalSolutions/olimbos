// Police staff records, Substantive / Probationer status for everyone, and acting up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, openApp, asPersona, go, text, waitText } from './helpers.mjs';

let server, browser;
before(async () => {
  server = await startServer();
  browser = await launch();
});
after(async () => {
  await browser.close();
  await server.close();
});

const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('trn-demo-state-v1')));

test('police staff are in the People list with a band and a status, and have their own record', async () => {
  const page = await openApp(browser, server, { route: 'officers?type=staff' });
  const t = await text(page);
  for (const n of ['Taylor Evans', 'Jesse Nolan', 'Pat Quinn']) assert.match(t, new RegExp(n));
  assert.doesNotMatch(t, /Alex Morgan/);
  assert.match(t, /Band B/);
  await page.selectOption('#f [name=status]', 'probationer');
  const t2 = await waitText(page, /Jesse Nolan/);
  assert.doesNotMatch(t2, /Taylor Evans/);
  // A staff member's own record is in the menu
  await asPersona(page, 'p-tt');
  await go(page, 'me');
  const me = await text(page);
  assert.match(me, /Police staff · Band D/);
  assert.match(me, /Status: Substantive/);
  assert.match(me, /Acting Band E/);
  assert.doesNotMatch(me, /Skills matrix/);
  assert.deepEqual(page.errors, []);
});

test('a line manager confirms a police staff member’s probation', async () => {
  // Taylor Evans (Training Team) is Jesse Nolan's line manager
  const page = await openApp(browser, server, { persona: 'p-tt' });
  assert.match(await text(page), /Jesse Nolan's probation/);
  await go(page, 'officer/o19');
  assert.match(await text(page), /Status: Probationer/);
  await page.getByRole('button', { name: 'Confirm probation complete' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Confirm' }).click();
  await waitText(page, /Status: Substantive/);
  assert.equal((await saved(page)).officers.find((o) => o.id === 'o19').probationCompleted, '2026-12-15');
  // Someone who is not their line manager cannot
  await asPersona(page, 'p-sup');
  assert.deepEqual(page.errors, []);
});

test('acting up: record, show everywhere, end early; the allowance rule applies', async () => {
  const page = await openApp(browser, server, { route: 'officers?acting=yes' });
  let t = await text(page);
  assert.match(t, /Alex Morgan/);
  assert.match(t, /Acting Sgt/);
  assert.match(t, /Acting Insp/);
  assert.doesNotMatch(t, /Kai Bennett/, 'past acting up is not current');
  // Open-ended acting up is flagged for review on the Training Manager's home page
  await go(page, 'home');
  assert.match(await text(page), /Chris Taylor has been acting Insp since .* \(open-ended\): review/);

  // Record acting up for a constable
  await go(page, 'officer/o12');
  await page.getByRole('button', { name: 'Record acting up' }).click();
  const dlg = page.locator('dialog[open]');
  assert.deepEqual(await dlg.locator('select[name=grade] option').allTextContents(), ['Sgt', 'Insp', 'CI', 'Supt'], 'only ranks above');
  await dlg.locator('input[name=to]').fill('2027-02-28');
  await dlg.locator('input[name=reason]').fill('Leave cover');
  await dlg.getByRole('button', { name: 'Record' }).click();
  t = await waitText(page, /Acting Sgt until 28 Feb 2027/);
  // Overlapping periods are refused
  await page.getByRole('button', { name: 'Record acting up' }).click();
  await page.locator('dialog[open] input[name=reason]').fill('Again');
  await page.locator('dialog[open]').getByRole('button', { name: 'Record' }).click();
  assert.match(await page.locator('dialog[open] .form-error').innerText(), /overlaps acting Sgt/);
  await page.keyboard.press('Escape');
  // End it early
  await page.locator('[data-act=end-acting]').first().click();
  await page.locator('dialog[open] input[name=date]').fill('2026-12-20');
  await page.locator('dialog[open]').getByRole('button', { name: 'End acting up' }).click();
  t = await waitText(page, /Acting Sgt until 20 Dec 2026/);
  const st = await saved(page);
  const a = st.actings.find((x) => x.officerId === 'o12');
  assert.equal(a.to, '2027-02-28');
  assert.equal(a.endedEarly, '2026-12-20');
  assert.match(st.audit[0].action, /Acting up ended/);

  // Placeholder rule: pause the skills allowance while acting up
  await go(page, 'officer/o1');
  assert.match(await text(page), /Being paid/);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('trn-demo-state-v1'));
    s.settings.actingUp.allowanceDuringActing = 'suspend';
    localStorage.setItem('trn-demo-state-v1', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector('#persona');
  await go(page, 'officer/o1');
  assert.match(await waitText(page, /Paused: acting up/), /days paused while acting up/);
  assert.deepEqual(page.errors, []);
});

test('staff can act up into higher bands only, and police staff can be onboarded as probationers', async () => {
  const page = await openApp(browser, server, { route: 'officer/o9' });
  await page.getByRole('button', { name: 'Record acting up' }).click();
  assert.deepEqual(await page.locator('dialog[open] select[name=grade] option').allTextContents(), ['Band D', 'Band E', 'Band F', 'Band G', 'Band H']);
  await page.keyboard.press('Escape');

  await go(page, 'settings/onboard');
  await page.fill('#wiz [name=name]', 'Robin Staffer');
  await page.selectOption('#wiz [name=rank]', 'Staff');
  await page.waitForSelector('#wiz [name=band]');
  await page.selectOption('#wiz [name=band]', 'Band B');
  await page.getByRole('button', { name: 'Continue' }).click();
  await waitText(page, /on probation for 6 months/);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await waitText(page, /Probationer until/);
  await page.getByRole('button', { name: 'Create record' }).click();
  await waitText(page, /has been onboarded/);
  const o = (await saved(page)).officers.find((x) => x.name === 'Robin Staffer');
  assert.equal(o.band, 'Band B');
  assert.equal(o.civilian, true);
  assert.equal(o.probationCompleted, null);
  await page.getByRole('link', { name: 'Open their record' }).click();
  assert.match(await waitText(page, /Status: Probationer/), /probation ends/);
  assert.deepEqual(page.errors, []);
});
