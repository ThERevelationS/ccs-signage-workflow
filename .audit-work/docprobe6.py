import io, re
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc7.mjs'
s = io.open(src, encoding='utf-8').read()
lines = s.splitlines(True)
out = []
state = 0
for line in lines:
    out.append(line)
    if state == 0 and 'Preview workflow with electrical planning' in line and 'click' in line:
        indent = line[:len(line) - len(line.lstrip())]
        # after the click line: instrument
        out.append(indent + 'await page.waitForTimeout(1800);\n')
        out.append(indent + 'const diag2 = await page.evaluate(() => {\n')
        out.append(indent + '  const btn = [...document.querySelectorAll("button")].find(b => (b.textContent || "").includes("Preview workflow"));\n')
        out.append(indent + '  if (!btn) return { found: false };\n')
        out.append(indent + '  const r = btn.getBoundingClientRect();\n')
        out.append(indent + '  const cover = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);\n')
        out.append(indent + '  let fired = "untested";\n')
        out.append(indent + '  window.__clickFired = false;\n')
        out.append(indent + '  btn.addEventListener("click", () => { window.__clickFired = true; }, { once: true });\n')
        out.append(indent + '  btn.click();\n')
        out.append(indent + '  fired = window.__clickFired;\n')
        out.append(indent + '  return { found: true, coverTag: cover ? cover.tagName + "." + (cover.className || "").toString().slice(0, 60) : "none", fired, disabled: btn.disabled, visible: r.width > 0 && r.height > 0 };\n')
        out.append(indent + '});\n')
        out.append(indent + 'await page.waitForTimeout(700);\n')
        out.append(indent + 'diag2.overlaysAfterJsClick = await page.evaluate(() => document.querySelectorAll(".fixed.inset-0").length);\n')
        out.append(indent + 'console.log("DDIAG2", JSON.stringify(diag2));\n')
        out.append(indent + 'process.exit(0);\n')
        state = 1
print('inserted:', state == 1)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
