import io

src = 'scripts/test-permitting-source-navigation-browser.mjs'
s = io.open(src, encoding='utf-8').read()

old = "{const fh=selectedCard.locator('summary').first();const el=await fh.elementHandle();await page.waitForFunction(node=>node===document.activeElement,el,{timeout:15000});};"
new = """const fh=selectedCard.locator('summary').first();const el=await fh.elementHandle();
  try {
    await page.waitForFunction(node=>node===document.activeElement,el,{timeout:6000});
    console.log('FOCUS-OK');
  } catch (e) {
    const probeIdentity = await page.evaluate(() => {
      const active = document.activeElement;
      const inDetails = active ? active.closest('details') : null;
      return JSON.stringify({
        activeTag: active && active.tagName,
        activeIsSummary: active && active.tagName === 'SUMMARY',
        activeParentOpen: inDetails ? inDetails.open : null,
        activeTextStart: (active && active.textContent || '').slice(0, 50),
        bodyActive: active === document.body,
      });
    });
    const handleInfo = await el.evaluate(node => JSON.stringify({
      connected: node.isConnected, tag: node.tagName,
      textStart: (node.textContent || '').slice(0, 50),
      parentOpen: node.closest('details') ? node.closest('details').open : null,
    }));
    console.log('ACTIVE:', probeIdentity);
    console.log('HANDLE:', handleInfo);
    throw new Error('PROBE-STOP');
  }"""

assert s.count(old) >= 1
s = s.replace(old, new, 1)
io.open('.audit-work/snavfocus2.mjs', 'w', encoding='utf-8', newline='').write(s)
print('probe2 written')
