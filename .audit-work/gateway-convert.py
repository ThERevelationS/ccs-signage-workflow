"""Generic pre-gateway harness converter.

1. Injects the functions.invoke gateway wrapper (staffDataRead point/batch/single
   serving + verifySession + forbidden writes) ahead of the harness's existing
   entity fixtures — the fixtures themselves stay byte-identical.
2. Adds the AuthProvider import to the render template.
3. Seeds the synthetic session and wraps the render in AuthProvider.

Usage: python gateway-convert.py <suite-file> <render-open-pin> <render-close-pin>
where the render pins bracket the JSX being rendered, e.g.
  'render(<Panel' ... '/>);'  →  'render(<AuthProvider><Panel' ... '/></AuthProvider>);'
"""
import io, sys

GATEWAY = "export const base44={functions:{invoke:async(name,payload)=>{const fn=String(name&&name.name||name);if(fn==='verifySession')return{data:{success:true,user:{id:'fixture-staff',email:'fixture@example.test',role:'admin'}}};if(fn==='staffDataRead'){if(payload&&payload.id){const gm=base44.entities[payload.entity];return{item:gm&&gm.get?await gm.get(payload.id):null};}const serve=async(entity,query,opts)=>{const em=base44.entities[entity];if(!em||!em.filter)throw Error('No fixture for '+entity);const r=await em.filter(query||{},opts||{});return(r&&r.items)||[];};if(payload&&Array.isArray(payload.entities)){const out={},errs={};for(const e of payload.entities){try{out[e.entity]=await serve(e.entity,e.query,{sort:e.sort,limit:e.limit,skip:e.skip})}catch(err){errs[e.entity]={error:String(err&&err.message||err),status:500}}}return{entities:out,errors:errs};}if(payload&&payload.entity)return{items:await serve(payload.entity,payload.query,{sort:payload.sort,limit:payload.limit,skip:payload.skip})};return{items:[]};}if(fn==='staffEntityWrite'){const wm=base44.entities[payload.entity];if(wm&&wm[payload.op==='create'?'create':payload.op==='update'?'update':'create']){if(payload.op==='create')return{record:await wm.create(payload.data)};}throw Error('Write not mocked');}throw Error('Provider calls forbidden');}},integrations:{Core:{InvokeLLM:async()=>{throw Error('Provider calls forbidden');}}},entities:"

def convert(path, render_open, render_close, entity_anchor="export const base44={entities:"):
    src = io.open(path, encoding='utf-8').read()
    if 'staffDataRead' in src:
        print(path, 'already gateway-shaped — skipping mock injection')
    else:
        if entity_anchor not in src:
            print(path, 'ENTITY ANCHOR MISSING'); return False
        src = src.replace(entity_anchor, GATEWAY, 1)
        print(path, 'gateway injected')

    imp_anchor = "import {createRoot} from 'react-dom/client';"
    auth_imp = imp_anchor + "import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';"
    if 'AuthProvider' in src:
        print(path, 'auth import already present')
    elif imp_anchor in src:
        src = src.replace(imp_anchor, auth_imp, 1)
        print(path, 'auth import added')
    else:
        print(path, 'IMPORT ANCHOR MISSING'); return False

    if '<AuthProvider>' in src:
        print(path, 'render already wrapped')
    else:
        if render_open not in src or render_close not in src:
            print(path, 'RENDER PINS MISSING'); return False
        # render_open must pin the full createRoot(...).render(<X chain opening so the
        # session seed lands before createRoot — pinning at render(< alone splices the
        # seed into the middle of the method chain and kills the bootstrap.
        converted_open = "localStorage.setItem('sss_session_token','synthetic-session');" + render_open.replace('render(<', 'render(<AuthProvider><', 1)
        src = src.replace(render_open, converted_open, 1)
        src = src.replace(render_close, render_close.replace('/>);', '/></AuthProvider>);', 1), 1)
        print(path, 'render wrapped')

    io.open(path, 'w', encoding='utf-8', newline='').write(src)
    return True

if __name__ == '__main__':
    ok = convert(sys.argv[1], sys.argv[2], sys.argv[3])
    sys.exit(0 if ok else 1)
