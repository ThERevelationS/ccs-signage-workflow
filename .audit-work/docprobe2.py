import io, re
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc2.mjs'
s = io.open(src, encoding='utf-8').read()
# find any page creation pattern
m = re.search(r'(const page = await [^\n]*newPage\(\)[^\n]*\n)', s)
print('page creation:', bool(m), (m.group(1)[:90] if m else ''))
if m:
    s = s.replace(m.group(1), m.group(1) + 'page.on("console", msg => { if (msg.type() === "error") console.log("PGERR", msg.text().slice(0, 260)); });\npage.on("pageerror", err => console.log("PGFAIL", String(err).slice(0, 260)));\n', 1)
lines = s.splitlines(True)
out = []
done = False
for line in lines:
    out.append(line)
    if 'Preview workflow with electrical planning' in line and 'click' in line and not done:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'await page.waitForTimeout(1800);\n')
        out.append(indent + 'console.log("DDOM", (await page.evaluate(() => document.body.innerHTML.replace(/\\s+/g, " ").slice(0, 2600))));\n')
        out.append(indent + 'process.exit(0);\n')
        done = True
print('inserted:', done)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
