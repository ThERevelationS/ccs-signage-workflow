import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
const responses = [];
page.on('response', r => { if (r.url().includes('/functions/')) responses.push(`${r.status()} ${r.url().split('/functions/')[1]?.slice(0, 40)}`); });
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
await page.goto(`${BASE}/EstimateDetail?id=000000000000000000000000`, { waitUntil: 'domcontentloaded', timeout: 45000 });
// generous settle — poll the DOM state every 4s up to 40s
for (let i = 0; i < 10; i++) {
  await page.waitForTimeout(4000);
  const state = await page.evaluate(() => ({
    loading: /Loading estimate/.test(document.body.innerText),
    retry: !!Array.from(document.querySelectorAll('button')).find(b => /retry/i.test(b.textContent)),
    errtext: (document.body.innerText.match(/[^\n]{0,60}(could not|unable|went wrong|failed)[^\n]{0,60}/i) || [''])[0].slice(0, 100),
  }));
  console.log(`t+${(i + 1) * 4}s`, JSON.stringify(state));
  if (state.retry || state.errtext) break;
}
console.log('fn responses:', responses.slice(0, 12).join(' | '));
await browser.close();
