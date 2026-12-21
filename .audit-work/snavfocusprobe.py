import io

src = 'scripts/test-permitting-source-navigation-browser.mjs'
s = io.open(src, encoding='utf-8').read()

old = "{const fh=selectedCard.locator('summary').first();const el=await fh.elementHandle();await page.waitForFunction(node=>node===document.activeElement,el,{timeout:3000});};\n  assert.equal(await catalog.getByLabel('Search document catalog').inputValue(),'');"
new = """const probeState = await page.evaluate(() => {
    const active = document.activeElement;
    const cards = [...document.querySelectorAll('details')].map(d => ({
      open: d.open, key: (d.textContent || '').slice(0, 60),
    })).slice(0, 8);
    return JSON.stringify({
      activeTag: active && active.tagName, activeText: (active && active.textContent || '').slice(0, 80),
      cards,
    });
  });
  console.log('PROBE:', probeState);
  throw new Error('PROBE-STOP');"""

assert s.count(old) == 1, f"count={s.count(old)}"
s = s.replace(old, new, 1)
io.open('.audit-work/snavfocus.mjs', 'w', encoding='utf-8', newline='').write(s)
print('probe written')
