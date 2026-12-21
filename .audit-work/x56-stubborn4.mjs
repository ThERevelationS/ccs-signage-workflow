import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const map = JSON.parse(readFileSync('.audit-work/x56-project-map.json', 'utf8'));
const EST = '6b1915b53b1155b450cda9d0';
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
page.on('pageerror', e => console.log('PAGEERROR:', String(e.message).slice(0, 90)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
const parse = s => { const m = String(s).replace(/[$,]/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
for (const mod of ['cnc', 'laser', 'brick_stone', 'painting']) {
  const { project_id } = map[mod];
  let done = false;
  for (let attempt = 1; attempt <= 3 && !done; attempt++) {
    try {
      await page.goto(`${BASE}/EstimateDetail?id=${EST}&open=${project_id}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      // patient condition-based wait for the explain surface — up to 50s per attempt
      const t0 = Date.now();
      let visible = false;
      while (Date.now() - t0 < 50000) {
        visible = await page.locator('text=Explain this number').count() > 0;
        if (visible) break;
        await page.waitForTimeout(2000);
      }
      if (!visible) { console.log(`${mod} attempt${attempt}: not visible after 50s`); continue; }
      const expl = page.getByText('Explain this number', { exact: true });
      await expl.first().click();
      await page.waitForTimeout(1300);
      const rows = await page.evaluate(() => {
        const panel = Array.from(document.querySelectorAll('details')).find(d => d.open && /Explain this number/.test(d.textContent));
        if (!panel) return [];
        return Array.from(panel.querySelectorAll('dl > div')).map(div => ({
          amount: (div.querySelector('dd')?.textContent || '').trim(),
        })).filter(r => r.amount);
      });
      const amounts = rows.map(r => parse(r.amount));
      const total = amounts[amounts.length - 1];
      const partSum = amounts.slice(0, -1).filter(v => v != null).reduce((a, b) => a + b, 0);
      const rec = Math.abs(partSum - (total || 0)) < 0.02;
      console.log(`${mod}: rows=${rows.length} total=${total} partSum=${Math.round(partSum * 100) / 100} reconciles=${rec} (attempt${attempt})`);
      done = true;
    } catch (e) { console.log(`${mod} attempt${attempt}: ${String(e).slice(0, 70)}`); }
    if (!done) await page.waitForTimeout(20000); // cool-down between attempts
  }
  if (!done) console.log(`${mod}: FAILED all attempts`);
  await page.waitForTimeout(8000); // pace between modules
}
await browser.close();
