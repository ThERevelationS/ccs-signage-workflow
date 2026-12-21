# Hoist per-render literal defaults to module-scope constants so hook dep
# arrays compare equal across renders. Per violation line, replace the exact
# default expression for the named variable only.
import io, re, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

def last_import_end(body):
    # End offset of the final import statement, balancing multi-line imports:
    # a statement opens at a line starting with `import` and terminates at the
    # first line carrying the `from "..."` clause or a closing quote-semicolon.
    lines = body.split('\n')
    pos = 0
    last_end = None
    in_import = False
    for line in lines:
        ll = line + '\n'
        stripped = line.strip()
        if not in_import and line.startswith('import'):
            if re.search(r'from\s+[\'"].*?[\'"];?\s*$', stripped) or re.match(r'^import\s+[\'"][^\'"]+[\'"];?\s*$', stripped):
                last_end = pos + len(ll)
            else:
                in_import = True
        elif in_import and re.search(r'from\s+[\'"].*?[\'"];?\s*$', stripped):
            last_end = pos + len(ll)
            in_import = False
        pos += len(ll)
    return last_end

violations = []
for line in io.open('.audit-work/violations.txt', encoding='utf-8'):
    m = re.match(r'VIOLATION (\S+?):(\d+) var=(\S+) kind=(\S+)(?:\s+hook=\S+)? default="(.*?)" dep=', line)
    if m:
        violations.append({'file': m.group(1), 'line': int(m.group(2)), 'var': m.group(3), 'kind': m.group(4), 'default': m.group(5)})

by_file = {}
for v in violations:
    by_file.setdefault(v['file'], []).append(v)

report = []
errors = []

for fpath, items in sorted(by_file.items()):
    full = 'src/' + fpath
    raw = io.open(full, 'rb').read().decode('utf-8')
    lines = raw.split('\n')
    need_arr = any(v['default'].startswith('[') for v in items)
    need_obj = any(v['default'].startswith('{') for v in items)
    changed = 0
    for v in items:
        idx = v['line'] - 1
        if idx >= len(lines):
            errors.append(f"{fpath}:{v['line']} line out of range")
            continue
        text = lines[idx]
        const = 'EMPTY_ARRAY' if v['default'].startswith('[') else 'EMPTY_OBJECT'
        lit = '[]' if v['default'].startswith('[') else '{}'
        if v['kind'] in ('param-default', 'destructure-hook', 'destructure'):
            pat = re.escape(v['var']) + r'\s*=\s*' + re.escape(lit)
            new, cnt = re.subn(pat, v['var'] + ' = ' + const, text, count=1)
        elif v['kind'] == 'fallback-decl':
            pat = r'(\|\||\?\?)\s*' + re.escape(lit)
            new, cnt = re.subn(pat, lambda m: m.group(1) + ' ' + const, text, count=1)
        elif v['kind'] == 'ternary-literal':
            pat = re.escape(lit)
            new, cnt = re.subn(pat, const, text, count=1)
        else:
            errors.append(f"{fpath}:{v['line']} unknown kind {v['kind']}")
            continue
        if cnt != 1:
            errors.append(f"{fpath}:{v['line']} var={v['var']} pattern not found in: {text.strip()[:90]}")
            continue
        lines[idx] = new
        changed += 1
    if not changed:
        continue
    body = '\n'.join(lines)
    inserts = []
    if need_arr and not re.search(r'\bconst EMPTY_ARRAY\b', body):
        inserts.append('const EMPTY_ARRAY = [];')
    if need_obj and not re.search(r'\bconst EMPTY_OBJECT\b', body):
        inserts.append('const EMPTY_OBJECT = {};')
    if inserts:
        pos = last_import_end(body)
        if pos is not None:
            body = body[:pos] + '\n' + '\n'.join(inserts) + '\n' + body[pos:]
        else:
            body = '\n'.join(inserts) + '\n\n' + body
    io.open(full, 'wb').write(body.encode('utf-8'))
    report.append(f"{fpath}: {changed} fixed")

print('\n'.join(report))
print(f"\n{len(report)} files updated, {len(errors)} errors")
for e in errors:
    print('ERR', e)
