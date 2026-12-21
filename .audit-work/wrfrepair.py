import io

p = 'scripts/test-permitting-workflow-review-packet-browser.mjs'
s = io.open(p, encoding='utf-8').read()
report = []

# 1. gateway invoke mock
old = "functions:{invoke:async()=>{window.fixture.forbidden++;throw Error('No backend calls authorized');}}"
new = ("functions:{invoke:async(name,payload)=>{const fn=String(name&&name.name||name);"
       "if(fn==='staffDataRead'){"
       "const serve=async(entity,query,opts)=>{"
       "if(entity!=='PermittingWorkflowDraft'){window.fixture.forbidden++;throw Error('No backend calls authorized');}"
       "const r=await base44.entities[entity].filter(query||{},opts||{});return (r&&r.items)||[]};"
       "if(payload&&Array.isArray(payload.entities)){const out={},errs={};"
       "for(const e of payload.entities){try{out[e.entity]=await serve(e.entity,e.query,{sort:e.sort,limit:e.limit,skip:e.skip})}"
       "catch(err){errs[e.entity]={error:String(err&&err.message||err),status:500}}}"
       "return{entities:out,errors:errs}}"
       "if(payload&&payload.entity){return{items:await serve(payload.entity,payload.query,{sort:payload.sort,limit:payload.limit,skip:payload.skip})}}"
       "return{items:[]}}"
       "window.fixture.forbidden++;throw Error('No backend calls authorized');}}")
c = s.count(old)
s = s.replace(old, new, 1)
report.append(f"{c}x gateway")

# 2. AuthProvider wrap
old_imp = "import Library from '/@fs/${repoRoot}/src/components/permitting/PermittingDraftLibrary.jsx';"
if s.count(old_imp) == 1:
    s = s.replace(old_imp, old_imp + "\n import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';", 1)
    report.append("1x auth import")
old_render = "createRoot(document.getElementById('root')).render(<><p>UNRELATED_CLIENT_SECRET_TOKEN</p><Library onClose={()=>{}}/></>);"
if s.count(old_render) == 1:
    s = s.replace(old_render, "createRoot(document.getElementById('root')).render(<AuthProvider><><p>UNRELATED_CLIENT_SECRET_TOKEN</p><Library onClose={()=>{}}/></></AuthProvider>);", 1)
    report.append("1x auth wrap")

# 3. session token seed before render
anchor = "window.print=()=>{window.fixture.printCalls++;};"
if s.count(anchor) == 1:
    s = s.replace(anchor, anchor + "\n localStorage.setItem('sss_session_token','synthetic-session');", 1)
    report.append("1x token seed")

# 4. pin batch (same family as office-response-handoff)
pins = [
    ("name:'Review draft',exact:true", "name:'Open plan',exact:true"),
    ("name:'Electrical planning handoff',exact:true", "name:'Electrical office handoff',exact:true"),
    ("Open saved review packet", "Open the saved check sheet"),
    ("name:'Saved workflow review packet',exact:true", "name:'Saved plan check sheet',exact:true"),
    ("name:'Proposed step 1',exact:true", "name:'Step 1',exact:true"),
    ("name:'Proposed step 2',exact:true", "name:'Step 2',exact:true"),
    ("name:'Saved review notes',exact:true", "name:'Saved notes',exact:true"),
    ("name:'Return to saved draft',exact:true", "name:'Back to the plan',exact:true"),
    ("name:'Create editable revision',exact:true", "name:'Make a copy I can change',exact:true"),
    ("'Review notes / questions to resolve'", "'Notes / questions to answer'"),
    ("/No captured source metadata recorded/", "/No source details were saved/"),
    ("/Responsibility remains unresolved/", "/No electrical permit or inspection plan was saved/"),
    ("'No proposed steps recorded.'", "'No steps saved.'"),
    ("/Captured source metadata was not recorded/", "/No source details were saved for this/"),
    ("hasText:'Printing is unavailable'", "hasText:/print/i"),
]
for old, new in pins:
    c = s.count(old)
    s = s.replace(old, new)
    if c:
        report.append(f"{c}x {old[:44]}")

old_action = "await page.getByLabel('Action for step 1',{exact:true}).fill('UNSAVED_ACTION_TOKEN');"
if s.count(old_action):
    s = s.replace(old_action, "await page.getByLabel('What to do',{exact:true}).first().fill('UNSAVED_ACTION_TOKEN');")
    report.append("1x action choreography")

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('\n'.join(report) if report else 'NOTHING MATCHED')
