import io, re
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc4.mjs'
s = io.open(src, encoding='utf-8').read()
# this harness uses browser.newPage — attach listeners right after that line
m = re.search(r'(const page\s*=\s*await browser\.newPage\([^\n]*\n)', s)
print('page creation:', bool(m), (m.group(1)[:100] if m else ''))
if m:
    s = s.replace(m.group(1), m.group(1) + 'page.on("console", msg => { if (msg.type() === "error") console.log("PGERR", msg.text().slice(0, 300)); });\npage.on("pageerror", err => console.log("PGFAIL", String(err && err.stack || err).slice(0, 400)));\n', 1)
lines = s.splitlines(True)
out = []
done = False
for line in lines:
    out.append(line)
    if 'Preview workflow with electrical planning' in line and 'click' in line and not done:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'await page.waitForTimeout(1800);\n')
        out.append(indent + 'const diag = await page.evaluate(() => ({ overlays: document.querySelectorAll(".fixed.inset-0").length, builder: (document.body.innerText || "").includes("AI Permit Plan Builder") }));\n')
        out.append(indent + 'console.log("DDIAG", JSON.stringify(diag));\n')
        out.append(indent + 'process.exit(0);\n')
        done = True
print('inserted:', done)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
