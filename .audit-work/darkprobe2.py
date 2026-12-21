import io
src = 'scripts/test-focus-layout-browser.mjs'
dst = '.audit-work/probe-dark2.mjs'
s = io.open(src, encoding='utf-8').read()
lines = s.splitlines(True)
out = []
for i, line in enumerate(lines):
    out.append(line)
    if 'localStorage.setItem("darkMode", "true")' in line and 'evaluate' in line:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'console.log("SEEDCHK", await page.evaluate(() => localStorage.getItem("darkMode")));\n')
    if 'await page.reload' in line and 'networkidle' in line:
        lookahead = ''.join(lines[i+1:i+5])
        if 'classList.contains("dark")' in lookahead:
            indent = line[:len(line) - len(line.lstrip())]
            out.append(indent + 'console.log("POSTRELOAD", await page.evaluate(() => localStorage.getItem("darkMode")));\n')
            out.append(indent + 'console.log("POSTRELOADCLS", await page.evaluate(() => document.documentElement.className));\n')
            out.append(indent + 'process.exit(0);\n')
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
print('written')
