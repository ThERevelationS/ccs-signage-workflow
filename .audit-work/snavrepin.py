import io

path = 'scripts/test-permitting-source-navigation-browser.mjs'
s = io.open(path, encoding='utf-8').read()

pins = [
    ("'Saved requirements and evidence'", "'Saved rules and proof'"),
    ("'Open saved source details'", "'Open the saved source'"),
    ("'No saved source record linked to this citation.'", "'No saved source linked'"),
    ("'Selected source: '", "'Picked source: '"),
    ("'Loading linked saved source…'", "'Loading the saved source…'"),
    ("'No linked source record found in this jurisdiction.'", "'No linked source found for this office'"),
    ("'Monitor linked source Needs review'", "'Monitor linked source Needs a look'"),
    ("'Monitor without link Needs review'", "'Monitor without link Needs a look'"),
    ("'Retained evidence'", "'What the page watch saw'"),
    ("'Review documents'", "'Check documents'"),
    ("'No saved source record is linked to this monitor.'", "'This watch has no saved copy linked.'"),
]

report = []
for old, new in pins:
    count = s.count(old)
    s = s.replace(old, new)
    report.append(f"{count}x {old[:50]}")

io.open(path, 'w', encoding='utf-8', newline='').write(s)
print('\n'.join(report))
