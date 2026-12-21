import assert from 'node:assert/strict';
import {mkdtemp,writeFile,symlink,copyFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const repoRoot=process.cwd().replace(/\\/g,'/');
const {chromium}=await import('/tmp/permitting-browser-check/node_modules/playwright/index.mjs');
const root=process.cwd(),scratch=await mkdtemp(path.join(tmpdir(),'permitting-draft-'));let vite,browser;const checks=[];
try {
 await symlink(path.join(root,'node_modules'),path.join(scratch,'node_modules'),'dir');
 const css=(await readdir(path.join(root,'dist/assets'))).find(n=>/^index-[^/]*\.css$/.test(n));await copyFile(path.join(root,'dist/assets',css),path.join(scratch,'styles.css'));
 await writeFile(path.join(scratch,'index.html'),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div><script type="module" src="/main.jsx"></script></body></html>');
 await writeFile(path.join(scratch,'api.js'),`const forbidden=()=>{window.fixture.forbidden++;throw Error('Forbidden mutation/provider/source call');};export const isRetryableFunction=()=>false;export const primeReadResponse=()=>{};export const requestGovernor={acquire:()=>{},release:()=>{}};export const base44={functions:{invoke:async(name,payload)=>{const fn=String(name&&name.name||name);if(fn==='verifySession')return{data:{success:true,user:{id:'fixture-staff',email:'fixture@example.test',role:'admin'}}};if(fn==='staffDataRead'){if(payload&&payload.id){const gm=base44.entities[payload.entity];return{item:gm&&gm.get?await gm.get(payload.id):null};}const serve=async(entity,query,opts)=>{const em=base44.entities[entity];if(!em||!em.filter)throw Error('No fixture for '+entity);const r=await em.filter(query||{},opts||{});return(r&&r.items)||[];};if(payload&&Array.isArray(payload.entities)){const out={},errs={};for(const e of payload.entities){try{out[e.entity]=await serve(e.entity,e.query,{sort:e.sort,limit:e.limit,skip:e.skip})}catch(err){errs[e.entity]={error:String(err&&err.message||err),status:500}}}return{entities:out,errors:errs};}if(payload&&payload.entity)return{items:await serve(payload.entity,payload.query,{sort:payload.sort,limit:payload.limit,skip:payload.skip})};return{items:[]};}if(fn==='staffEntityWrite'){const wm=base44.entities[payload.entity];if(wm&&wm[payload.op==='create'?'create':payload.op==='update'?'update':'create']){if(payload.op==='create')return{record:await wm.create(payload.data)};}throw Error('Write not mocked');}throw Error('Provider calls forbidden');}},integrations:{Core:{InvokeLLM:forbidden}},entities:{PermitLineItem:{create:forbidden},PermittingSourceDocument:{filter:forbidden},PermittingWorkflowDraft:{create:forbidden,update:forbidden,get:async(id)=>{window.fixture.gets.push(id);if(window.fixture.failGet)throw Error('Synthetic missing parent');if(window.fixture.slowGet)await new Promise(resolve=>setTimeout(resolve,250));const row=window.fixture.ancestors[id];if(!row)throw Error('Missing snapshot');return structuredClone(row);},filter:async(query,options)=>{window.fixture.reads++;window.fixture.requests.push({query,options});if(window.fixture.fail)throw Error('Synthetic failure');const start=Math.max(0,Number(options.skip)||0);if(window.fixture.failOlder&&start)throw Error('Synthetic older-page failure');if(window.fixture.slowOlder&&start)await new Promise(resolve=>setTimeout(resolve,350));const items=window.fixture.rows.slice(start,start+options.limit),end=start+items.length,has_more=end<window.fixture.rows.length;return {items,has_more,next_cursor:has_more?'draft-page-'+end:null};}}}};`);
 await writeFile(path.join(scratch,'main.jsx'),`import React from 'react';import {createRoot} from 'react-dom/client';import {AuthProvider} from '/@fs/${repoRoot}/src/components/auth/EmailGate.jsx';import Library from '/@fs/${repoRoot}/src/components/permitting/PermittingDraftLibrary.jsx';const snapshot={jurisdiction:{jurisdiction_id:'fixture',jurisdiction_name:'Example Municipality',state:'OH'},summary:'Synthetic saved proposal',steps:[{step_index:0,permit_type:'Confirm sign application',office:'Example office',office_type:'Zoning',action:'Confirm the source',basis:'staff_confirmation_needed',citations:[]}],gaps:[{description:'Missing fee evidence'}],rule_counts:{approved:0,pending:0}};window.fixture={reads:0,requests:[],fail:false,failOlder:false,slowOlder:false,rows:[{id:'oh',title:'Wall sign review',jurisdiction_name:'Example Municipality',state:'OH',snapshot,project_inputs:{signTypes:'Wall sign'},review_notes:'Confirm electrical office'},{id:'ky',title:'Kentucky monument',state:'KY',jurisdiction_name:'Example County',snapshot:{...snapshot,jurisdiction:{jurisdiction_id:'ky',jurisdiction_name:'Example County',state:'KY'}}},{id:'broken',title:'Incomplete fixture',snapshot:null}]};localStorage.setItem('sss_session_token','synthetic-session');createRoot(document.getElementById('root')).render(<AuthProvider><Library onClose={()=>{}}/></AuthProvider>);`);
 vite=await createServer({configFile:false,root:scratch,plugins:[react()],resolve:{alias:[{find:'@/api/base44Client',replacement:path.join(scratch,'api.js')},{find:'@',replacement:path.join(root,'src')}]},server:{host:'127.0.0.1',port:0,fs:{allow:[root,scratch]}},logLevel:'error'});await vite.listen();const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 for(const width of [320,390,1280]){
 const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());await page.goto(origin,{waitUntil:'networkidle'});
 await page.getByRole('heading',{name:'Wall sign review',exact:true}).waitFor();
 await page.getByLabel('Filter by state').selectOption('KY');assert.equal(await page.locator('article').count(),1);await page.getByRole('heading',{name:'Kentucky monument'}).waitFor();
 await page.getByLabel('Filter by state').selectOption('all');await page.getByLabel('Search saved plans').fill('electrical');assert.equal(await page.locator('article').count(),1);
 await page.getByRole('button',{name:'Open plan',exact:true}).click();await page.getByText('Synthetic saved proposal',{exact:true}).waitFor();assert.equal(await page.getByLabel('Notes / questions to answer').inputValue(),'Confirm electrical office');assert.ok(await page.getByRole('button',{name:'Plan saved',exact:true}).isDisabled());assert.equal(await page.getByRole('button',{name:/Create .*Permit Line/}).count(),0);
 await page.getByLabel('Close').click();await page.getByLabel('Search saved plans').fill('no-match');await page.getByText('No plans match.',{exact:true}).waitFor();
 await page.getByLabel('Search saved plans').fill('');await page.evaluate(()=>window.fixture.fail=true);await page.getByRole('button',{name:'Refresh'}).click();await page.getByRole('alert').waitFor();assert.equal(await page.locator('article').count(),0);
 await page.evaluate(()=>{window.fixture.fail=false;window.fixture.rows=[];});await page.getByRole('button',{name:'Refresh'}).click();await page.getByRole('heading',{name:'No saved plans yet'}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 // Replace only synthetic fixtures: no app records or external APIs are written.
 await page.evaluate(()=>{
   const snapshot={jurisdiction:{jurisdiction_id:'older-fixture',jurisdiction_name:'Older Example',state:'OH'},summary:'Older saved proposal',steps:[],gaps:[],rule_counts:{approved:0,pending:0}};
   window.fixture.rows=Array.from({length:205},(_,index)=>({id:'draft-'+index,title:index===204?'Oldest electrical review':'Saved draft '+index,state:index===204?'OH':'KY',snapshot,review_notes:index===204?'Keep the earlier review notes':''}));
   window.fixture.requests=[];
 });await page.getByRole('button',{name:'Refresh'}).click();
 await page.getByText('Showing 100 of 100 loaded plans',{exact:false}).waitFor();
 assert.equal(await page.locator('article').count(),100);
 await page.getByLabel('Search saved plans').fill('Oldest electrical');
 await page.getByText('No plans match.',{exact:true}).waitFor();
 await page.evaluate(()=>window.fixture.failOlder=true);await page.getByRole('button',{name:'Load older plans',exact:true}).click();
 await page.getByRole('alert').filter({hasText:/what's already shown still works/}).waitFor();
 await page.getByLabel('Search saved plans').fill('');assert.equal(await page.locator('article').count(),100);
 await page.evaluate(()=>{window.fixture.failOlder=false;window.fixture.slowOlder=true;});
 await page.getByRole('button',{name:'Try again',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Loading older plans'}).waitFor();assert.equal(await page.locator('article').count(),100);
 assert.ok(await page.getByRole('button',{name:'Refresh',exact:true}).isDisabled());
 await page.getByText('Showing 200 of 200 loaded plans',{exact:false}).waitFor();
 await page.getByLabel('Search saved plans').fill('Oldest electrical');await page.getByLabel('Filter by state').selectOption('OH');
 await page.getByRole('button',{name:'Load older plans',exact:true}).click();
 await page.getByRole('heading',{name:'Oldest electrical review',exact:true}).waitFor();
 await page.getByText('Showing 1 of 205 loaded plans',{exact:false}).waitFor();
 await page.getByText(/That's all of them/,{exact:false}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Load older plans',exact:true}).count(),0);
 await page.getByRole('button',{name:'Open plan',exact:true}).click();
 await page.getByText('Older saved proposal',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('Notes / questions to answer').inputValue(),'Keep the earlier review notes');
 assert.equal(await page.getByRole('button',{name:/Create .*Permit Line/}).count(),0);
 await page.getByLabel('Close').click();
 const requests=await page.evaluate(()=>window.fixture.requests.filter(request=>Object.keys(request.query).length===0));
 assert.deepEqual(requests,[{query:{},options:{sort:'-created_date',limit:100,skip:0}},{query:{},options:{sort:'-created_date',limit:100,skip:100}},{query:{},options:{sort:'-created_date',limit:100,skip:100}},{query:{},options:{sort:'-created_date',limit:100,skip:200}}]);
 await page.getByLabel('Search saved plans').fill('');await page.getByLabel('Filter by state').selectOption('all');
 await page.getByText('Showing 205 of 205 loaded plans',{exact:false}).waitFor();
 assert.equal(await page.locator('article').count(),205);assert.equal(await page.locator('article h3').evaluateAll(nodes=>new Set(nodes.map(node=>node.textContent)).size),205);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 checks.push({width,passed:true,checks:'library filters, saved snapshot/notes, no job action, load failure/retry, empty states; 205 plans across 3 skip-window pages, older failure preserves rows, retry uses same cursor, loading state, filter/search older records, reopen oldest snapshot, no duplicate cards, end of browse, no overflow'});console.log('PASS draft library '+width);await page.close();
 }
 await writeFile(path.join(root,'docs/permitting-draft-library-pagination-browser-2026-10-17.json'),JSON.stringify({mode:'actual designer and pipeline; synthetic API/AI/evidence; production CSS; external requests blocked; not production acceptance',checks},null,2)+'\n');
}finally{await browser?.close();await vite?.close();await rm(scratch,{recursive:true,force:true});}
