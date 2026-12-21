"""Stage 1 repair for test-permitting-selector-scan-browser.mjs.

Harness plumbing:
1. The dialog reads repository jurisdictions through the staffEntities gateway
   (loadAllEntityRows positional paging), so the mock invoke must serve
   staffDataRead in both batch and single shapes, and the JurisdictionProfile
   fixture entity needs a filter that returns the rows.
2. The dialog calls resolvePermittingAddressV3 — the mock's resolve branch is
   still named findLocalityByAddress.
3. Scan chrome now lives behind the Advanced view toggle — seed it on.
"""
import io

p = 'scripts/test-permitting-selector-scan-browser.mjs'
s = io.open(p, encoding='utf-8').read()
fails = []

def pin(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        fails.append((old[:70], n))
        return
    s = s.replace(old, new)

# 1. profile fixture entity gains the filter the gateway serve path needs
pin("JurisdictionProfile:{list:async()=>window.fixture.profiles,get:async id=>window.fixture.profiles.find(p=>p.id===id),create:",
    "JurisdictionProfile:{filter:async()=>({items:window.fixture.profiles}),list:async()=>window.fixture.profiles,get:async id=>window.fixture.profiles.find(p=>p.id===id),create:")

# 2. gateway read/write boilerplate ahead of the scan-action logic
pin("functions:{invoke:async(name,body)=>{const f=window.fixture;if(name==='getAddressResearchCollections'",
    "functions:{invoke:async(name,body)=>{const f=window.fixture;const fn=String(name&&name.name||name);if(fn==='verifySession')return{data:{success:true,user:{id:'fixture-staff',email:'fixture@example.test',role:'admin'}}};if(fn==='staffDataRead'){if(body&&body.id){const gm=base44.entities[body.entity];return{item:gm&&gm.get?await gm.get(body.id):null};}const serve=async(entity,query,opts)=>{const em=base44.entities[entity];if(!em||!em.filter)throw Error('No fixture for '+entity);const r=await em.filter(query||{},opts||{});return Array.isArray(r)?r:(r&&r.items)||[];};if(body&&Array.isArray(body.entities)){const out={},errs={};for(const e of body.entities){try{out[e.entity]=await serve(e.entity,e.query,{sort:e.sort,limit:e.limit,skip:e.skip})}catch(err){errs[e.entity]={error:String(err&&err.message||err),status:500}}}return{entities:out,errors:errs};}if(body&&body.entity)return{items:await serve(body.entity,body.query,{sort:body.sort,limit:body.limit,skip:body.skip})};return{items:[]};}if(fn==='staffEntityWrite'){throw Error('Write not mocked');}if(name==='getAddressResearchCollections'")

# 3. the resolver branch answers the current function name too
pin("else if(name==='findLocalityByAddress')",
    "else if(name==='findLocalityByAddress'||name==='resolvePermittingAddress'||name==='resolvePermittingAddressV2'||name==='resolvePermittingAddressV3')")

# 4. scan chrome lives behind the Advanced view toggle — seed it on for every page
pin("window.fixture={mode,reader:mode==='reader',",
    "try{localStorage.setItem('permitting_advanced_view','1');}catch{}window.fixture={mode,reader:mode==='reader',")

# 5. dialog heading pin
pin("await page.getByRole('heading',{name:'Choose your jurisdiction'}).waitFor();",
    "await page.getByRole('heading',{name:'Which office issues permits here?'}).waitFor();")

# 6. the resolve button rename — every occurrence
n = s.count("{name:'Find my jurisdiction',exact:true}")
if n < 1:
    fails.append(('Find my jurisdiction', n))
else:
    s = s.replace("{name:'Find my jurisdiction',exact:true}", "{name:'Find my office',exact:true}")

if fails:
    print('MISSED PINS:')
    for frag, n in fails:
        print(f'  count={n} :: {frag}')
    raise SystemExit(1)

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('stage 1 landed')
