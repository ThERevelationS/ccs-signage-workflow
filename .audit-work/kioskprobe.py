import io, re
src = '.audit-work/probe-focus3.mjs'
dst = '.audit-work/probe-kiosk.mjs'
s = io.open(src, encoding='utf-8').read()
# Replace the render composition with a minimal kiosk consumer test
old = """  <BrowserRouter><KioskProvider><Layout currentPageName="Synthetic"><SyntheticPage /></Layout></KioskProvider></BrowserRouter>',"""
if old not in s:
    print('render anchor missing — checking')
    idx = s.find('<BrowserRouter>')
    print(repr(s[idx-80:idx+160]))
    raise SystemExit(1)
new = """  <KioskProbe/>\""""
# simpler: replace whole render block
m = re.search(r'createRoot\(document\.getElementById\("root"\)\)\.render\([^;]*\);', s, re.S)
print('render block found:', bool(m))
probe_comp = '''
function KioskInner() {
  const k = useKiosk();
  return <div data-testid="kiosk-ok">{String(k.isKiosk)}</div>;
}
'''
s = s.replace("createRoot(document.getElementById", probe_comp.replace(chr(10), "\\n") + "\n// PROBEMARK\ncreateRoot(document.getElementById", 1)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(s)
print('written (rough)')
