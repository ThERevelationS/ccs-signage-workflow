import io, re
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc5.mjs'
s = io.open(src, encoding='utf-8').read()
m = re.search(r'(const page\s*=\s*await browser\.newPage\([^\n]*\n)', s)
if m:
    s = s.replace(m.group(1), m.group(1) + 'page.on("pageerror", err => console.log("PGFAIL", Date.now() % 100000, String(err && err.stack || err).replace(/\\n/g, " @@ ").slice(0, 900)));\n', 1)
lines = s.splitlines(True)
out = []
done = False
for line in lines:
    if 'Preview workflow with electrical planning' in line and 'click' in line and not done:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'console.log("CLICKAT", Date.now() % 100000);\n')
        done = True
    out.append(line)
    if done and 'click' in line and 'Preview workflow' in line:
        out.append(indent + 'await page.waitForTimeout(1800);\n')
        out.append(indent + 'const diag = await page.evaluate(() => ({ overlays: document.querySelectorAll(".fixed.inset-0").length, builder: (document.body.innerText || "").includes("AI Permit Plan Builder") }));\n')
        out.append(indent + 'console.log("DDIAG", JSON.stringify(diag));\n')
        out.append(indent + 'process.exit(0);\n')
        done = 'finished'
print('done state:', done)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
