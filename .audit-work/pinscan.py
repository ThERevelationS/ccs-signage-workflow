import io, re, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

testfile = sys.argv[1]
sources = sys.argv[2:]

test = io.open(testfile, encoding='utf-8').read()
blob = ''
for f in sources:
    try:
        blob += io.open(f, encoding='utf-8').read() + '\n'
    except FileNotFoundError:
        print('missing source:', f)

# Extract regex literals from assert.match(x, /re/) calls.
pins = re.findall(r'assert\.match\([^\n]*?,\s*(/((?:[^/\\]|\\.)+)/)\)', test)
seen = set()
for full, inner in pins:
    if inner in seen:
        continue
    seen.add(inner)
    try:
        present = re.search(inner, blob) is not None
    except re.error:
        present = 'regex-error'
    print(('OK   ' if present is True else 'GONE '), inner[:110])
