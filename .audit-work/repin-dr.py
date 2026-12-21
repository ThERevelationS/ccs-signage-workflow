"""draft-revision: gateway transplant + render conversion + full copy re-pin."""
import io, sys

PATH = 'scripts/test-permitting-draft-revision-browser.mjs'
DFU = 'scripts/test-permitting-draft-follow-up-browser.mjs'
src = io.open(PATH, encoding='utf-8').read()
dfu = io.open(DFU, encoding='utf-8').read()

# --- 1. transplant the proven gateway api.js from dfu ---
def api_template(s):
    marker = "writeFile(path.join(scratch,'api.js'),`"
    i = s.index(marker) + len(marker)
    j = s.index('`);', i)
    return i, j, s[i:j]

ai, aj, tpl = api_template(dfu)
bi, bj, old_tpl = api_template(src)
if 'staffDataRead' in old_tpl:
    print('api.js already gateway-shaped — skipping transplant')
else:
    src = src[:bi] + tpl + src[bj:]
    print('api.js transplanted')

# --- 2. render conversion: AuthProvider + session seed ---
old_imp = "import React from 'react';import {createRoot} from 'react-dom/client';import Library from"
new_imp = "import React from 'react';import {createRoot} from 'react-dom/client';import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';import Library from"
if old_imp in src:
    src = src.replace(old_imp, new_imp)
    print('auth import added')
elif 'AuthProvider' in src:
    print('auth import already present')
else:
    print('IMPORT PIN MISSING'); sys.exit(1)

old_render = "createRoot(document.getElementById('root')).render(<Library onClose={()=>{}}/>);"
new_render = "localStorage.setItem('sss_session_token','synthetic-session');createRoot(document.getElementById('root')).render(<AuthProvider><Library onClose={()=>{}}/></AuthProvider>);"
if old_render in src:
    src = src.replace(old_render, new_render)
    print('render converted')
elif '<AuthProvider><Library' in src:
    print('render already converted')
else:
    print('RENDER PIN MISSING'); sys.exit(1)

# --- 3. copy re-pins ---
PINS = [
    # library chrome
    ("button',{name:'Refresh drafts',exact:true}", "button',{name:'Refresh',exact:true}"),
    ("button',{name:'Refresh drafts'}", "button',{name:'Refresh'}"),
    ("button',{name:'Load older drafts',exact:true}", "button',{name:'Load older plans',exact:true}"),
    ("button',{name:'Retry older drafts',exact:true}", "button',{name:'Try again',exact:true}"),
    ("button',{name:'Review draft',exact:true}", "button',{name:'Open plan',exact:true}"),
    ("100 shown from 100 loaded drafts.", "Showing 100 of 100 loaded plans"),
    ("200 shown from 200 loaded drafts.", "Showing 200 of 200 loaded plans"),
    ("1 shown from 205 loaded drafts.", "Showing 1 of 205 loaded plans"),
    ("205 shown from 205 loaded drafts.", "Showing 205 of 205 loaded plans"),
    ("No drafts match these filters.", "No plans match."),
    ("getByText('Reached the end of this browse.',{exact:false})", "getByText(/That's all of them/,{exact:false})"),
    ("heading',{name:'No saved workflows yet'", "heading',{name:'No saved plans yet'"),
    ("Filter draft state", "Filter by state"),
    ("Search workflow drafts", "Search saved plans"),
    ("hasText:'Your loaded drafts are still available'", "hasText:/what's already shown still works/"),
    ("hasText:'Loaded drafts remain available'", "hasText:'Loading older plans'"),
    ("getByLabel('Review notes / questions to resolve')", "getByLabel('Notes / questions to answer')"),
    # revision history chrome
    ("button',{name:'Show revision history & comparison',exact:true}", "button',{name:'See older copies & what changed',exact:true}"),
    ("button',{name:'Hide revision history',exact:true}", "button',{name:'Hide older copies',exact:true}"),
    ("button',{name:'Load previous revision',exact:true}", "button',{name:'Load the older copy',exact:true}"),
    ("button',{name:'Retry earlier revision',exact:true}", "button',{name:'Try again',exact:true}"),
    ("region',{name:'Saved revision comparison',exact:true}", "region',{name:'What changed between copies',exact:true}"),
    ("button',{name:'Compare with Revision 2 · Second proposal',exact:true}", "button',{name:'Compare with Copy 2 · Second proposal',exact:true}"),
    ("getByText('Reached the earliest linked snapshot.',{exact:true})", "getByText(/That's the oldest saved copy./,{exact:true})"),
    ("No earlier revision is linked to this saved draft.", "No older copies were saved before this one."),
    ("getByLabel('Show all unchanged fields')", "getByLabel('Show what stayed the same')"),
    ("'Step 1 · Citations · Unchanged'", "'Step 1 · Citations · Same'"),
    ("'Step 1 · Office · Unchanged'", "'Step 1 · Office · Same'"),
    ("hasText:'Earlier revision could not be loaded'", "hasText:/Couldn't load the older copy/"),
    ("hasText:'Loading the recorded earlier snapshot'", "hasText:'Loading the older copy'"),
    ("hasText:'Loaded comparisons are still available'", "hasText:'You can still compare'"),
    # occluded close — designer open at every close click
    ("getByRole('button',{name:'Close',exact:true}).first()", "getByLabel('Close')"),
    # reads assertion — skip-window shape
    ("assert.deepEqual(requests,[{query:{},options:{sort:'-created_date',limit:100}},{query:{},options:{cursor:'draft-page-100',limit:100}},{query:{},options:{cursor:'draft-page-100',limit:100}},{query:{},options:{cursor:'draft-page-200',limit:100}}]);",
     "assert.deepEqual(requests,[{query:{},options:{sort:'-created_date',limit:100,skip:0}},{query:{},options:{sort:'-created_date',limit:100,skip:100}},{query:{},options:{sort:'-created_date',limit:100,skip:100}},{query:{},options:{sort:'-created_date',limit:100,skip:200}}]);"),
]

missing = []
for old, new in PINS:
    if old not in src:
        missing.append(old)
    src = src.replace(old, new)

if missing:
    print('MISSING PINS:')
    for m in missing:
        print('  -', m[:90])
    io.open(PATH, 'w', encoding='utf-8', newline='').write(src)
    print('(landed pins still written)')
    sys.exit(1)

io.open(PATH, 'w', encoding='utf-8', newline='').write(src)
print('all', len(PINS), 'pins landed')
