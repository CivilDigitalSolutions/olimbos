// Shared set-up for the browser tests: a small static server and a fresh Chromium profile per test.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

export async function startServer() {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    if (file.endsWith(path.sep)) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => (err ? res.writeHead(404).end() : res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(data)));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) };
}

export const launch = () => chromium.launch();

/** Open the app in a fresh profile, pinned to a fixed demo date so results never depend on the day. */
export async function openApp(browser, server, { route = 'home', persona = 'p-tm', date = '2026-12-15', colorScheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', acceptDownloads: true, locale: 'en-GB', timezoneId: 'Europe/London', colorScheme });
  // The sample data is built relative to the real date; fix the clock so it is the same every run
  await ctx.addInitScript(`{ const fixed = new Date('${date}T10:00:00').getTime(); const D = Date; class FakeDate extends D { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } } window.Date = FakeDate; }`);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(server.url + '#/home');
  await page.waitForSelector('#persona');
  await asPersona(page, persona);
  if (route !== 'home') await go(page, route);
  return page;
}

export async function asPersona(page, id) {
  if ((await page.inputValue('#persona')) !== id) {
    await page.selectOption('#persona', id);
    await page.waitForFunction((v) => document.querySelector('#persona')?.value === v, id);
  }
}

export async function go(page, route) {
  await page.evaluate((r) => (location.hash = `#/${r}`), route);
  await page.waitForFunction((r) => (document.body.dataset.rendered || '').startsWith(`#/${r}|`), route);
}

export const text = (page, sel = '#view') => page.locator(sel).innerText();

/** Wait until the page shows text matching re (the app redraws after every change). */
export async function waitText(page, re, sel = '#view') {
  await page.waitForFunction(([src, flags, s]) => new RegExp(src, flags).test(document.querySelector(s)?.innerText || ''), [re.source, re.flags, sel]);
  return page.locator(sel).innerText();
}
