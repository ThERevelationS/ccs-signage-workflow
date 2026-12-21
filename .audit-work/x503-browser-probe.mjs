import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 120)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=6b2957129e4ee9f82fbf773a', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(8000);
// where are we: capture step state and visible structure
const state = await page.evaluate(() => ({
  h1: Array.from(document.querySelectorAll('h1,h2')).slice(0,3).map(h => h.textContent.trim().slice(0,45)),
  stepButtons: Array.from(document.querySelectorAll('button')).map(b => b.textContent.trim().slice(0,30)).filter(t => /product|part|detail|pricing/i.test(t)).slice(0,8),
  productNames: Array.from(document.querySelectorAll('*')).filter(e => e.children.length === 0 && /Concrete \| Masonry|evidence product/i.test(e.textContent || '')).slice(0,4).map(e => e.textContent.trim().slice(0,40)),
}));
console.log('STATE ' + JSON.stringify(state, null, 1));
console.log('ERRORS ' + JSON.stringify(errors.slice(0,3)));
await browser.close();
