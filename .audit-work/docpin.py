import io
p = 'scripts/test-permitting-documents-browser.mjs'
s = io.open(p, encoding='utf-8').read()
pins = [
    ('AI Permit Workflow Designer', 'AI Permit Plan Builder'),
    ('Generate Permit Workflow', 'Build the permit plan'),
    ('Electrical planning handoff', 'Electrical office handoff'),
]
for old, new in pins:
    n = s.count(old)
    s = s.replace(old, new)
    print(f'{old[:40]} -> {new[:40]}: x{n}')
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
