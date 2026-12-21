"""Generic permitting-harness gateway patcher.

Transforms a pre-migration browser harness:
1. Replaces the blanket-throw functions.invoke mock with the staffDataRead /
   staffEntityWrite / verifySession gateway layer that delegates to the
   harness's existing entities mocks, keeping the original throw as the
   fallback for unmocked provider calls.
2. Adds the AuthProvider import/wrap + sss_session_token seed to main.jsx.

Usage: python .audit-work/gateway-patch.py <suite-file> [--invoke-head "functions:{invoke:async("]
The script locates `functions:{invoke:async()=>{throw Error('<msg>');}}` (any msg)
and rewrites it. Idempotent: skips files already containing verifySession.
"""
import io, re, sys

GATEWAY_BODY = (
    "if(fn==='verifySession')return{data:{success:true,user:{id:'fixture-staff',email:'fixture@example.test',role:'admin'}}};"
    "if(fn==='staffDataRead'){"
    "if(payload&&payload.id){const gm=base44.entities[payload.entity];return{item:gm&&gm.get?await gm.get(payload.id):null};}"
    "const serve=async(entity,query,opts)=>{const em=base44.entities[entity];if(!em||!em.filter)throw Error('No fixture for '+entity);const r=await em.filter(query||{},opts||{});return(r&&r.items)||[];};"
    "if(payload&&Array.isArray(payload.entities)){const out={},errs={};for(const e of payload.entities){try{out[e.entity]=await serve(e.entity,e.query,{sort:e.sort,limit:e.limit,skip:e.skip})}catch(err){errs[e.entity]={error:String(err&&err.message||err),status:500}}}return{entities:out,errors:errs};}"
    "if(payload&&payload.entity)return{items:await serve(payload.entity,payload.query,{sort:payload.sort,limit:payload.limit,skip:payload.skip})};"
    "return{items:[]};}"
    "if(fn==='staffEntityWrite'){const wm=base44.entities[payload.entity];"
    "if(wm&&wm[payload.op==='create'?'create':payload.op==='update'?'update':'create'])"
    "{if(payload.op==='create')return{record:await wm.create(payload.data)};}"
    "throw Error('Write not mocked');}"
)

GATEWAY = (
    "functions:{invoke:async(name,payload)=>{const fn=String(name&&name.name||name);"
    + GATEWAY_BODY
)

def patch(path):
    s = io.open(path, encoding='utf-8').read()
    if 'verifySession' in s:
        print('SKIP (already gateway-wired): ' + path)
        return False
    original = s

    # 1a. blanket-throw mock: `functions:{invoke:async()=>{throw Error('...');}}`
    m = re.search(r"functions:\{invoke:async\(\)=>\{throw Error\('([^']*)'\);\}\}", s)
    if m:
        msg = m.group(1)
        replacement = GATEWAY + "throw Error('" + msg + "');}}"
        s = s[:m.start()] + replacement + s[m.end():]
        print('ok invoke-mock blanket (fallback: ' + msg[:50] + ')')
    else:
        # 1b. shared forbidden stub: `functions:{invoke:forbidden`
        m = re.search(r"functions:\{invoke:forbidden\}", s)
        if m:
            replacement = GATEWAY + "throw Error('Provider calls forbidden');}}"
            s = s[:m.start()] + replacement + s[m.end():]
            print('ok invoke-mock forbidden-stub')
        else:
            # 1c. bespoke mock: inject the gateway layer right after the invoke opening brace,
            #     falling through to the existing per-function logic for everything else.
            #     The payload parameter name varies across harnesses — detect it.
            m = re.search(r"functions:\{invoke:async\((\w+)?,?(\w+)?\)=>\{", s)
            if not m:
                print('MISS invoke-mock: ' + path)
                return False
            first = m.group(1) or 'name'
            second = m.group(2)
            normalizer = ("const fn=String(" + first + "&&" + first + ".name||" + first + ");"
                          "const payload=" + (second if second else "undefined") + ";")
            inject = normalizer + GATEWAY_BODY
            s = s[:m.end()] + inject + s[m.end():]
            print('ok invoke-mock injected bespoke (params: ' + str(first) + ',' + str(second) + ')')

    # 2. AuthProvider import — insert after the first react-dom/client import line inside the main.jsx template
    if 'AuthProvider' not in s:
        imp = re.search(r"(import \{createRoot\} from 'react-dom/client';)", s)
        if imp:
            s = s[:imp.end()] + "import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';" + s[imp.end():]
            print('ok AuthProvider import')
        else:
            print('MISS createRoot import: ' + path)

    # 3. token seed before render + wrap the render — handle the common render shapes generically:
    #    createRoot(document.getElementById('root')).render(<X .../>);
    rm = re.search(r"createRoot\(document\.getElementById\('root'\)\)\.render\(([\s\S]*?)\);`", s)
    if rm:
        inner = rm.group(1)
        wrapped = "localStorage.setItem('sss_session_token','synthetic-session');\n createRoot(document.getElementById('root')).render(<AuthProvider>" + inner + "</AuthProvider>);`"
        s = s[:rm.start()] + wrapped + s[rm.end():]
        print('ok render wrap + token')
    else:
        print('MISS render shape: ' + path)

    if s == original:
        print('NO CHANGES: ' + path)
        return False
    io.open(path, 'w', encoding='utf-8', newline='').write(s)
    print('WRITTEN ' + path)
    return True

if __name__ == '__main__':
    for path in sys.argv[1:]:
        patch(path)
