# Scans a vm-extraction harness: extracts the same source slices the test does,
# collects identifiers referenced there, and lists those missing from the ctx.
# Usage: python .audit-work/vmctx-scan.py <test-file> — reads slice() anchors
# and ctx keys heuristically; report is a triage aid, not exact proof.
import io, re, sys

test_path = sys.argv[1]
t = io.open(test_path, encoding='utf-8', newline='').read()

# find slice(start,end) calls with literal strings
slices = re.findall(r"slice\(\s*'((?:[^'\]|\.)*)'\s*,\s*'((?:[^'\]|\.)*)'\s*\)", t)
if not slices:
    slices = re.findall(r'slice\(\s*"((?:[^"\]|\.)*)"\s*,\s*"((?:[^"\]|\.)*)"\s*\)', t)
# find the target source file
m = re.search(r"readFileSync\(\s*['\"]([^'\"]*src/[^'\"]+)['\"]", t)
print('source:', m.group(1) if m else 'UNKNOWN')
if not m: raise SystemExit()
src = io.open(m.group(1), encoding='utf-8').read()

block = ''
for start, end in slices:
    start = start.encode().decode('unicode_escape')
    end = end.encode().decode('unicode_escape')
    a = src.find(start)
    b = src.find(end, a) if a >= 0 else -1
    print(f'slice {start[:50]!r}: start={a} end={b}', 'OK' if a >= 0 and b > a else 'BROKEN ANCHOR')
    if a >= 0 and b > a:
        block += src[a:b] + '\n'

# identifiers used in block
used = set(re.findall(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(', block))
used |= set(re.findall(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\.\s*current\b', block))  # ref usages
# ctx keys: scan const ctx={...} block heuristically (first 200 lines after 'const ctx')
cm = re.search(r'const ctx=\{(.*?)\n\};?', t, re.S)
ctx_keys = set()
if cm:
    ctx_keys = set(re.findall(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*[,:]', cm.group(1)))
# also spread refs keys
rm = re.search(r'const refs=\{(.*?)\n\};?', t, re.S)
if rm:
    ctx_keys |= set(re.findall(r'\b([a-zA-Z_$][a-zA-Z0-9_$]*)\s*[,:]', rm.group(1)))
# local declarations inside the block itself don't count as missing
locals_in_block = set(re.findall(r'\b(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=', block))
js = {'if','for','while','return','await','async','new','throw','catch','switch','delete','typeof','of','in','function','else','do','case','Object','JSON','Set','Map','Promise','Error','Date','console','Array','Number','String','Boolean','Math','RegExp','null','undefined','true','false','this','keys','values','entries','has','add','clear','reduce','slice','splice','then','get','set','push','pop','shift','unshift','includes','indexOf','some','every','filter','map','forEach','join','replace','split','trim','stringify','parse','hasOwnProperty','call','apply','isArray','now','toISOString','error','warn','log','assign','fromEntries','sort','concat','flat','flatMap','find','findIndex','startsWith','endsWith','toLowerCase','toUpperCase','substring','substr','charAt','test','match','exec','setTimeout','clearTimeout','setInterval','clearInterval','encodeURIComponent','decodeURIComponent','runInNewContext'}
missing = sorted(u for u in used if u not in ctx_keys and u not in locals_in_block and u not in js and len(u) > 2)
print('potentially missing from ctx:')
for x in missing: print('  ', x)
