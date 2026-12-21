import io, sys

path = 'scripts/test-permitting-workflow-draft-browser.mjs'
s = io.open(path, encoding='utf-8').read()
original = s
EM = '—'  # em-dash

def rep(old, new):
    global s
    n = s.count(old)
    if n == 0:
        print('MISS: ' + old[:90])
        return
    s = s.replace(old, new)
    print(f'ok ({n}x): {old[:55]!r} -> {new[:55]!r}')

# Generate + badges
rep("getByRole('button',{name:'Generate Permit Workflow',exact:true})", "getByRole('button',{name:'Build the permit plan',exact:true})")
rep("getByText('Approved Rule',{exact:true})", "getByText('Checked rule',{exact:true})")
rep("getByText('Pending Review',{exact:true})", "getByText('Needs checking',{exact:true})")
# Step editing entry + fields (now per-step containers with deterministic ids)
rep("getByRole('button',{name:'Edit proposed steps',exact:true})", "getByRole('button',{name:'Change the steps',exact:true})")
rep("page.getByLabel('Action for step 1',{exact:true})", "page.locator('#pwd-step-action-0')")
rep("page.getByLabel('Required documents for step 1 · one per line',{exact:true})", "page.locator('#pwd-step-documents-0')")
rep("page.getByLabel('Target day for step 2',{exact:true})", "page.locator('#pwd-step-target-days-1')")
rep("page.getByLabel('Follow-up interval in days for step 2',{exact:true})", "page.locator('#pwd-step-followup-1')")
rep("getByLabel('Inspection planned for step 2 · confirm provider and stages',{exact:true})",
    "getByLabel('Inspection for step 2 " + EM + " check who does it and when',{exact:true})")
# Save flow
rep("getByRole('button',{name:'Save permitting draft',exact:true})", "getByRole('button',{name:'Save the plan',exact:true})")
rep("getByLabel('Review notes / questions to resolve')", "getByLabel('Notes / questions to answer')")
rep("getByRole('checkbox',{name:/I reviewed the proposed steps/})", "getByRole('checkbox',{name:/I checked the steps/})")
rep("hasText:'Saved permitting draft:'", "hasText:'Plan saved:'")
rep("getByRole('button',{name:'Draft saved',exact:true})", "getByRole('button',{name:'Plan saved',exact:true})")
# Revision flow
rep("getByRole('button',{name:'Create editable revision',exact:true})", "getByRole('button',{name:'Make a copy I can change',exact:true})")
rep("getByRole('button',{name:'Save revised permitting draft',exact:true})", "getByRole('button',{name:'Save the changed plan',exact:true})")
rep("getByRole('region',{name:'Saved permitting drafts'})", "getByRole('region',{name:'Saved plans'})")
# Occluded-close fix
rep("getByRole('button',{name:'Close',exact:true}).first()", "getByLabel('Close')")

if s == original:
    print('NO CHANGES'); sys.exit(1)
io.open(path, 'w', encoding='utf-8', newline='').write(s)
print('WRITTEN', len(s), 'bytes')
