import subprocess, concurrent.futures, glob, re, os, json
suites = sorted(glob.glob('scripts/test-*.mjs'))
def run(s):
    try:
        r = subprocess.run(['node', s], capture_output=True, text=True, timeout=150)
        out = r.stdout + r.stderr
        p = re.search(r'pass (\d+)', out); f = re.search(r'fail (\d+)', out)
        pv = int(p.group(1)) if p else 0; fv = int(f.group(1)) if f else (1 if r.returncode else 0)
        # browser tests don't use node:test runner format
        if not p and r.returncode == 0 and 'PASS' in out: pv, fv = 1, 0
        return (s, pv, fv, r.returncode)
    except subprocess.TimeoutExpired:
        return (s, 0, -2, -1)
    except Exception:
        return (s, 0, -1, -1)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    results = list(ex.map(run, suites))
failing = [(s,p,f) for s,p,f,rc in results if f != 0]
passing = [(s,p) for s,p,f,rc in results if f == 0]
print('PASSING:', len(passing), 'FAILING:', len(failing), 'of', len(results))
for s,p,f in sorted(failing):
    print(f'{os.path.basename(s):58s} pass={p} fail={f}')
json.dump({'failing':[os.path.basename(s) for s,_,_ in failing]}, open('.audit-work-failures.json','w'))
