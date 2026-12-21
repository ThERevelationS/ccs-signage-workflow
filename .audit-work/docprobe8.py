import io
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc8.mjs'
s = io.open(src, encoding='utf-8').read()
lines = s.splitlines(True)
out = []
state = 0
for line in lines:
    out.append(line)
    if state == 0 and 'Preview workflow with electrical planning' in line and 'click' in line:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'await page.waitForTimeout(1500);\n')
        out.append(indent + 'const fork = await page.evaluate(() => {\n')
        out.append(indent + '  const r = { directFound: false, directOverlay: -1, tasksOverlayBefore: document.querySelectorAll(".fixed.inset-0").length };\n')
        out.append(indent + '  const direct = [...document.querySelectorAll("button")].find(b => (b.textContent || "").includes("Design Permit Workflow"));\n')
        out.append(indent + '  if (direct) { r.directFound = true; direct.click(); }\n')
        out.append(indent + '  return r;\n')
        out.append(indent + '});\n')
        out.append(indent + 'await page.waitForTimeout(900);\n')
        out.append(indent + 'fork.overlayAfterDirect = await page.evaluate(() => document.querySelectorAll(".fixed.inset-0").length);\n')
        out.append(indent + 'fork.builderVisible = await page.evaluate(() => (document.body.innerText || "").includes("AI Permit Plan Builder"));\n')
        out.append(indent + 'console.log("FORK", JSON.stringify(fork));\n')
        out.append(indent + 'process.exit(0);\n')
        state = 1
print('inserted:', state == 1)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
