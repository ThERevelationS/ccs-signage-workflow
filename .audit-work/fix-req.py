"""requirements harness: gateway conversion + auth wrap."""
import io, sys

PATH = 'scripts/test-permitting-requirements-browser.mjs'
src = io.open(PATH, encoding='utf-8').read()

# --- 1. rewrite the api.js mock to the gateway shape, keeping the fixture entity ---
OLD_MOCK = "export const isRetryableFunction=()=>false;export const primeReadResponse=()=>{};export const requestGovernor={acquire:()=>{},release:()=>{}};export const base44={entities:{PermittingRule:{filter:async query=>{window.fixture.queries.push(query);if(window.fixture.fail)throw Error('Synthetic error');return {items:window.fixture.empty?[]:window.fixture.rules};}}}};"

NEW_MOCK = "export const isRetryableFunction=()=>false;export const primeReadResponse=()=>{};export const requestGovernor={acquire:()=>{},release:()=>{}};export const base44={functions:{invoke:async(name,payload)=>{const fn=String(name&&name.name||name);if(fn==='verifySession')return{data:{success:true,user:{id:'fixture-staff',email:'fixture@example.test',role:'admin'}}};if(fn==='staffDataRead'){if(payload&&payload.id){const gm=base44.entities[payload.entity];return{item:gm&&gm.get?await gm.get(payload.id):null};}const serve=async(entity,query,opts)=>{const em=base44.entities[entity];if(!em||!em.filter)throw Error('No fixture for '+entity);const r=await em.filter(query||{},opts||{});return(r&&r.items)||[];};if(payload&&Array.isArray(payload.entities)){const out={},errs={};for(const e of payload.entities){try{out[e.entity]=await serve(e.entity,e.query,{sort:e.sort,limit:e.limit,skip:e.skip})}catch(err){errs[e.entity]={error:String(err&&err.message||err),status:500}}}return{entities:out,errors:errs};}if(payload&&payload.entity)return{items:await serve(payload.entity,payload.query,{sort:payload.sort,limit:payload.limit,skip:payload.skip})};return{items:[]};}throw Error('Provider calls forbidden');}},integrations:{Core:{InvokeLLM:async()=>{throw Error('Provider calls forbidden');}}},entities:{PermittingRule:{filter:async query=>{window.fixture.queries.push(query);if(window.fixture.fail)throw Error('Synthetic error');return {items:window.fixture.empty?[]:window.fixture.rules};}}}};"

if OLD_MOCK not in src:
    print('MOCK PIN MISSING')
    sys.exit(1)
src = src.replace(OLD_MOCK, NEW_MOCK)
print('mock converted')

# --- 2. auth import in the render template ---
old_imp = "import React from 'react';import {createRoot} from 'react-dom/client';import Panel from"
new_imp = "import React from 'react';import {createRoot} from 'react-dom/client';import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';import Panel from"
if old_imp not in src:
    print('IMPORT PIN MISSING')
    sys.exit(1)
src = src.replace(old_imp, new_imp)
print('auth import added')

# --- 3. session seed + AuthProvider wrap ---
old_render = "createRoot(document.getElementById('root')).render(<Panel jurisdictionId=\"fixture-only\" onDocuments={()=>window.fixture.nav++}/>);"
new_render = "localStorage.setItem('sss_session_token','synthetic-session');createRoot(document.getElementById('root')).render(<AuthProvider><Panel jurisdictionId=\"fixture-only\" onDocuments={()=>window.fixture.nav++}/></AuthProvider>);"
if old_render not in src:
    print('RENDER PIN MISSING')
    sys.exit(1)
src = src.replace(old_render, new_render)
print('render converted')

io.open(PATH, 'w', encoding='utf-8', newline='').write(src)
print('done')
