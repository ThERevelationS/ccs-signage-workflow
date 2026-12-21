import io

p = 'scripts/test-permitting-source-navigation-browser.mjs'
s = io.open(p, encoding='utf-8').read()

anchor = "throw Error('No AI allowed');}}}};`)"
proxy = ("throw Error('No AI allowed');}}}};"
         "base44.entities=new Proxy(base44.entities,{get:(t,k)=>t[k]||(typeof k==='string'?"
         "{filter:async()=>({items:[]}),get:async()=>null,list:async()=>[],create:async r=>({id:'noop',...r}),"
         "update:async()=>({}),updateMany:async()=>({updated:0}),delete:async()=>({})}:void 0)});`)")

assert s.count(anchor) == 1, f"count={s.count(anchor)}"
s = s.replace(anchor, proxy, 1)
io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('proxy wired')
