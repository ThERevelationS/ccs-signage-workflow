import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('PAGEERR ' + e.message.slice(0, 140)));
const feedCalls = [];
page.on('response', r => { if (r.url().includes('boardFeed')) feedCalls.push(r.status()); });
await page.goto('https://clay-flow-signage-suite-387da97c.base44.app/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto('https://clay-flow-signage-suite-387da97c.base44.app/SIPs', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(6000);
const state = await page.evaluate(() => ({
  title: document.title,
  boardRows: document.querySelectorAll('[data-sips-active-focus-id]').length,
  headings: Array.from(document.querySelectorAll('h1,h2')).slice(0, 5).map(h => h.textContent.trim().slice(0, 50)),
  errorTexts: Array.from(document.querySelectorAll('[role="alert"]')).slice(0, 3).map(e => e.textContent.slice(0, 100)),
  bodyLen: document.body.innerHTML.length,
}));
console.log('STAFF-PROBE ' + JSON.stringify(state));
console.log('FEED-CALLS ' + JSON.stringify(feedCalls));
console.log('ERRORS ' + JSON.stringify(errors.slice(0, 4)));
await browser.close();
