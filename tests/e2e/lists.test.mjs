// Searching lists, the officer status, light/dark mode and the bulk upload of new joiners.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer, launch, openApp, go, text, waitText } from './helpers.mjs';

let server, browser;
before(async () => {
  server = await startServer();
  browser = await launch();
});
after(async () => {
  await browser.close();
  await server.close();
});

test('typing in a filter that redraws the list keeps the letters in order', async () => {
  const page = await openApp(browser, server, { route: 'courses?tab=sessions' });
  const box = page.locator('#f [name=q]');
  await box.click();
  await page.keyboard.type('first aid', { delay: 30 });
  assert.equal(await page.locator('#f [name=q]').inputValue(), 'first aid');
  // Editing in the middle keeps the cursor where it was
  await page.keyboard.press('Home');
  await page.keyboard.type('x');
  assert.equal(await page.locator('#f [name=q]').inputValue(), 'xfirst aid');
  await go(page, 'officers');
  await page.locator('#f [name=q]').click();
  await page.keyboard.type('morgan', { delay: 30 });
  assert.equal(await page.locator('#f [name=q]').inputValue(), 'morgan');
  assert.deepEqual(page.errors, []);
});

test('lists of officers have a search box that filters them', async () => {
  const page = await openApp(browser, server, { route: 'allowances' });
  const before = await page.locator('#view tbody tr:visible').count();
  await page.getByLabel('Search officers').fill('alex');
  assert.equal(await page.locator('#view tbody tr:visible').count(), 1);
  assert.match(await text(page), /Alex Morgan/);
  assert.ok(before > 3);
  await go(page, 'pdp');
  await page.getByLabel('Search probationers').fill('ellis');
  assert.equal(await page.locator('#view tbody tr:visible').count(), 1);
  // In a dialog: booking officers on a session
  await go(page, 'session/s1');
  await page.getByRole('button', { name: /Book officers|Enrol/ }).first().click();
  const dlg = page.locator('dialog[open]');
  await dlg.getByLabel('Search people').fill('patel');
  assert.equal(await dlg.locator('label.check:visible').count(), 1);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await go(page, 'settings/users');
  await page.getByLabel('Search people').fill('quinn');
  assert.ok((await page.locator('.persona:visible').count()) >= 1);
  assert.deepEqual(page.errors, []);
});

test('every officer is either substantive or a probationer', async () => {
  const page = await openApp(browser, server, { route: 'officers' });
  await page.selectOption('#f [name=status]', 'probationer');
  const t = await waitText(page, /Jamie Clarke/);
  assert.doesNotMatch(t, /Alex Morgan/);
  await page.selectOption('#f [name=status]', 'substantive');
  const t2 = await waitText(page, /Alex Morgan/);
  assert.doesNotMatch(t2, /Jamie Clarke/);
  await go(page, 'officer/o2');
  assert.match(await text(page), /Status: Probationer/);
  await go(page, 'officer/o1');
  assert.match(await text(page), /Status: Substantive/);
});

test('light and dark mode can be chosen in Settings and are kept', async () => {
  const page = await openApp(browser, server, { route: 'settings' });
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(await theme(), 'light');
  await page.getByText('Dark', { exact: true }).click();
  assert.equal(await theme(), 'dark');
  await page.reload();
  await page.waitForSelector('#persona');
  assert.equal(await theme(), 'dark');
  // Kept when the demo data is reset
  assert.equal(await page.evaluate(() => localStorage.getItem('trn-demo-theme')), 'dark');
  await page.getByText('Match my device').click();
  assert.equal(await theme(), 'light');
});

test('bulk upload: check a CSV file, then create the good rows', async () => {
  const page = await openApp(browser, server, { route: 'settings/onboard?mode=bulk' });
  const officers = await page.evaluate(() => JSON.parse(localStorage.getItem('trn-demo-state-v1')).officers.length);
  // The template downloads
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the template' }).click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  assert.match(csv, /^rank,name,staff_no,status/);
  // Upload a file with good and bad rows
  const file = 'rank,name,staff_no,status,start_date,team,line_manager_staff_no,intake\r\nPC,Test Recruit,P8001,Probationer,2027-01-04,Response Team A,P0874,new\r\nPC,Test Recruit Two,P8002,,04/01/2027,Response Team A,P0874,new\r\nSgt,Test Transferee,P8003,Substantive,2027-01-04,Response Team B,P0412,\r\nPC,Bad Row,P1043,Probationer,2027-01-04,Response Team A,,\r\n';
  await page.setInputFiles('#bulk-file', { name: 'joiners.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  let t = await waitText(page, /3 ready/);
  assert.match(t, /1 with problems/);
  assert.match(t, /P1043 is already in use/);
  await page.getByRole('button', { name: 'Create 3 records' }).click();
  t = await waitText(page, /3 new joiners created from joiners\.csv/);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('trn-demo-state-v1')));
  assert.equal(st.officers.length, officers + 3);
  const recruits = st.officers.filter((o) => o.staffNo === 'P8001' || o.staffNo === 'P8002').map((o) => o.id);
  const probs = st.probationers.filter((p) => recruits.includes(p.officerId));
  assert.equal(probs.length, 2);
  assert.equal(probs[0].intakeId, probs[1].intakeId, 'both recruits share the one new intake');
  assert.equal(st.officers.find((o) => o.staffNo === 'P8003').probationCompleted, '2027-01-04');
  assert.match(st.audit[0].action, /Bulk upload/);
  // The sample file works too
  await page.getByRole('button', { name: 'Upload another file' }).click();
  await page.getByRole('button', { name: 'Try a sample file' }).click();
  t = await waitText(page, /7 ready/);
  assert.match(t, /2 with problems/);
  assert.deepEqual(page.errors, []);
});
