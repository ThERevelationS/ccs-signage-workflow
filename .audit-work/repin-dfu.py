import io, sys

PATH = 'scripts/test-permitting-draft-follow-up-browser.mjs'
src = io.open(PATH, encoding='utf-8').read()

PINS = [
    # library chrome
    ("heading',{name:'Permitting workflow drafts',exact:true", "heading',{name:'Permit plans',exact:true"),
    ("button',{name:'Refresh drafts',exact:true", "button',{name:'Refresh',exact:true"),
    ("button',{name:'Load older drafts',exact:true", "button',{name:'Load older plans',exact:true"),
    ("button',{name:'Retry older drafts',exact:true", "button',{name:'Try again',exact:true"),
    # counter copy
    ("100 shown from 100 loaded drafts.", "Showing 100 of 100 loaded plans"),
    ("0 shown from 100 loaded drafts.", "Showing 0 of 100 loaded plans"),
    ("0 shown from 200 loaded drafts.", "Showing 0 of 200 loaded plans"),
    ("1 shown from 205 loaded drafts.", "Showing 1 of 205 loaded plans"),
    ("205 shown from 205 loaded drafts.", "Showing 205 of 205 loaded plans"),
    # filter labels
    ("Filter planning review decision", "Filter by review status"),
    ("Filter open follow-up area", "Filter by what's still open"),
    ("Search workflow drafts", "Search saved plans"),
    ("Filter draft state", "Filter by state"),
    ("No drafts match these filters.", "No plans match."),
    # async feedback copy
    ("Your loaded drafts are still available", "what's already shown still works"),
    ("Loaded drafts remain available", "Loading older plans"),
    # step open buttons
    ("'Open step 2 review',exact:true", "'Open step 2',exact:true"),
    ("'Open step 1 review',exact:true", "'Open step 1',exact:true"),
    ("name:/Open step .* review/", "name:/Open step \\d+/"),
    ("textContent==='Open step 2 review'", "textContent==='Open step 2'"),
    ("textContent==='Open step 1 review'", "textContent==='Open step 1'"),
    # compositional card copy
    ("3 proposed steps · 0 evidence / confirmation items", "3 planned steps · 0 things to check or prove"),
    ("2 step(s) have no saved review checklist.", "2 step(s) were never checked."),
    ("No staff planning review was recorded in this snapshot.", "Nobody checked this step in the saved copy"),
    ("Open follow-up: Other recorded area", "Still needs: Something else"),
    ("Recorded revision root: shared-root", "part of a family starting at shared-root"),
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
    sys.exit(1)

io.open(PATH, 'w', encoding='utf-8', newline='').write(src)
print('all', len(PINS), 'pins landed')
