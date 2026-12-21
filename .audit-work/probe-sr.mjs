import {mkdtemp,writeFile,symlink,copyFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
const root=process.cwd();
// reuse the harness but instrument: read the harness file, inject console capture into the check scaffolding? simpler — run the harness file directly with a patched page console listener is not trivial. Instead: replicate minimal boot.
const src=fs.readFileSync('scripts/test-permitting-source-review-browser.mjs','utf8');
// extract and eval the vite/mock setup by running the harness with a probe hook is complex — fallback: patch a copy.
let copy=src.replace("page.on('pageerror',e=>errors.push(e.message));","page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE:',m.text().slice(0,200))});page.on('pageerror',e=>console.log('PAGEERR:',String(e).slice(0,300)));");
// after goto, dump the DOM state
copy=copy.replace("await page.getByRole('button',{name:'Needs attention (7)',exact:true}).waitFor();",`await new Promise(r=>setTimeout(r,4000));
  const dom=await page.evaluate(()=>document.body.innerHTML.length);
  const text=await page.evaluate(()=>document.body.innerText.slice(0,400));
  const invokes=await page.evaluate(()=>window.fixture.queries.length);
  console.log('DOM len',dom,'queries',invokes,'TEXT:',JSON.stringify(text));
  throw new Error('probe stop');`);
fs.writeFileSync('.audit-work/probe-sr-run.mjs',copy);
console.log('probe written');
