import io, re, os, glob

# Extract all quoted pin strings from the test body and check presence in src/
test = io.open('scripts/test-permitting-office-response-handoff-browser.mjs', encoding='utf-8').read()
body_start = test.find('const openedCard=')
body = test[body_start:]

pins = set()
for m in re.finditer(r"name:'([^']{4,90})'", body):
    pins.add(m.group(1))
for m in re.finditer(r"getByText\('([^']{4,90})'", body):
    pins.add(m.group(1))
for m in re.finditer(r"getByLabel\('([^']{4,90})'", body):
    pins.add(m.group(1))
for m in re.finditer(r"getByText\(/([^/]{4,90})/", body):
    pins.add('REGEX:' + m.group(1))

# Gather all source text
src_text = ''
for f in glob.glob('src/components/permitting/*.jsx') + glob.glob('src/components/permitting/*.mjs') + glob.glob('src/components/permitting/*.js'):
    try:
        src_text += io.open(f, encoding='utf-8', errors='replace').read() + '\n'
    except Exception:
        pass

print(f'{len(pins)} unique pins')
for pin in sorted(pins):
    if pin.startswith('REGEX:'):
        continue
    present = pin in src_text
    print(('OK   ' if present else 'GONE ') + pin[:95])
