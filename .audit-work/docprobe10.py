import io
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc10.mjs'
s = io.open(src, encoding='utf-8').read()
lines = s.splitlines(True)
out = []
state = 0
for line in lines:
    out.append(line)
    if state == 0 and 'Build the permit plan' in line and 'click' in line:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'await page.waitForTimeout(2500);\n')
        out.append(indent + 'const gdiag = await page.evaluate(() => {\n')
        out.append(indent + '  const text = document.body.innerText || "";\n')
        out.append(indent + '  const regions = [...document.querySelectorAll("[aria-label]")].map(e => e.getAttribute("aria-label")).filter(a => a && a.toLowerCase().includes("handoff"));\n')
        out.append(indent + '  const arts = [...document.querySelectorAll("article")].map(e => (e.getAttribute("aria-label") || "").slice(0, 40));\n')
        out.append(indent + '  return { handoffRegions: regions, articles: arts.slice(0, 10), hasErr: text.includes("Couldn"), hasSteps: text.includes("step"), overlayText: (document.querySelector(".fixed.inset-0") || { innerText: "" }).innerText.replace(/\\s+/g, " ").slice(0, 500) };\n')
        out.append(indent + '});\n')
        out.append(indent + 'console.log("GDIAG", JSON.stringify(gdiag));\n')
        out.append(indent + 'process.exit(0);\n')
        state = 1
print('inserted:', state == 1)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
