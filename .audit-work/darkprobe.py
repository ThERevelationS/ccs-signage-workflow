import io
src = 'scripts/test-focus-layout-browser.mjs'
dst = '.audit-work/probe-dark.mjs'
s = io.open(src, encoding='utf-8').read()
lines = s.splitlines(True)
out = []
done = False
for line in lines:
    if 'node.classList.contains("dark")' in line and not done:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'console.log("DARKDIAG", await page.evaluate(() => JSON.stringify({ ls: localStorage.getItem("darkMode"), cls: document.documentElement.className, hasNav: !!document.querySelector(".top-nav") })));\n')
        out.append(indent + 'await page.waitForTimeout(1500);\n')
        out.append(indent + 'console.log("DARKDIAG2", await page.evaluate(() => JSON.stringify({ cls: document.documentElement.className })));\n')
        out.append(indent + 'process.exit(0);\n')
        done = True
    out.append(line)
print('inserted:', done)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
