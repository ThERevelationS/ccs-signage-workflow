import io, re, json

sig = json.load(io.open('.audit-work/sig-results.json', encoding='utf-8'))
targets = []
for name, v in sig.items():
    if v['sig'] == 'NOW-PASSES':
        continue
    detail = v.get('detail', '')
    if ('did not match the regular expression' in detail or 'boundary' in detail
        or ' exists' in detail or 'Missing section' in detail):
        targets.append(name)

already_green = {
 'validate-sales-uncertain-general-save.mjs','validate-sales-follow-up-save-recovery.mjs',
 'validate-sales-uncertain-workspace-transition.mjs','validate-sales-archive-offpage-recovery.mjs',
 'validate-sales-uncertain-reload-fence.mjs',
}
call_re = re.compile(r'readFileSync\((?:[^()]|\([^()]*\))*\)')
patched = []
for name in targets:
    if name in already_green:
        continue
    p = 'scripts/' + name
    s = io.open(p, encoding='utf-8', newline='').read()
    out = []
    last = 0
    n = 0
    for m in call_re.finditer(s):
        call = m.group(0)
        after = s[m.end():m.end()+12]
        is_source = ('src/' in call or 'base44/' in call) and re.search(r'\.(jsx|js|ts|mjs)["\']', call)
        if is_source and not after.lstrip().startswith('.replace'):
            replacement = call + '.replace(/\\r\\n/g,"\\n")'
            n += 1
        else:
            replacement = call
        out.append(s[last:m.start()])
        out.append(replacement)
        last = m.end()
    out.append(s[last:])
    if n:
        io.open(p, 'w', encoding='utf-8', newline='').write(''.join(out))
        patched.append((name, n))
print('patched files:', len(patched))
for name, n in patched:
    print(' ', name.replace('validate-', '').replace('.mjs', ''), n)
