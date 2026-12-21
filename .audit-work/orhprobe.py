import io

src = 'scripts/test-permitting-office-response-handoff-browser.mjs'
s = io.open(src, encoding='utf-8').read()

old = "await page.getByRole('heading',{name:'Opened packet fixture',exact:true}).waitFor();"
new = """await page.waitForTimeout(6000);
 const probeDump = await page.evaluate(() => document.body.innerText.slice(0, 600));
 console.log('BODY:', JSON.stringify(probeDump));
 console.log('ERRORS:', JSON.stringify(errors.slice(0, 4)));
 const probeReads = await page.evaluate(() => window.fixture ? JSON.stringify({draftReads: window.fixture.draftReads, forbidden: window.fixture.forbidden}) : 'no-fixture');
 console.log('FIXTURE:', probeReads);
 throw new Error('PROBE-STOP');"""

assert s.count(old) == 1, f"count={s.count(old)}"
s = s.replace(old, new, 1)
io.open('.audit-work/orhprobe.mjs', 'w', encoding='utf-8', newline='').write(s)
print('probe written')
