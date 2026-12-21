import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=6b1915b53b1155b450cda9d0', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(25000);
const state = await page.evaluate(() => ({
  h2s: Array.from(document.querySelectorAll('h1,h2')).slice(0, 2).map(h => h.textContent.trim().slice(0, 55)),
  errorPanel: !!document.querySelector('[role="alert"]'),
  errorText: (document.querySelector('[role="alert"]')?.textContent || '').slice(0, 160),
  retryButton: !!Array.from(document.querySelectorAll('button')).find(b => /Retry loading/.test(b.textContent)),
  skeletons: document.querySelectorAll('.animate-pulse').length,
  stillLoading: /Loading estimate/.test(document.body.textContent),
}));
console.log(JSON.stringify(state, null, 1));
await page.screenshot({ path: '.audit-work/est17-after-fix.png' });
await browser.close();
