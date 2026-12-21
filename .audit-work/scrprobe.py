import io

src = 'scripts/test-sips-clear-revisit-browser.mjs'
s = io.open(src, encoding='utf-8').read()

old = 'await page.locator("#sips-revisit-later table tbody tr td:last-child button").first().click();'
new = """const probeState = await page.evaluate(() => {
      const section = document.getElementById('sips-revisit-later');
      if (!section) return JSON.stringify({ section: false });
      const rows = section.querySelectorAll('table tbody tr');
      const tableVisible = section.querySelector('table') ? getComputedStyle(section.querySelector('table').closest('div')).display : 'no-table';
      return JSON.stringify({
        rows: rows.length, tableVisible,
        textStart: (section.innerText || '').slice(0, 300),
        viewportW: window.innerWidth,
      });
    });
    console.log('PROBE:', probeState);
    throw new Error('PROBE-STOP');"""

assert s.count(old) >= 1
s = s.replace(old, new, 1)
io.open('.audit-work/scrprobe.mjs', 'w', encoding='utf-8', newline='').write(s)
print('probe written')
