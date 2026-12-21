import io
p = 'scripts/test-permitting-documents-browser.mjs'
s = io.open(p, encoding='utf-8').read()
broken = "await page.getByLabel('I checked the steps and the open questions. Saving doesn't approve anything or start the work.').check();"
fixed = "await page.getByLabel(/I checked the steps and the open questions/).check();"
n = s.count(broken)
print('broken count:', n)
s = s.replace(broken, fixed)
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('fixed')
