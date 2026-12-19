// Live verification v2: the Cost Summary tab's partition rows in production.
// Read-only — navigates the real editor to Cost Summary and captures each row.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = {};
(async () => {
  const { browser, page, log } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  try {
    await page.getByPlaceholder('Search products...').fill('Concrete');
    await page.waitForTimeout(1800);
    await page.getByRole('button', { name: 'Edit Product' }).first().click();
    await page.waitForTimeout(12000);
    // navigate to Cost Summary
    const sumTab = page.getByRole('tab', { name: /Cost Summary/ });
    out.sumTabFound = (await sumTab.count()) > 0;
    if (!out.sumTabFound) {
      // fallback: any element carrying the label
      const alt = page.locator('button:has-text("Cost Summary")').first();
      out.altFound = (await alt.count()) > 0;
      if (out.altFound) await alt.click();
    } else {
      await sumTab.click();
    }
    await page.waitForTimeout(2500);
    await lib.shot(page, 'lvt2-summary');
    const bodyText = await page.locator('body').innerText();
    fs.writeFileSync('.audit-work/live-x5-full/lvt2-body.txt', bodyText);
    // extract the Section Total panel — find 'Signs' row and its amount
    const grab = (label) => {
      const re = new RegExp(`\n${label}\n([^\n]+)`, 'i');
      const m = bodyText.match(re);
      return m ? m[1].trim() : null;
    };
    out.rows = {};
    for (const label of ['Concrete', 'Rebar', 'Poles', 'Signs', 'Reinforcement supports', 'Wall material', 'Wall caps', 'Equipment', 'Total']) {
      out.rows[label] = grab(label);
    }
    out.sectionTotalHeading = /Section Total/.test(bodyText);
    out.errors = errors.slice(0, 5);
    out.stats = page.stats();
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
    await lib.shot(page, 'lvt2-fatal').catch(() => {});
  }
  fs.writeFileSync('.audit-work/live-x5-full/lvtotals2-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
