# Replace hardcoded /@fs/app/ vite paths with the actual repo root.
# Harnesses run as `node scripts/test-*.mjs` from the repo root, so cwd is correct.
import io, re, sys, os
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

files = []
for f in os.listdir('scripts'):
    if not f.endswith('.mjs'):
        continue
    p = 'scripts/' + f
    s = io.open(p, encoding='utf-8').read()
    if '/@fs/app/' in s:
        files.append(p)

fixed = []
for p in files:
    s = io.open(p, encoding='utf-8').read()
    # Inject the root const once, after the final import line.
    if 'const repoRoot=' not in s:
        lines = s.split('\n')
        last_import = max((i for i, l in enumerate(lines) if l.startswith('import ')), default=-1)
        if last_import < 0:
            print('SKIP no-import', p)
            continue
        lines.insert(last_import + 1, "const repoRoot=process.cwd().replace(/\\\\/g,'/');")
        s = '\n'.join(lines)
    s = s.replace('/@fs/app/', '/@fs/${repoRoot}/')
    io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
    fixed.append(p)

print('fixed', len(fixed), 'files')
for f in fixed:
    print(' ', f)
