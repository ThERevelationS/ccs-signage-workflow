import io
p = 'scripts/test-permitting-documents-browser.mjs'
s = io.open(p, encoding='utf-8').read()
# After the cross-tab roundtrip the catalog remounts collapsed — re-expand the
# saved-form card before the delayed-text choreography can reach its pane.
anchor = "await page.evaluate(()=>{window.fixture.delayText=true;});"
n = s.count(anchor)
print('delayText anchor count:', n)
assert n == 1
line_start = s.rfind('\n', 0, s.find(anchor)) + 1
insert = "await catalog.getByText('Saved sign application',{exact:true}).click();await textPane.waitFor();\n  "
s = s[:line_start] + insert + s[line_start:]
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('re-expansion inserted')
