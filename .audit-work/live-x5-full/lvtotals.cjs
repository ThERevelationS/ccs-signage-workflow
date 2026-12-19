// Live verification: the money-partition display in the production totals panel.
// Read-only — opens the test estimate's foundation product and captures what the
// totals panel renders. Evidence for the O-022h/O-022i sign/support partition chain.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = {};
(async () => {
  const { browser, page, log } = await lib.open({ allowAI: false });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
  try {
    // find the foundation product and open its editor
    await page.getByPlaceholder('Search products...').fill('Concrete');
    await page.waitForTimeout(1800);
    const editBtn = page.getByRole('button', { name: 'Edit Product' }).first();
    out.editFound = (await editBtn.count()) > 0;
    if (!out.editFound) {
      out.bodyExcerpt = (await page.locator('body').innerText()).slice(0, 400).replace(/\s+/g, ' ');
    } else {
      await editBtn.click();
      await page.waitForTimeout(12000);
      await lib.shot(page, 'lvt-editor');
      const bodyText = await page.locator('body').innerText();
      // the totals panel partition rows — what labels does the live UI render?
      const labels = ['Foundation items', 'Signage', 'sign', 'support', 'Support', 'Poles', 'Walls', 'Caps', 'Landscape', 'Cabinets', 'Concrete', 'Masonry', 'Rebar', 'Total', 'Cost'];
      out.partitionLabels = {};
      for (const l of labels) {
        const re = new RegExp(l, 'i');
        out.partitionLabels[l] = re.test(bodyText);
      }
      // capture the totals panel region text specifically — look for the cost breakdown section
      const totalsCandidate = page.locator('text=/cost breakdown|totals|takeoff/i').first();
      out.totalsSectionFound = (await totalsCandidate.count()) > 0;
      fs.writeFileSync('.audit-work/live-x5-full/lvt-body.txt', bodyText.slice(0, 12000));
    }
    out.errors = errors.slice(0, 5);
    out.stats = page.stats();
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
    await lib.shot(page, 'lvt-fatal').catch(() => {});
  }
  fs.writeFileSync('.audit-work/live-x5-full/lvtotals-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
