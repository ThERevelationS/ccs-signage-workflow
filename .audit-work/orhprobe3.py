import io

src = 'scripts/test-permitting-office-response-handoff-browser.mjs'
s = io.open(src, encoding='utf-8').read()

# instrument right before the Close click that follows the edit flow
old = "await page.getByRole('button',{name:'Close',exact:true}).first().click();\n const legacyCard="
new = """const probeButtons = await page.evaluate(() => JSON.stringify({
    buttons: [...document.querySelectorAll('button')].map(b => (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 40)).slice(0, 30),
    dialogs: document.querySelectorAll('[role=dialog]').length,
    bodyLen: document.body.innerText.length,
  }));
  console.log('PRE-CLOSE:', probeButtons);
  console.log('ERRORS:', JSON.stringify(errors.slice(0, 3)));
  throw new Error('PROBE-STOP');
 await page.getByRole('button',{name:'Close',exact:true}).first().click();
 const legacyCard="""

count = s.count(old)
print('anchor count:', count)
if count:
    s = s.replace(old, new, 1)
    io.open('.audit-work/orhprobe3.mjs', 'w', encoding='utf-8', newline='').write(s)
    print('probe3 written')
