import { readFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const out = [];
for (const route of ['/SIPs', '/MasterInventory', '/JobCosting']) {
  await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
  const probes = [];
  for (const wait of [8, 12, 20]) {
    await page.waitForTimeout(wait * 1000 - (probes.length ? probes[probes.length-1].elapsed * 1000 : 0));
    const state = await page.evaluate(() => ({
      bodyLen: document.body.innerHTML.length,
      h1: Array.from(document.querySelectorAll('h1,h2')).slice(0,2).map(h => h.textContent.trim().slice(0,30)),
      spinners: document.querySelectorAll('.animate-spin').length,
    }));
    state.elapsed = wait;
    probes.push(state);
    if (state.bodyLen > 20000 && state.spinners === 0) break;
  }
  out.push({ route, probes });
}
console.log(JSON.stringify(out, null, 1).slice(0, 1600));
await browser.close();
