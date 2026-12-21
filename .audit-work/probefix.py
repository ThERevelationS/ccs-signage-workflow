import io, re
p = '.audit-work/probe-focus2.mjs'
s = io.open(p, encoding='utf-8').read()
m = re.search(r'(const page = await context\.newPage\(\);\n)', s)
print('page creation:', bool(m))
if m:
    s = s.replace(m.group(1), m.group(1) + '  page.on("console", msg => { if (msg.type() === "error") console.log("PGERR", msg.text().slice(0, 280)); });\n  page.on("pageerror", err => console.log("PGFAIL", String(err).slice(0, 280)));\n', 1)
# insert DOM dump before the .top-nav wait
lines = s.readlines(True) if hasattr(s, 'readlines') else s.splitlines(True)
out = []
for line in lines:
    if 'await topNav.waitFor' in line and not any('FDOM' in x for x in out):
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'console.log("FDOM", (await page.evaluate(() => document.body.innerHTML.replace(/\s+/g, " ").slice(0, 1800))));\n')
        out.append(indent + 'process.exit(0);\n')
    out.append(line)
io.open(p, 'w', encoding='utf-8', newline='\n').write(''.join(out))
print('probe ready')
