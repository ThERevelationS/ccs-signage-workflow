import io, re, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
test = io.open('scripts/test-permitting-recorded-coverage.mjs', encoding='utf-8').read()
pins = re.findall(r'assert\.match\(JSON\.stringify\(tree\.toJSON\(\)\),\s*/((?:[^/\\]|\\.)+)/\)', test)
print(len(pins), 'tree pins')
comp = ''
for f in ['src/components/permitting/PermittingRecordedCoverage.jsx', 'src/components/permitting/ElectricalOfficeGapList.jsx']:
    try:
        comp += io.open(f, encoding='utf-8').read() + '\n'
    except FileNotFoundError:
        print('missing:', f)
for pin in pins:
    lit = pin.replace('\\', '')
    present = lit in comp
    print(('OK   ' if present else 'GONE '), pin[:100])
