import io, re
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc3.mjs'
s = io.open(src, encoding='utf-8').read()
lines = s.splitlines(True)
out = []
done = False
for line in lines:
    out.append(line)
    if 'Preview workflow with electrical planning' in line and 'click' in line and not done:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'await page.waitForTimeout(1800);\n')
        out.append(indent + 'const diag = await page.evaluate(() => {\n')
        out.append(indent + '  const text = document.body.innerText || "";\n')
        out.append(indent + '  const headings = [...document.querySelectorAll("h2")].map(h => h.textContent.trim()).slice(0, 12);\n')
        out.append(indent + '  const overlays = [...document.querySelectorAll(".fixed.inset-0")].length;\n')
        out.append(indent + '  const prevButtons = [...document.querySelectorAll("button")].filter(b => (b.textContent || "").includes("Preview workflow")).length;\n')
        out.append(indent + '  return { hasBuilder: text.includes("AI Permit Plan Builder"), headings, overlays, prevButtons };\n')
        out.append(indent + '});\n')
        out.append(indent + 'console.log("DDIAG", JSON.stringify(diag));\n')
        out.append(indent + 'process.exit(0);\n')
        done = True
print('inserted:', done)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
