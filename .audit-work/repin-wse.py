import io, sys

path = 'scripts/test-permitting-workflow-source-evidence-browser.mjs'
s = io.open(path, encoding='utf-8').read()
original = s

def rep(old, new):
    global s
    n = s.count(old)
    if n == 0:
        print('MISS: ' + old[:90])
        return
    s = s.replace(old, new)
    print(f'ok ({n}x): {old[:55]!r} -> {new[:55]!r}')

# ---------- Harness: gateway-serving invoke mock ----------
# Original invoke records textReads for every call and throws for anything but getPermittingSourceTextPages.
# New: serve staffDataRead (both entities, batch/single/point shapes) + verifySession, keep text-pages behavior.
old_invoke_head = "},functions:{invoke:async(name,args)=>{window.fixture.textReads.push({name,args});if(name!=='getPermittingSourceTextPages')throw Error('Unexpected provider call');"
new_invoke_head = ("},functions:{invoke:async(name,args)=>{const fn=String(name&&name.name||name);"
  "if(fn==='staffDataRead'){const serve=async(entity,query,opts)=>{opts=opts||{};"
    "if(entity==='PermittingWorkflowDraft')return structuredClone(window.fixture.rows);"
    "if(entity==='PermittingSourceDocument'){window.fixture.reads.push({query,options:opts});if(window.fixture.failSource)throw Error('Synthetic source failure');const row=window.fixture.sources[query&&query.id];if(query&&query.id==='slow')await new Promise(resolve=>setTimeout(resolve,500));return row&&row.jurisdiction_id===(query&&query.jurisdiction_id)?[structuredClone(row)]:[];}"
    "throw Error('Unexpected provider call');};"
  "if(args&&args.id)return{item:structuredClone(window.fixture.ancestors[args.id])||null};"
  "if(args&&Array.isArray(args.entities)){const out={},errs={};for(const e of args.entities){try{out[e.entity]=await serve(e.entity,e.query,{limit:e.limit})}catch(err){errs[e.entity]={error:String(err&&err.message||err),status:500}}}return{entities:out,errors:errs};}"
  "if(args&&args.entity)return{items:await serve(args.entity,args.query,{limit:args.limit})};"
  "return{items:[]};}"
  "if(fn==='verifySession')return{data:{success:true,user:{id:'fixture-staff',email:'fixture@example.test',role:'admin'}}};"
  "window.fixture.textReads.push({name,args});if(fn!=='getPermittingSourceTextPages')throw Error('Unexpected provider call');")
rep(old_invoke_head, new_invoke_head)

# ---------- main.jsx: AuthProvider wrap + session token ----------
rep("import React from 'react';import {createRoot} from 'react-dom/client';import Library from '/@fs/${repoRoot}/src/components/permitting/PermittingDraftLibrary.jsx';",
    "import React from 'react';import {createRoot} from 'react-dom/client';import Library from '/@fs/${repoRoot}/src/components/permitting/PermittingDraftLibrary.jsx';\n import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';")
rep("createRoot(document.getElementById('root')).render(<Library onClose={()=>{}}/>);",
    "localStorage.setItem('sss_session_token','synthetic-session');\n createRoot(document.getElementById('root')).render(<AuthProvider><Library onClose={()=>{}}/></AuthProvider>);")

# ---------- Copy re-pins ----------
rep("getByRole('button',{name:'Review draft',exact:true})", "getByRole('button',{name:'Open plan',exact:true})")
rep("getByRole('button',{name:'Show revision history & comparison',exact:true})", "getByRole('button',{name:'See older copies & what changed',exact:true})")
rep("getByRole('button',{name:'Load previous revision',exact:true})", "getByRole('button',{name:'Load the older copy',exact:true})")
rep("getByRole('region',{name:'Saved revision comparison',exact:true})", "getByRole('region',{name:'What changed between copies',exact:true})")
rep("getByRole('button',{name:'Open earlier citation 1 source',exact:true})", "getByRole('button',{name:'Open source 1 (older copy)',exact:true})")
for n in range(1, 6):
    rep(f"getByRole('button',{{name:'Open opened citation {n} source',exact:true}})", f"getByRole('button',{{name:'Open source {n} (this copy)',exact:true}})")
rep("getByLabel('Review notes / questions to resolve')", "getByLabel('Notes / questions to answer')")

if s == original:
    print('NO CHANGES'); sys.exit(1)
io.open(path, 'w', encoding='utf-8', newline='').write(s)
print('WRITTEN', len(s), 'bytes')
