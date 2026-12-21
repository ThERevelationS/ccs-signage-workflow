import io

src = 'scripts/test-permitting-source-navigation-browser.mjs'
s = io.open(src, encoding='utf-8').read()

old = "page.on('pageerror',e=>errors.push(e.message));"
new = "page.on('pageerror',e=>errors.push(e.stack||e.message));"
count = s.count(old)
print('pageerror hook count:', count)
if count:
    s = s.replace(old, new)

old2 = "assert.equal(await page.evaluate(()=>window.fixture.calls),0);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);"
new2 = "if (errors.length) { console.log('ERRSTACK:', errors.slice(0, 2).join('\\n---\\n').slice(0, 2400)); throw new Error('PROBE-STOP'); }\n  " + old2
count2 = s.count(old2)
print('assert count:', count2)
if count2:
    s = s.replace(old2, new2, 1)

io.open('.audit-work/snaverr.mjs', 'w', encoding='utf-8', newline='').write(s)
print('probe written')
