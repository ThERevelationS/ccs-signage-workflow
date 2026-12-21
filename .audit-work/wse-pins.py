import io, re

s = io.open('scripts/test-permitting-workflow-source-evidence-browser.mjs', encoding='utf-8').read()
pins = []
# name: '...' or name: /.../ inside getByRole/getByText/getByLabel calls, plus direct first-arg strings
for m in re.finditer(r"getBy(?:Role|Text|Label)\(\s*'((?:[^'\\]|\\.)*)'", s):
    pins.append(('direct', m.group(1)))
for m in re.finditer(r"name:\s*'((?:[^'\\]|\\.)*)'", s):
    pins.append(('name', m.group(1)))
for m in re.finditer(r"name:\s*/((?:[^/\\]|\\.)*)/", s):
    pins.append(('regex', m.group(1)))
seen = set()
for kind, p in pins:
    if p in seen: continue
    seen.add(p)
    print(f'{kind}: {p!r}')
print('---')
# also filter hasText strings
for m in re.finditer(r"hasText:\s*'((?:[^'\\]|\\.)*)'", s):
    print('hasText:', repr(m.group(1)))
