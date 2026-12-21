import io

src = 'scripts/test-permitting-office-response-handoff-browser.mjs'
s = io.open(src, encoding='utf-8').read()

old = "const planning=page.getByRole('region',{name:'Electrical office handoff',exact:true});"
new = """await page.waitForTimeout(4000);
 const probeState = await page.evaluate(() => {
   const regions = [...document.querySelectorAll('[aria-label]')].map(n => n.getAttribute('aria-label')).filter(Boolean).slice(0, 30);
   return JSON.stringify({ regions, bodyLen: document.body.innerText.length });
 });
 console.log('REGIONS:', probeState);
 console.log('ERRORS:', JSON.stringify(errors.slice(0, 5)));
 throw new Error('PROBE-STOP');
 const planning=page.getByRole('region',{name:'Electrical office handoff',exact:true});"""

assert s.count(old) == 1, f"count={s.count(old)}"
s = s.replace(old, new, 1)
io.open('.audit-work/orhprobe2.mjs', 'w', encoding='utf-8', newline='').write(s)
print('probe2 written')
