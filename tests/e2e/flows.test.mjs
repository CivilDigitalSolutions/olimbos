// End-to-end checks of the main demo flows.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

const ROUTES = ['home', 'me', 'officers', 'officers?type=staff', 'officer/o12', 'officer/o1', 'officer/o7', 'officer/o19', 'courses', 'courses?tab=sessions', 'course/c-fa', 'session/s1', 'quals', 'quals?tab=expiry', 'quals?tab=catalogue', 'quals?tab=frameworks', 'pdp', 'pdp?tab=queue', 'pdp?tab=intakes', 'pdp/o2', 'pdp/o2?tab=tasks', 'pdp/o2?tab=reviews', 'pdp/o4?tab=exams', 'pdp/o18?tab=boards', 'exams', 'allowances', 'budget', 'reports', 'inbox', 'settings', 'settings/users', 'settings/onboard', 'settings/onboard?mode=bulk', 'settings/config', 'settings/data', 'print/o2'];

test('every screen opens for every role without errors', async () => {
  const page = await openApp(browser, server);
  const personas = await page.$$eval('#persona option', (os) => os.map((o) => o.value));
  assert.equal(personas.length, 8);
  for (const p of personas) {
    await asPersona(page, p);
    for (const r of ROUTES) {
      await go(page, r);
      const t = await text(page);
      assert.ok(!/Something went wrong/.test(t), `${p} ${r}: ${t.slice(0, 200)}`);
    }
  }
  assert.deepEqual(page.errors, []);
});

test('access is limited by role', async () => {
  const page = await openApp(browser, server, { persona: 'p-officer', route: 'officer/o12' });
  assert.match(await text(page), /No access/);
  await asPersona(page, 'p-tutor');
  await go(page, 'officer/o2');
  assert.match(await text(page), /PC Jamie Clarke/, 'tutor sees an assigned probationer');
  await go(page, 'officer/o12');
  assert.match(await text(page), /No access/, 'but not other officers');
  await asPersona(page, 'p-civhr');
  await go(page, 'officer/o1');
  const t = await text(page);
  assert.match(t, /Skills allowance/);
  assert.ok(!/Qualification history/.test(t), 'CivHR sees allowance data only');
  await go(page, 'pdp/o2');
  assert.match(await text(page), /No access/);
});

test('changing a placeholder rule updates allowances everywhere', async () => {
  const page = await openApp(browser, server, { route: 'allowances' });
  const before = await page.locator('tfoot td.num').innerText();
  await go(page, 'settings');
  await page.selectOption('[data-path="allowance.basis"]', 'qualification');
  await go(page, 'allowances');
  const after = await page.locator('tfoot td.num').innerText();
  assert.notEqual(before, after);
  await waitText(page, /each approved qualification/);
  // confirming a rule removes its placeholder tag
  await go(page, 'settings');
  await page.check('[data-confirm="allowance.basis"]');
  await go(page, 'allowances');
  assert.equal(await page.locator('.alert a.ph[href*="allowance.basis"]').count(), 0);
  assert.deepEqual(page.errors, []);
});

test('the CivHR export is a real Excel file', async () => {
  const page = await openApp(browser, server, { persona: 'p-civhr', route: 'allowances' });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
  assert.match(dl.suggestedFilename(), /^skills-allowances-2026-12\.xlsx$/);
  const bytes = fs.readFileSync(await dl.path());
  assert.equal(bytes.subarray(0, 2).toString(), 'PK');
  assert.ok(bytes.includes(Buffer.from('Jordan Ellis')));
});

