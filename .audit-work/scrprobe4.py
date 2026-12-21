import io

src = 'scripts/test-sips-clear-revisit-browser.mjs'
s = io.open(src, encoding='utf-8').read()

old = 'await page.locator("#sips-revisit-later table tbody tr td:last-child button").first().click();\n    await page.getByRole("button", { name: "Clear date", exact: true }).last().click();'
new = '''await page.locator("#sips-revisit-later table tbody tr td:last-child button").first().click();
    await page.waitForTimeout(1500);
    const probePop = await page.evaluate(() => {
      const trig = document.querySelector('#sips-revisit-later table tbody tr td:last-child button');
      const clearButtons = [...document.querySelectorAll('button')].filter(b => (b.textContent || '').trim() === 'Clear date');
      return JSON.stringify({
        trigDisabled: trig ? trig.disabled : 'no-trig',
        trigExpanded: trig ? trig.getAttribute('aria-expanded') : null,
        trigText: trig ? (trig.textContent || '').slice(0, 40) : null,
        clearCount: clearButtons.length,
        clearVisible: clearButtons.map(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }),
        popperCount: document.querySelectorAll('[data-radix-popper-content-wrapper]').length,
      });
    });
    console.log('POPPROBE:', probePop);
    throw new Error('PROBE-STOP');'''

count = s.count(old)
print('anchor count:', count)
if count:
    s = s.replace(old, new, 1)
    io.open('.audit-work/scrprobe4.mjs', 'w', encoding='utf-8', newline='').write(s)
    print('probe4 written')
