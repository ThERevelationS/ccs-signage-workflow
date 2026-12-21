import io, re
files = ['scripts/test-focus-layout-browser.mjs','scripts/test-mmm-board-browser.mjs','scripts/test-sips-checklist-reload-focus-browser.mjs','scripts/test-sips-clear-revisit-browser.mjs','scripts/test-sips-template-selection-browser.mjs']
for f in files:
    s = io.open(f, encoding='utf-8').read()
    # find all regex literals of form /<backslashes>/g used with replace
    matches = re.findall(r'replace\(/(\+)/g', s)
    tally = sorted(len(m) for m in matches)
    print(f.split('/')[-1], 'regex-backslash-lengths:', tally)
