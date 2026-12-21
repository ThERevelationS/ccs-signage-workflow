// Credit-renewal probe: session-auth call to the estimator AI gateway address_lookup.
// Credits exhausted => the documented integration-credit error; renewed => ok:true.
import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const result = await page.evaluate(async () => {
  const fn = 'estimatorDesignAction';
  const body = { action: 'address_lookup', input: { query: '1200 Main St, Cincinnati, OH' }, session_token: localStorage.getItem('sss_session_token') };
  for (const url of [`/api/functions/${fn}`, `/functions/${fn}`]) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await r.text();
      if (r.status !== 404 && r.status !== 405) return { url, status: r.status, body: text.slice(0, 400) };
    } catch (e) { return { error: String(e).slice(0, 200) }; }
  }
  return { error: 'no working endpoint shape' };
});
console.log('CREDIT-PROBE ' + JSON.stringify(result));
await browser.close();
