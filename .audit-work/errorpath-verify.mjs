import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=zz-nonexistent-estimate-id', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(18000);
const state = await page.evaluate(() => ({
  errorPanel: !!document.querySelector('[role="alert"]'),
  panelTitle: (Array.from(document.querySelectorAll('button')).find(b => /Retry loading/.test(b.textContent)) ? 'retry-present' : 'no-retry'),
  bodySnippet: document.body.textContent.replace(/\s+/g, ' ').slice(0, 220),
  stillLoading: /Loading estimate/.test(document.body.textContent),
}));
console.log(JSON.stringify(state, null, 1));
await browser.close();
