import io
files = ['scripts/test-focus-layout-browser.mjs','scripts/test-mmm-board-browser.mjs','scripts/test-sips-checklist-reload-focus-browser.mjs','scripts/test-sips-clear-revisit-browser.mjs','scripts/test-sips-template-selection-browser.mjs']
BS = chr(92)
needle = 'replace(/'
for f in files:
    s = io.open(f, encoding='utf-8').read()
    out = []
    idx = 0
    while True:
        idx = s.find(needle, idx)
        if idx < 0:
            break
        j = idx + len(needle)
        n = 0
        while j < len(s) and s[j] == BS:
            n += 1
            j += 1
        tail = s[j:j+4]
        out.append((n, tail))
        idx = j
    print(f.split('/')[-1], out[:8])
