import io

path = 'scripts/test-permitting-office-response-handoff-browser.mjs'
s = io.open(path, encoding='utf-8').read()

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

assert s.count(old) == 1, f"count={s.count(old)}"
s = s.replace(old, new, 1)
io.open(path, 'w', encoding='utf-8', newline='').write(s)
print('gateway wired')
