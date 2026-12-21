import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(BASE + '/EstimateDetail?id=6b2957129e4ee9f82fbf773a&step=products', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForTimeout(8000);
const info = await page.evaluate(() => {
  const nodes = Array.from(document.querySelectorAll('*')).filter(e => e.children.length === 0 && e.textContent?.trim() === 'Bagged concrete');
  if (!nodes.length) return { found: false };
  let el = nodes[0];
  // walk up to a row-ish container
  let row = el;
  for (let i = 0; i < 8 && row.parentElement; i++) {
    row = row.parentElement;
    if (row.querySelector('button')) break;
  }
  const container = row;
  return {
    found: true,
    buttons: Array.from(container.querySelectorAll('button')).map(b => (b.getAttribute('aria-label') || b.textContent.trim()).slice(0, 45)),
    htmlSnippet: container.innerHTML.replace(/\s+/g, ' ').slice(0, 500),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
