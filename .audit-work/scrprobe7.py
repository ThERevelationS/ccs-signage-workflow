import io

src = 'scripts/test-sips-clear-revisit-browser.mjs'
s = io.open(src, encoding='utf-8').read()

# instrument caseRun: after goto + heading wait, sample the section over time
old = 'await page.getByRole("heading", { name: "SIPs Meeting Board" }).waitFor();'
new = '''await page.getByRole("heading", { name: "SIPs Meeting Board" }).waitFor();
      for (let probeTick = 0; probeTick < 14; probeTick++) {
        const probeState = await page.evaluate(() => {
          const sec = document.getElementById('sips-revisit-later');
          const rows = sec ? sec.querySelectorAll('table tbody tr').length : -1;
          return JSON.stringify({ sec: !!sec, rows, bodyLen: document.body.innerText.length });
        });
        console.log('TICK' + probeTick + ':', probeState, 'reads:', fixture.listReads);
        await page.waitForTimeout(700);
      }
      console.log('FAILURES:', JSON.stringify(failures.slice(0, 4)));
      throw new Error('PROBE-STOP');'''

count = s.count(old)
print('anchor count:', count)
if count:
    s = s.replace(old, new, 1)
    io.open('.audit-work/scrprobe7.mjs', 'w', encoding='utf-8', newline='').write(s)
    print('probe7 written')
