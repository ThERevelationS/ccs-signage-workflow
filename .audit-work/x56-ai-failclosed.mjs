import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.evaluate(t => localStorage.setItem('sss_session_token', t), token);
// laser project — validated visible in both passes
await page.goto(`${BASE}/EstimateDetail?id=6b1915b53b1155b450cda9d0&open=6b1ff80fa4dff18aaa5b4a98`, { waitUntil: 'domcontentloaded', timeout: 45000 });
await page.waitForSelector('text=Explain this number', { timeout: 40000 }).catch(() => {});
await page.waitForTimeout(1500);
const expl = page.getByText('Explain this number', { exact: true });
console.log('explain visible:', await expl.count() > 0);
if (await expl.count()) {
  await expl.first().scrollIntoViewIfNeeded().catch(() => {});
  await expl.first().click();
  await page.waitForTimeout(1200);
  const aiBtn = page.getByRole('button', { name: 'Explain with AI' });
  console.log('ai button present:', await aiBtn.count() > 0);
  if (await aiBtn.count()) {
    await aiBtn.first().click();
    // give the failing call time to resolve
    await page.waitForTimeout(12000);
    const state = await page.evaluate(() => {
      const panel = Array.from(document.querySelectorAll('details')).find(d => d.open && /Explain this number/.test(d.textContent));
      const text = panel ? panel.textContent : document.body.innerText;
      return {
        hasError: /unavailable|failed|error|try again|limit|quota/i.test(text),
        errorSnippet: (text.match(/[^\n]{0,90}(unavailable|failed|error|limit|quota)[^\n]{0,90}/i) || [''])[0].trim().slice(0, 160),
        stillShowsBreakdown: /Materials|Labor|Total|Subtotal/i.test(text),
        spinnerGone: !panel || !panel.querySelector('[class*="animate-spin"]'),
      };
    });
    console.log('post-click state:', JSON.stringify(state));
    await page.screenshot({ path: '.audit-work/x56-ai-failclosed.png' });
    writeFileSync('.audit-work/x56-ai-failclosed.json', JSON.stringify({ at: new Date().toISOString(), state }, null, 1));
  }
}
await browser.close();
