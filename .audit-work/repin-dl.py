import io, sys

PATH = 'scripts/test-permitting-draft-library-browser.mjs'
src = io.open(PATH, encoding='utf-8').read()

PINS = [
    # library chrome
    ("button',{name:'Refresh drafts',exact:true}", "button',{name:'Refresh',exact:true}"),
    ("button',{name:'Refresh drafts'}", "button',{name:'Refresh'}"),
    ("button',{name:'Load older drafts',exact:true}", "button',{name:'Load older plans',exact:true}"),
    ("button',{name:'Retry older drafts',exact:true}", "button',{name:'Try again',exact:true}"),
    ("button',{name:'Review draft',exact:true}", "button',{name:'Open plan',exact:true}"),
    # counter + empty copy
    ("100 shown from 100 loaded drafts.", "Showing 100 of 100 loaded plans"),
    ("200 shown from 200 loaded drafts.", "Showing 200 of 200 loaded plans"),
    ("1 shown from 205 loaded drafts.", "Showing 1 of 205 loaded plans"),
    ("205 shown from 205 loaded drafts.", "Showing 205 of 205 loaded plans"),
    ("No drafts match these filters.", "No plans match."),
    ("Reached the end of this browse.", "That's all of them"),
    ("heading',{name:'No saved workflows yet'", "heading',{name:'No saved plans yet'"),
    # filter labels
    ("Filter draft state", "Filter by state"),
    ("Search workflow drafts", "Search saved plans"),
    # async feedback
    ("hasText:'Your loaded drafts are still available'", "hasText:/what's already shown still works/"),
    ("hasText:'Loaded drafts remain available'", "hasText:'Loading older plans'"),
    # designer labels
    ("getByLabel('Review notes / questions to resolve')", "getByLabel('Notes / questions to answer')"),
    # occluded close — the designer is open at both close clicks
    ("getByRole('button',{name:'Close',exact:true}).first()", "getByLabel('Close')"),
    # reads assertion — skip-window shape
    ("assert.deepEqual(requests,[{query:{},options:{sort:'-created_date',limit:100}},{query:{},options:{cursor:'draft-page-100',limit:100}},{query:{},options:{cursor:'draft-page-100',limit:100}},{query:{},options:{cursor:'draft-page-200',limit:100}}]);",
     "assert.deepEqual(requests,[{query:{},options:{sort:'-created_date',limit:100,skip:0}},{query:{},options:{sort:'-created_date',limit:100,skip:100}},{query:{},options:{sort:'-created_date',limit:100,skip:100}},{query:{},options:{sort:'-created_date',limit:100,skip:200}}]);"),
    # description copy
    ("205 drafts across 3 cursor pages", "205 plans across 3 skip-window pages"),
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
