// Automated accessibility checks (axe-core) on the main screens, in light and dark mode.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, launch, openApp, asPersona, go, ROOT } from './helpers.mjs';

let server, browser;
const axe = fs.readFileSync(path.join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
before(async () => {
  server = await startServer();
  browser = await launch();
});
after(async () => {
  await browser.close();
  await server.close();
});

async function violations(page) {
  if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: axe });
  return page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')})`));
}

const SCREENS = [
  ['p-tm', 'home'],
  ['p-tm', 'officer/o12'],
  ['p-tm', 'officers'],
  ['p-tm', 'officer/o19'],
  ['p-tm', 'officer/o5'],
  ['p-tt', 'me'],
  ['p-tm', 'pdp?tab=queue'],
  ['p-tm', 'courses'],
  ['p-tm', 'session/s1'],
  ['p-tm', 'quals'],
  ['p-tm', 'pdp'],
  ['p-tutor', 'pdp/o2?tab=tasks'],
  ['p-prob', 'pdp/o2?tab=reviews'],
  ['p-tm', 'exams'],
  ['p-civhr', 'allowances'],
  ['p-tm', 'budget'],
  ['p-tm', 'settings'],
  ['p-tm', 'settings/onboard'],
  ['p-tm', 'settings/onboard?mode=bulk'],
  ['p-tm', 'settings/config'],
  ['p-tm', 'settings/users'],
];

for (const colorScheme of ['light', 'dark']) {
  test(`no accessibility problems on the main screens (${colorScheme})`, async () => {
    const page = await openApp(browser, server, { colorScheme });
    for (const [p, r] of SCREENS) {
      await asPersona(page, p);
      await go(page, r);
      assert.deepEqual(await violations(page), [], `${p} ${r}`);
    }
  });
}

test('no accessibility problems with dark mode chosen in Settings, and a checked upload', async () => {
  const page = await openApp(browser, server, { route: 'settings', colorScheme: 'light' });
  await page.getByText('Dark', { exact: true }).click();
  assert.deepEqual(await violations(page), [], 'settings, dark chosen');
  await go(page, 'settings/onboard?mode=bulk');
  await page.getByRole('button', { name: 'Try a sample file' }).click();
  await page.waitForSelector('text=7 ready');
  assert.deepEqual(await violations(page), [], 'bulk upload check');
  await go(page, 'home');
  assert.deepEqual(await violations(page), [], 'home, dark chosen');
  // A person picker with its list open
  await page.getByRole('combobox', { name: 'Viewing as' }).click();
  await page.keyboard.type('morgan');
  assert.deepEqual(await violations(page), [], 'person picker open');
  await page.keyboard.press('Escape');
});

test('no accessibility problems in dialogs', async () => {
  const page = await openApp(browser, server, { route: 'session/s5' });
  await page.click('[data-act=enrol]');
  assert.deepEqual(await violations(page), [], 'enrol dialog');
  await page.keyboard.press('Escape');
  await asPersona(page, 'p-officer');
  await go(page, 'me');
  await page.locator('[data-act=upload-cert], [data-act=cancel-enrolment]').first().click();
  assert.deepEqual(await violations(page), [], 'officer dialog');
});
