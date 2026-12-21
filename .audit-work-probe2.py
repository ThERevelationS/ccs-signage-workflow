import subprocess, glob, re, os, json, sys
suites = sorted(glob.glob('scripts/test-*.mjs') + glob.glob('scripts/validate-*.mjs'))
skip = {'test-admin-navigation-browser.mjs'}  # already running separately
out = open('.audit-work-probe2-results.txt', 'w', buffering=1)
failing = []
done = 0
for s in suites:
    base = os.path.basename(s)
    if base in skip:
        continue
    try:
        r = subprocess.run(['node', s], text=True, timeout=120,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        text = r.stdout or ''
        p = re.search(r'pass (\d+)', text); f = re.search(r'^fail (\d+)', text, re.M)
        pv = int(p.group(1)) if p else 0
        fv = int(f.group(1)) if f else 0
        if not p:
            # browser-style or crash: use exit code
            fv = 0 if r.returncode == 0 else 1
            pv = 1 if r.returncode == 0 else 0
        status = 'PASS' if fv == 0 else 'FAIL'
        if fv != 0:
            failing.append(base)
        out.write(f'{status} {base} pass={pv} fail={fv}\n')
    except subprocess.TimeoutExpired:
        out.write(f'TIMEOUT {base}\n')
        failing.append(base + ' (timeout)')
    except Exception as e:
        out.write(f'ERROR {base} {e}\n')
    done += 1
    if done % 50 == 0:
        out.write(f'-- progress {done}/{len(suites)}\n')
out.write(f'DONE failing={len(failing)}\n')
for x in failing:
    out.write('F:' + x + '\n')
out.close()
