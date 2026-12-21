import {execFile} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
const suites=process.argv.slice(2);
const results=[];
for(const suite of suites){
  const started=Date.now();
  const r=await new Promise(resolve=>{
    const t=setTimeout(()=>resolve({ok:false,err:'SWEEP-TIMEOUT'}),150000);
    execFile('node',['scripts/'+suite],{timeout:140000},(err,stdout,stderr)=>{
      clearTimeout(t);
      const out=(stdout||'')+(stderr||'');
      const tail=out.trim().split('\n').slice(-2).join(' | ').slice(0,180);
      const failLine=(out.match(/at [^\n]*scripts[\/][^\n]*?(:\d+:\d+)/)||[])[0]||'';
      resolve({ok:!err,err:err?String(err.message||'').slice(0,120):undefined,tail,failLine,at:(out.match(/Timeout \d+ms exceeded/)||[])[0]});
    });
  });
  results.push({suite,ms:Date.now()-started,...r});
  console.log((r.ok?'PASS':'FAIL'),suite,r.ok?'':(r.err||'').slice(0,80),r.failLine||'');
  await writeFile('.audit-work/sweep-lane-'+(process.env.LANE||'x')+'.json',JSON.stringify(results,null,2));
}