test('onboarding a new probationer creates their record, PDP and bookings, and they can be switched to', async () => {
  const page = await openApp(browser, server, { route: 'settings/onboard' });
  await page.fill('[name=name]', 'Sam Rivers');
  await page.fill('[name=email]', 'sam.rivers@example.org');
  await page.click('#wiz button.btn-primary');
  await page.waitForSelector('[name=probation]');
  await page.click('#wiz button.btn-primary');
  await page.waitForSelector('[data-session]');
  await page.locator('[data-session]').first().check();
  await page.click('#wiz button.btn-primary');
  await page.waitForSelector('[name=role]');
  assert.equal(await page.inputValue('[name=role]'), 'probationer');
  await page.click('#wiz button.btn-primary');
  assert.match(await text(page), /Check and create[\s\S]*Sam Rivers/);
  await page.click('#wiz button.btn-primary');
  await page.waitForSelector('[data-switch]');
  await page.click('[data-switch]');
  await page.waitForFunction(() => location.hash === '#/home');
  await waitText(page, /Sam Rivers/, '#persona option:checked');
  await waitText(page, /Good (morning|afternoon|evening), Sam/);
  await page.click('nav.tabs a:has-text("My PDP")');
  await page.waitForSelector('h1:has-text("My PDP")');
  await go(page, 'inbox');
  await waitText(page, /Welcome to Demo Police Service/);
  // the Training Manager sees them in the audit log
  await asPersona(page, 'p-tm');
  await go(page, 'settings/data');
  await waitText(page, /New joiner onboarded/);
  assert.deepEqual(page.errors, []);
});

test('booking checks clashes and writes training duties', async () => {
  const page = await openApp(browser, server, { persona: 'p-tt', route: 'session/s5' });
  assert.match(await text(page), /Personal Safety Training refresher/);
  await page.click('[data-act=enrol]');
  await page.check('input[name=ids][value=o3]');
  await page.waitForSelector('#checks h3');
  assert.match(await page.locator('#checks').innerText(), /PC Sam Patel/);
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { state: 'detached' });
  await waitText(page, /PC Sam Patel[\s\S]*Booked/);
  await go(page, 'officer/o3');
  assert.match(await page.locator('.duties').innerText(), /TRG/);
  assert.deepEqual(page.errors, []);
});

test('PDP evidence: submit, assess, sign off and approve progression', async () => {
  const page = await openApp(browser, server, { persona: 'p-prob', route: 'pdp/o2?tab=tasks' });
  await page.click('#task-AP-05 summary');
  await page.click('#task-AP-05 [data-act=submit-evidence]');
  await page.fill('dialog [name=description]', 'Attended a domestic incident and safeguarded the victim.');
  await page.fill('dialog [name=reflection]', 'I would gather more initial information on the way.');
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { state: 'detached' });
  await asPersona(page, 'p-tutor');
  await go(page, 'pdp/o2?task=AP-02');
  await page.click('#task-AP-02 [data-act=assess]');
  await page.fill('[name=comment]', 'Good scene management.');
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { state: 'detached' });
  await page.click('#task-AP-02 [data-act=signoff]');
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { state: 'detached' });
  await waitText(page, /Competent/, '#task-AP-02 summary');
  // progression stays blocked while requirements are outstanding
  await asPersona(page, 'p-tm');
  await go(page, 'pdp/o2');
  assert.equal(await page.locator('[data-act=progress]').isDisabled(), true);
  assert.deepEqual(page.errors, []);
});

test('approving a level, then a qualification, from the Training Manager queue', async () => {
  const page = await openApp(browser, server, { route: 'officer/o16' });
  await page.click('[data-act=approve-level]');
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { state: 'detached' });
  await waitText(page, /Current: Level 2/);
  await go(page, 'quals');
  const before = await page.locator('[data-act=decide-award]').count();
  await page.locator('[data-act=decide-award]').first().click();
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { state: 'detached' });
  await page.waitForFunction((n) => document.querySelectorAll('[data-act=decide-award]').length === n, before - 1);
  assert.deepEqual(page.errors, []);
});

test('reset puts the sample data back', async () => {
  const page = await openApp(browser, server, { route: 'settings' });
  await page.fill('#org', 'Changed');
  await page.press('#org', 'Tab');
  await page.waitForFunction(() => document.querySelector('.demo-strip').textContent.includes('Changed'));
  await page.click('[data-act=reset]');
  await page.click('dialog button[type=submit]');
  await page.waitForFunction(() => document.querySelector('.demo-strip').textContent.includes('Demo Police Service'));
});
