import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
page.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log('CONS', m.type().toUpperCase(), m.text().slice(0, 130)); });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=6b1915b53b1155b450cda9d0', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(35000);
const state = await page.evaluate(() => {
  const main = document.querySelector('main') || document.body;
  return {
    title: document.title,
    bodyText: main.textContent.replace(/\s+/g, ' ').slice(0, 400),
    skeletons: document.querySelectorAll('.animate-pulse').length,
    alerts: Array.from(document.querySelectorAll('[role="alert"]')).map(e => e.textContent.slice(0, 100)),
  };
});
console.log(JSON.stringify(state, null, 1));
await page.screenshot({ path: '.audit-work/x56-settled.png' });
await browser.close();
