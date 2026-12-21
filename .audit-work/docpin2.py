import io
p = 'scripts/test-permitting-documents-browser.mjs'
s = io.open(p, encoding='utf-8').read()

pins = [
    # applicability copy
    ('not-applicable candidate · confirm before skipping', 'probably not needed · check before skipping'),
    # finding copy — office_name empty renders 'Not saved · ask the office'
    ('/Finding 1: Not recorded/', '/Finding 1: Not saved/'),
    # handoff hedging copy
    ("getByText('This context is unverified',{exact:false})", "getByText('This is unchecked research',{exact:false})"),
    # review checkbox label — redesigned copy
    ('I reviewed the proposed steps and unresolved questions. Saving does not approve requirements or start job work.',
     'I checked the steps and the open questions. Saving doesn\'t approve anything or start the work.'),
    # save button + confirmation
    ("{name:'Save permitting draft',exact:true}", "{name:'Save the plan',exact:true}"),
    ("getByText('Saved permitting draft:',{exact:false})", "getByText('Plan saved:',{exact:false})"),
]
for old, new in pins:
    n = s.count(old)
    s = s.replace(old, new)
    print((old[:44] + '...') if len(old) > 44 else old, '->x', n)

# the save is disabled until a plan name is entered — insert the fill before the review checkbox check
anchor = "await page.getByLabel('I checked the steps and the open questions."
idx = s.find(anchor)
print('checkbox anchor:', idx > 0)
if idx > 0:
    line_start = s.rfind('\n', 0, idx) + 1
    indent = s[line_start:idx]
    s = s[:line_start] + indent + "await page.getByLabel('Plan name').fill('Synthetic plan');\n" + s[line_start:]

io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('done')
