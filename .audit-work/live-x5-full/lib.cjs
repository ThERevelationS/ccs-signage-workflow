const fs=require('node:fs'),path=require('node:path'),{chromium}=require(path.join(process.env.APPDATA,'npm/node_modules/playwright'));
const token=()=>{for(const c of ['.audit-work/session-token.txt','../session-token.txt','../../session-token.txt']){try{return fs.readFileSync(c,'utf8').trim()}catch{}}throw Error('session token not found')};
const EST='6b1915b53b1155b450cda9d0';
const BLOCK=/gmail|send|deliver|email|notify|notification|estimatorDesignAction|recordEstimateQuote/i;
async function open(opts={}){for(let a=1;;a++){try{return await openOnce(opts)}catch(e){console.error('open attempt',a,e.message.slice(0,90));if(a>=3)throw e;await new Promise(r=>setTimeout(r,60000))}}}
async function openOnce({allowAI=false,mode='guided',est=EST}={}){
  const browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(30000);
  const log=[];let reads=0,r429=0;page.on('response',res=>{if(res.url().includes('/functions/')){reads++;if(res.status()===429)r429++}});page.stats=()=>({calls:reads,r429});
  await page.addInitScript(([v,m])=>{localStorage.setItem('sss_session_token',v);localStorage.setItem('sss_workspace_prefs',JSON.stringify({estimator:{mode:m}}))},[token(),mode]);
  await page.route('**/functions/*',async r=>{const fn=r.request().url().split('/functions/')[1].split('?')[0];let body={};try{body=r.request().postDataJSON()||{}}catch{}
    const entry={fn,op:body.op,entity:body.entity,action:body.action,module_key:body.module_key,input:fn==='estimatorDesignAction'?body.input:undefined,at:Date.now()};
    const blocked=BLOCK.test(fn)&&!(allowAI&&fn==='estimatorDesignAction');entry.blocked=blocked;log.push(entry);
    if(blocked)return r.abort();return r.continue()});
  await page.goto(`https://ccshub.app/EstimateDetail?id=${est}`,{waitUntil:'domcontentloaded',timeout:60000}).catch(async e=>{await browser.close();throw e});
  const pp=page.getByRole('button',{name:/Products & Parts/}).first();await pp.waitFor({timeout:90000}).catch(async e=>{const err=e;await page.screenshot({path:'.audit-work/live-x5-full/loadfail.png'});const codes={};for(const c of log)codes[c.fn]=(codes[c.fn]||0)+1;await browser.close();throw Error('load failed '+JSON.stringify(page.stats())+' '+((await page.locator('body').innerText()).slice(0,300).replace(/\s+/g,' ')))});await pp.click();await page.waitForTimeout(3000);await page.addStyleTag({content:'div.fixed.right-3.z-50{display:none!important}'});
  return {browser,page,log};
}
const writes=log=>log.filter(c=>c.fn!=='staffDataRead'&&!/^(verifySession|appBootstrap|timeClockActionV2|workspacePrefsAction|opportunityWorkspaceAction)$/.test(c.fn));
const shot=(page,name)=>page.screenshot({path:`.audit-work/live-x5-full/${name}.png`,fullPage:true});
module.exports={open,writes,shot,EST};
