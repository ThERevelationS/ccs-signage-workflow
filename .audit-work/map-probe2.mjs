// Actual map component and loader; simulated Google SDK, no real provider requests.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,symlink,copyFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const repoRoot=process.cwd().replace(/\\/g,'/');
const {chromium}=await import(process.env.PERMITTING_PLAYWRIGHT_PATH || '/tmp/permitting-browser-check/node_modules/playwright/index.mjs');
const root=process.cwd(),scratch=await mkdtemp(path.join(tmpdir(),'permitting-map-browser-'));let vite,browser;const checks=[];
const sdk=`
(()=>{
const f=window.fixture;
class Map {constructor(node,options){f.options=options;f.canvasHeight=node.getBoundingClientRect().height;f.listeners={};this.data={forEach:()=>{},remove:()=>{},addGeoJson:feature=>f.outlines.push(feature),setStyle:style=>f.style=style};}panTo(p){f.pans.push(p);}setZoom(z){f.zoom=z;}addListener(name,cb){f.listeners[name]=cb;return {remove:()=>{delete f.listeners[name];}};}}
class Marker {constructor(options){f.marker=options.position;f.markerVisible=true;}setPosition(p){f.marker=p;}setTitle(t){f.markerTitle=t;}setMap(map){f.markerVisible=Boolean(map);}}
class Polyline {constructor(){this.path=[];this.path.clear=()=>this.path.splice(0);f.path=this.path;}getPath(){return this.path;}setMap(){}}
const layer=name=>class {setMap(map){f.layers[name]=Boolean(map);}};
window.google={maps:{Map,Marker,Polyline,TrafficLayer:layer('traffic'),TransitLayer:layer('transit'),BicyclingLayer:layer('bicycle'),geometry:{spherical:{computeLength:path=>path.length*10}},event:{trigger:()=>{},clearInstanceListeners:()=>{}}}};
// The route supplies the callback from this attempt's script URL.
})();
`;
try{
 await symlink(path.join(root,'node_modules'),path.join(scratch,'node_modules'),'dir');
 const css=(await readdir(path.join(root,'dist/assets'))).find(n=>n.endsWith('.css'));await copyFile(path.join(root,'dist/assets',css),path.join(scratch,'styles.css'));
 await writeFile(path.join(scratch,'index.html'),'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div><script type="module" src="/main.jsx"></script></body></html>');
 await writeFile(path.join(scratch,'api.js'),`export const isRetryableFunction=()=>false;export const primeReadResponse=()=>{};export const requestGovernor={acquire:()=>{},release:()=>{}};export const base44={functions:{invoke:async(name,body)=>{const f=window.fixture;f.calls.push({name,body});if(f.bad){f.bad=false;throw Error('fixture failure');}return new Promise(resolve=>{f.release=()=>resolve({data:{apiKey:'fixture-key'}});});}}};`);
 await writeFile(path.join(scratch,'auth.js'),`export const getSessionToken=()=>'fixture-session';export const getSessionUser=()=>({id:'fixture',email:'fixture@example.test',role:'admin'});export const getStoredAdminSettingsCapability=()=>true;export const useAuth=()=>({sessionToken:'fixture-session'});`);
 await writeFile(path.join(scratch,'main.jsx'),`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Map from '/@fs/${repoRoot}/src/components/permitting/GoogleMapView.jsx';window.fixture={bad:new URLSearchParams(location.search).has('fail'),calls:[],pans:[],layers:{},outlines:[]};function App(){const [position,setPosition]=useState(null);return <><button onClick={()=>setPosition({lat:39.34,lng:-84.32})}>Set address</button><Map position={position} markerTitle="Example address" boundaries={[{type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:[[[-84,39],[-84.01,39]]]}}]}/></>}createRoot(document.getElementById('root')).render(<App/>);`);
 vite=await createServer({configFile:false,root:scratch,plugins:[react()],resolve:{alias:[{find:'@/api/base44Client',replacement:path.join(scratch,'api.js')},{find:'@/components/auth/EmailGate',replacement:path.join(scratch,'auth.js')},{find:'@',replacement:path.join(root,'src')}]},server:{host:'127.0.0.1',port:0,fs:{allow:[root,scratch]}},logLevel:'error'});await vite.listen();const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 async function check(name,width,run,query=''){const page=await browser.newPage({viewport:{width,height:900}}),errors=[],outside=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith('https://maps.googleapis.com/maps/api/js?')){assert.equal(new URL(url).searchParams.get('libraries'),'geometry');const callback=new URL(url).searchParams.get('callback');assert.match(callback,/^permittingMapsReady_[a-f0-9]+$/);return route.fulfill({contentType:'text/javascript',body:sdk+'\nwindow['+JSON.stringify(callback)+']();'});}if(url.startsWith('https://maps.google.com/maps?'))return route.fulfill({contentType:'text/html',body:'<p>Unconfirmed provider preview fixture</p>'});if(url.startsWith('http')&&!url.startsWith(origin)){outside.push(url);return route.abort();}return route.continue();});try{await page.goto(origin+query,{waitUntil:'networkidle'});await run(page);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);checks.push({name,width,passed:true});console.log('PASS '+name+' '+width);}finally{await page.close();}}
 const page=await browser.newPage({viewport:{width:390,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push('console:'+m.text().slice(0,160));});
 await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith('https://maps.googleapis.com/maps/api/js?')){const callback=new URL(url).searchParams.get('callback');console.log('MAPS SCRIPT cb='+callback);return route.fulfill({contentType:'text/javascript',body:sdk+';window['+JSON.stringify(callback)+']();'});}if(url.startsWith('http')&&!url.startsWith(origin))return route.abort();return route.continue();});
 await page.goto(origin,{waitUntil:'networkidle'});
 console.log('after goto release='+await page.evaluate(()=>Boolean(window.fixture.release)));
 await page.getByRole('button',{name:'Set address',exact:true}).click();
 await page.evaluate(()=>window.fixture.release());
 await new Promise(r=>setTimeout(r,2500));
 const state=await page.evaluate(()=>({options:Boolean(window.fixture.options),ready:document.querySelector('[aria-label="Interactive map"]')!==null,backBtn:Array.from(document.querySelectorAll('button')).map(b=>b.textContent).slice(0,6)}));
 console.log('STATE '+JSON.stringify(state));
 console.log('ERRORS '+JSON.stringify(errors.slice(0,4)));
 await writeFile(path.join(root,'docs/permitting-map-browser-verification-2026-10-14.json'),JSON.stringify({tested_at:new Date().toISOString(),mode:'isolated Chromium, actual React map and loader, production CSS, simulated Google SDK; live API configuration and imagery not verified',production_writes:0,checks},null,2)+'\n');console.log(checks.length+' map Chromium checks passed');
}finally{await browser?.close();await vite?.close();await rm(scratch,{recursive:true,force:true});}
