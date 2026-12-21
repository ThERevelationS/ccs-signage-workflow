import io
p = 'scripts/test-permitting-documents-browser.mjs'
s = io.open(p, encoding='utf-8').read()
# The generated api.js string ends with the integrations object then `}}  ;` before the closing quote.
# Anchor on the unique InvokeLLM tail inside the api.js fixture string.
anchor = "return window.fixture.workflowResult||{steps:[],gaps:[],summary:'Synthetic preview'};}}}};"
n = s.count(anchor)
print('anchor count:', n)
if n != 1:
    raise SystemExit(1)
proxy = anchor + "base44.entities=new Proxy(base44.entities,{get:(t,k)=>t[k]||(typeof k==='string'?{filter:async()=>({items:[]}),get:async()=>null,list:async()=>[],create:async r=>({id:'noop',...r}),update:async()=>({}),updateMany:async()=>({updated:0}),delete:async()=>({})}:void 0)});"
s = s.replace(anchor, proxy, 1)
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('proxy fallback injected into api.js fixture')
