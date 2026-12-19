// POST-DEPLOY HEAL VERIFICATION: load the QA estimate that crashed before the
// CAS-baseline fix. The strict reconciliation should now write successfully —
// the page renders, drift reconciles, no load-killing error. Captures render
// state, errors, and the foundation line money.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(path.join(process.env.APPDATA, 'npm/node_modules/playwright'));
const out = {};
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 250)));
  let calls = 0, r429 = 0;
  page.on('response', res => { if (res.url().includes('/functions/')) { calls++; if (res.status() === 429) r429++; } });
  const token = fs.readFileSync('.audit-work/session-token.txt', 'utf8').trim();
  await page.addInitScript(v => { localStorage.setItem('sss_session_token', v); }, token);
  try {
    await page.goto('https://ccshub.app/EstimateDetail?id=6b1915b53b1155b450cda9d0', { waitUntil: 'domcontentloaded', timeout: 60000 });
    // the crash killed loadEstimate before any render — the products button is the render proof
    let rendered = false;
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(5000);
      if (await page.getByRole('button', { name: /Products & Parts/ }).count()) { rendered = true; break; }
    }
    out.pageRenders = rendered;
    out.errorsDuringLoad = errors.slice(0, 4);
    out.baselineErrorGone = !errors.some(e => /missing the loaded baseline/.test(e));
    if (rendered) {
      await page.getByRole('button', { name: /Products & Parts/ }).first().click();
      await page.waitForTimeout(3000);
      const body = await page.locator('body').innerText();
      out.foundationLineExcerpt = (() => {
        const i = body.indexOf('Concrete | Masonry | Poles');
        return i >= 0 ? body.slice(i, i + 260).replace(/\s+/g, ' ') : null;
      })();
      await page.screenshot({ path: '.audit-work/live-x5-full/lvheal-products.png', fullPage: false });
    }
    out.stats = { calls, r429 };
  } catch (e) {
    out.fatal = e.message.slice(0, 250);
  }
  fs.writeFileSync('.audit-work/live-x5-full/lvheal-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
