import io
src = 'scripts/test-focus-layout-browser.mjs'
dst = '.audit-work/probe-nav.mjs'
s = io.open(src, encoding='utf-8').read()
lines = s.splitlines(True)
out = []
done = False
for line in lines:
    if 'Math.abs((topLinksBox.y' in line and not done:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'const navdiag = await page.evaluate(() => {\n')
        out.append(indent + '  const nav = document.querySelector(".top-nav");\n')
        out.append(indent + '  const links = document.querySelector("[data-top-navigation-links]");\n')
        out.append(indent + '  const kids = nav ? [...nav.querySelectorAll(":scope > div, :scope > div *")].slice(0, 0) : [];\n')
        out.append(indent + '  const rows = [];\n')
        out.append(indent + '  if (nav) rows.push(["nav", nav.getBoundingClientRect().height, nav.children.length]);\n')
        out.append(indent + '  if (nav) for (const c of nav.children) rows.push(["child:" + c.className.toString().slice(0, 50), Math.round(c.getBoundingClientRect().height), ""]);\n')
        out.append(indent + '  const layout = nav && nav.querySelector(".ccs-topbar-layout");\n')
        out.append(indent + '  if (layout) for (const c of layout.children) rows.push(["layoutChild:" + c.className.toString().slice(0, 40), Math.round(c.getBoundingClientRect().height), c.tagName]);\n')
        out.append(indent + '  if (links) rows.push(["links", Math.round(links.getBoundingClientRect().height), links.children.length]);\n')
        out.append(indent + '  if (links) rows.push(["linksParent", Math.round(links.parentElement.getBoundingClientRect().height), links.parentElement.className.toString().slice(0, 40)]);\n')
        out.append(indent + '  return rows.map(r => r.join("=")).join(" | ");\n')
        out.append(indent + '});\n')
        out.append(indent + 'console.log("NAVDIAG", navdiag);\n')
        out.append(indent + 'process.exit(0);\n')
        done = True
    out.append(line)
print('inserted:', done)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
