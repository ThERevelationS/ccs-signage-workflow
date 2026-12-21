import io, re
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc.mjs'
s = io.open(src, encoding='utf-8').read()
m = re.search(r'(const page = await context\.newPage\(\);\n)', s)
print('page creation:', bool(m))
if m:
    s = s.replace(m.group(1), m.group(1) + '  page.on("console", msg => { if (msg.type() === "error") console.log("PGERR", msg.text().slice(0, 280)); });\n  page.on("pageerror", err => console.log("PGFAIL", String(err).slice(0, 280)));\n', 1)
# find the click on preview workflow, insert dump after
lines = s.splitlines(True)
out = []
for line in lines:
    out.append(line)
    if 'Preview workflow with electrical planning' in line and 'click' in line:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'await new Promise(r => setTimeout(r, 1500));\n')
        out.append(indent + 'console.log("DDOM", (await page.evaluate(() => document.body.innerHTML.replace(/\\s+/g, " ").slice(0, 3000))));\n')
        out.append(indent + 'process.exit(0);\n')
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
print('probe written')
