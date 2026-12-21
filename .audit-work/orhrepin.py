import io

path = 'scripts/test-permitting-office-response-handoff-browser.mjs'
s = io.open(path, encoding='utf-8').read()

pins = [
    # library row action
    ("name:'Review draft',exact:true", "name:'Open plan',exact:true"),
    # designer handoff region
    ("name:'Electrical planning handoff',exact:true", "name:'Electrical office handoff',exact:true"),
    # packet open button (also in focus-restore text comparisons)
    ("Open saved review packet", "Open the saved check sheet"),
    # dialog accessible name
    ("name:'Saved workflow review packet',exact:true", "name:'Saved plan check sheet',exact:true"),
    # packet sections
    ("name:'Proposed step 1',exact:true", "name:'Step 1',exact:true"),
    ("name:'Proposed step 2',exact:true", "name:'Step 2',exact:true"),
    ("name:'Saved review notes',exact:true", "name:'Saved notes',exact:true"),
    # packet close action
    ("name:'Return to saved draft',exact:true", "name:'Back to the plan',exact:true"),
    # designer edit-mode entry (saved plan)
    ("name:'Create editable revision',exact:true", "name:'Make a copy I can change',exact:true"),
    # notes field label
    ("'Review notes / questions to resolve'", "'Notes / questions to answer'"),
    # degraded legacy packet copy
    ("/No captured source metadata recorded/", "/No source details were saved/"),
    ("/Responsibility remains unresolved/", "/No electrical permit or inspection plan was saved/"),
    ("'No proposed steps recorded.'", "'No steps saved.'"),
]

report = []
for old, new in pins:
    count = s.count(old)
    s = s.replace(old, new)
    report.append(f"{count}x {old[:60]}")

# step action edit: the per-step unique label is gone; scope to the first 'What to do'
old_action = "await page.getByLabel('Action for step 1',{exact:true}).fill('UNSAVED_ACTION_TOKEN');"
new_action = "await page.getByLabel('What to do',{exact:true}).first().fill('UNSAVED_ACTION_TOKEN');"
count = s.count(old_action)
s = s.replace(old_action, new_action)
report.append(f"{count}x Action-for-step-1 choreography")

io.open(path, 'w', encoding='utf-8', newline='').write(s)
print('\n'.join(report))
