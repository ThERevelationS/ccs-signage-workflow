import io, sys

path = 'scripts/test-permitting-workflow-planning-review-browser.mjs'
s = io.open(path, encoding='utf-8').read()
original = s
EM = '—'  # em-dash

def rep(old, new, count=0):
    global s
    n = s.count(old)
    if n == 0:
        print('MISS: ' + old[:90])
        return
    s = s.replace(old, new)
    print(f'ok ({n}x): {old[:60]!r} -> {new[:60]!r}')

# ---------- Harness repair: gateway-serving invoke mock ----------
old_invoke = "functions:{invoke:async()=>{window.fixture.forbidden++;throw Error('No backend calls authorized');}}"
new_invoke = ("functions:{invoke:async(name,payload)=>{const fn=String(name&&name.name||name);"
  "if(fn==='staffDataRead'){"
    "if(payload&&payload.id)return{item:structuredClone(window.fixture.rows.find(row=>row.id===payload.id))||null};"
    "if(payload&&Array.isArray(payload.entities)){const out={},errs={};for(const e of payload.entities){if(e.entity!=='PermittingWorkflowDraft'){errs[e.entity]={error:'No backend calls authorized',status:500};continue;}window.fixture.draftReads++;out[e.entity]=structuredClone(window.fixture.rows);}return{entities:out,errors:errs};}"
    "if(payload&&payload.entity){if(payload.entity!=='PermittingWorkflowDraft'){window.fixture.forbidden++;throw Error('No backend calls authorized');}window.fixture.draftReads++;return{items:structuredClone(window.fixture.rows)};}"
    "return{items:[]};}"
  "if(fn==='staffEntityWrite'){if(payload.entity!=='PermittingWorkflowDraft'||payload.op!=='create'){window.fixture.forbidden++;throw Error('No backend calls authorized');}const record=await base44.entities.PermittingWorkflowDraft.create(payload.data);return{record};}"
  "if(fn==='verifySession')return{data:{success:true,user:{id:'fixture-staff',email:'fixture@example.test',role:'admin'}}};"
  "window.fixture.forbidden++;throw Error('No backend calls authorized');}")
rep(old_invoke, new_invoke)

# ---------- main.jsx: AuthProvider wrap + session token ----------
rep("import React from 'react';import {createRoot} from 'react-dom/client';import Library from '/@fs/${repoRoot}/src/components/permitting/PermittingDraftLibrary.jsx';",
    "import React from 'react';import {createRoot} from 'react-dom/client';import Library from '/@fs/${repoRoot}/src/components/permitting/PermittingDraftLibrary.jsx';\n import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';")
rep("createRoot(document.getElementById('root')).render(<><p>UNRELATED_CLIENT_SECRET_TOKEN</p><Library onClose={()=>{}}/></>);",
    "localStorage.setItem('sss_session_token','synthetic-session');\n createRoot(document.getElementById('root')).render(<AuthProvider><><p>UNRELATED_CLIENT_SECRET_TOKEN</p><Library onClose={()=>{}}/></></AuthProvider>);")

# ---------- Copy re-pins ----------
rep("getByRole('button',{name:'Review draft',exact:true})", "getByRole('button',{name:'Open plan',exact:true})")
rep("getByRole('region',{name:'Staff planning review for step 1',exact:true})", "getByRole('region',{name:'Staff check for step 1',exact:true})")
rep("getByRole('region',{name:'Staff planning review for step 2',exact:true})", "getByRole('region',{name:'Staff check for step 2',exact:true})")
rep("getByText('Not reviewed',{exact:true})", "getByText('Not checked yet',{exact:true})")
rep("getByText('Reviewed for planning',{exact:true})", "getByText('Checked',{exact:true})")
rep("getByRole('button',{name:'Create editable revision',exact:true})", "getByRole('button',{name:'Make a copy I can change',exact:true})")
rep("getByLabel('Planning decision for step 1',{exact:true})", "getByLabel('Check status for step 1',{exact:true})")
rep("getByLabel('Planning decision for step 2',{exact:true})", "getByLabel('Check status for step 2',{exact:true})")
rep("getByRole('checkbox',{name:'Evidence follow-up for step 1',exact:true})", "getByRole('checkbox',{name:'Proof still open',exact:true})")
rep("getByRole('checkbox',{name:'Office / provider follow-up for step 1',exact:true})", "getByRole('checkbox',{name:'Office still open',exact:true})")
rep("getByRole('checkbox',{name:'Office / provider follow-up for step 2',exact:true})", "getByRole('checkbox',{name:'Office still open',exact:true})")
rep("getByRole('checkbox',{name:'Documents / forms follow-up for step 1',exact:true})", "getByRole('checkbox',{name:'Forms / papers still open',exact:true})")
rep("getByRole('button',{name:'Save revised permitting draft',exact:true})", "getByRole('button',{name:'Save the changed plan',exact:true})")
rep("getByRole('checkbox',{name:/I reviewed the proposed steps/})", "getByRole('checkbox',{name:/I checked the steps/})")
rep("getByLabel('Review reason for step 1',{exact:true})", "getByLabel('Why " + EM + " step 1',{exact:true})")
rep("getByLabel('Review reason for step 2',{exact:true})", "getByLabel('Why " + EM + " step 2',{exact:true})")
rep("getByLabel('Review notes for step 1',{exact:true})", "getByLabel('Notes " + EM + " step 1',{exact:true})")
rep("hasText:'Saved permitting draft:'", "hasText:'Plan saved:'")
rep("getByRole('button',{name:'Show revision history & comparison',exact:true})", "getByRole('button',{name:'See older copies & what changed',exact:true})")
rep("getByRole('button',{name:'Load previous revision',exact:true})", "getByRole('button',{name:'Load the older copy',exact:true})")
rep("getByRole('region',{name:'Staff planning review comparison',exact:true})", "getByRole('region',{name:'What changed between copies',exact:true})")
rep("getByRole('button',{name:'Open saved review packet',exact:true})", "getByRole('button',{name:'Open the saved check sheet',exact:true})")
rep("getByRole('dialog',{name:'Saved workflow review packet',exact:true})", "getByRole('dialog',{name:'Saved plan check sheet',exact:true})")
rep("packet.getByText('Needs follow-up',{exact:true})", "packet.getByText('Still needs a look',{exact:true})")
rep("packet.getByText('Proposed not applicable',{exact:true})", "packet.getByText('Marked not needed',{exact:true})")
rep("'Needs follow-up','Proposed not applicable','CAPTURED_OLD_SOURCE'", "'Still needs a look','Marked not needed','CAPTURED_OLD_SOURCE'")
rep("document.activeElement?.textContent==='Open saved review packet'", "document.activeElement?.textContent==='Open the saved check sheet'")
rep("getByRole('button',{name:'Return to saved draft',exact:true})", "getByRole('button',{name:'Back to the plan',exact:true})")
rep("await second.getByText('Proposed not applicable',{exact:true}).waitFor();", "await second.getByText('Marked not needed',{exact:true}).waitFor();")
rep("page.getByLabel('Office for step 2',{exact:true})", "page.locator('#pwd-proposed-step-1').getByLabel('Office',{exact:true})")
rep("getByText(/proposed step changed after its review/)", "getByText(/step changed after it was checked/)")

if s == original:
    print('NO CHANGES'); sys.exit(1)
io.open(path, 'w', encoding='utf-8', newline='').write(s)
print('WRITTEN', len(s), 'bytes')
