import assert from 'node:assert/strict';
import { officeAction } from '../base44/shared/permitOfficeEvents.mjs';
import { fleetAction, inputHash } from '../base44/shared/permitOfficeFleet.mjs';
import { withCorrections, recordedLocality, directory, visibility, search, officeKey } from '../src/components/permitting/officeDirectory.mjs';
const user={email:"staff@example.org",company_id:"one"};
const loc={id:"l",state:"OH",name:"Village",offices:[{name:"Electrical inspection office",id:"p"},{id:"j",name:"Village Hall"}]};
const project_id="job";
const entries=[];
const db={PermitLocality:{get:async()=>loc},WorkOrder:{get:async id=>({id})},
  PermitOfficeEvent:{create:async e=>{const event={...e,id:String(entries.length),updated_date:"u0",created_date:new Date().toISOString()};entries.push(event);return event;},
    get:async id=>entries.at(Number(id)),filter:async(q,s,n,i=0)=>entries.slice(i,i+n),
    updateMany:async(query,patch)=>{let updated=0;for(const row of entries){
      if(!Object.entries(query).every(([k,v])=>row[k]===v))continue;
      Object.assign(row,JSON.parse(JSON.stringify(patch.$set)));row.updated_date="u"+Math.random();updated++;}
      return{updated};}}};
const action=(input,who=user)=>officeAction(db,who,{locality_id:loc.id,project_id,...input});
const list=async(who,ctx)=> (await action({action:"list",...ctx},who)).events;
const hide={action:"hide",subject:"test",scope:"project",audience:"personal",reason:"Unneeded",actor:"imposter",company_id:"two"};
await assert.rejects(action({...hide,reason:"  "}));
await assert.rejects(action({...hide,project_id:""}));
await assert.rejects(action({...hide,scope:"team"}));
await assert.rejects(action(hide,{...user,company_id:null}));
await assert.rejects(action(hide,{...user,role:"kiosk"}));
assert.deepEqual(await list({...user,company_unassigned:true}),[]);
const {event}=await action(hide);
assert.equal(event.actor,user.email);
const other={...user,email:"other@example.org"};
assert.equal((await list(other)).length,0);
assert.equal((await list(user,{project_id:"other"})).length,0);
await assert.rejects(action({action:"restore",target_id:event.id},other));
const shared=await action({...hide,scope:"global",audience:"shared"});
assert.equal((await list(other)).length,1);
assert.equal((await list({...user,company_id:"two"})).length,0);
assert.equal(visibility(await list(user),"l",project_id).get("test").length,2);
await action({action:"restore",target_id:shared.event.id},other);
assert.equal(visibility(await list(user),"l",project_id).get("test").length,1);
const lead={action:"lead",scope:"project",subject:"lead:1",details:{role:"electrical_inspection",name:"Alex",source:"Possible lead",authority_verification_status:"staff_verified"}};
await action(lead);
await assert.rejects(action({...lead,details:{...lead.details,name:""}}));
assert(!entries.at(-1).details.authority_verification_status);
const catalogs=[{...loc,id:"y",offices:[{id:"i",name:"Inspection Bureau Inc",authority_roles:["electrical_inspection"]}]},{...loc,state:"KY",id:"z",offices:[{name:"IBI"}]}];
const records=directory(catalogs,loc,await list(user),project_id);
assert.equal(records.at(-1).name,"Alex");
assert.deepEqual(records.at(-1).matchedRoles,[]);
assert.equal(search(records,loc,"electrical_inspection","ibi",false,new Map(),false).length,1);

// Fleet handoff display contract: outcomes are written by the fleet function
// (admin-only), never injectable through the staff lead path — staff-submitted
// fleet keys must be stripped at write time.
const fleetOutcome={status:"confirmed_listing",summary:"Name found on lake.gov; claimed phone confirmed.",evidence:[{kind:"phone_near_name",value:"(513) 555-1212",url:"https://lake.gov/zoning"}]};
const fleetLead={action:"lead",scope:"locality",subject:"lead:fleet",details:{role:"zoning",name:"Fleet Dept",source:"Referral",phone:"513-555-1212",fleet:fleetOutcome}};
const {event:fleetEvent}=await action(fleetLead);
assert.equal(fleetEvent.details.fleet,undefined,"staff cannot inject fleet outcomes");
// The fleet claims and reports through its own endpoint, as the worker does.
const hash=inputHash(fleetEvent.details);
const claim=await fleetAction(db,{role:"admin",email:"svc@example.org"},{action:"claim",event_id:fleetEvent.id,input_hash:hash,claim_id:"t1"});
await fleetAction(db,{role:"admin",email:"svc@example.org"},{action:"report",event_id:fleetEvent.id,input_hash:hash,claim_id:claim.claim_id,outcome:fleetOutcome});
const withFleet=directory(catalogs,loc,await list(user),project_id);
const fleetItem=withFleet.find(o=>o.name==="Fleet Dept");
assert(fleetItem,"fleet lead appears in directory");
assert.equal(fleetItem.fleet.status,"confirmed_listing");
assert.equal(fleetItem.assignments[0].fleet.summary,fleetOutcome.summary);
assert.equal(fleetItem.assignments[0].fleet.evidence[0].url,"https://lake.gov/zoning");
// A lead still queued for research carries no fleet object — the UI shows
// "queued", never a false confirmation.
const queuedItem=withFleet.find(o=>o.name==="Alex");
assert.equal(queuedItem.assignments[0].fleet,null);
// Fleet evidence never upgrades identity or authority.
assert.equal(fleetItem.matchedRoles.length,0);
assert.notEqual(fleetItem.identity,"Office verified");

assert.equal(search(records,loc,"electrical_inspection","ibi",true,new Map(),false).length,2);
assert(!search(records,loc,"electrical_inspection","",true,new Map(),false).some(o=>o.placeholder));
assert.notEqual(officeKey(loc,{id:"scan-3",name:"A"}),officeKey(loc,{id:"scan-3",name:"B"}));
assert.equal(officeKey(loc,{id:"x",government_office_id:"1"}),officeKey(catalogs[0],{id:"b",government_office_id:"1"}));
const report={action:"report",scope:"locality",subject:"office",details:{name:"Village Hall",category:"phone",previous:"1",correction:"2",explanation:"Disconnected",fleet:{status:"correction_found"}}};
const first=(await action(report)).event;
assert.equal(first.mine,true);
assert.equal(first.details.fleet,undefined,"staff cannot inject report outcomes");
const count=entries.length;
assert.equal((await action(report)).event.id,first.id,"retry returns the original report");
assert.equal(entries.length,count);
assert.equal((await list(other)).find(e=>e.id===first.id).mine,false);
assert.equal((await list({...user,company_id:"two"})).some(e=>e.id===first.id),false);
const scoped=(await action({...report,scope:"project"})).event;
assert.notEqual(scoped.id,first.id);
assert.equal((await list(user,{project_id:"other"})).some(e=>e.id===scoped.id),false);
await assert.rejects(action({...report,scope:"global"}));
await assert.rejects(action({...report,details:{...report.details,explanation:" "}}));
await assert.rejects(action({...report,details:{...report.details,category:"authority"}}));
await assert.rejects(action({...report,details:{...report.details,source_url:"javascript:alert(1)"}}));
// Resolution lifecycle: newest state wins and only the reporter is notified.
const notices=[];
db.Notification={filter:async q=>notices.filter(n=>n.dedupe_key===q.dedupe_key),create:async n=>{notices.push(n);return n;}};
const plainFilter=db.PermitOfficeEvent.filter;
db.PermitOfficeEvent.filter=async(q,s,n,i=0)=>s==="-created_date"?[...entries].reverse().slice(i,i+n):plainFilter(q,s,n,i);
const resolve={action:"resolve",target_id:first.id,outcome:"Report was correct",reason:"Called them",source_url:"https://lake.gov"};
await assert.rejects(action({action:"reopen",target_id:first.id,reason:"x"}),e=>e.status===409);
await assert.rejects(action({...resolve,reason:" "},other));
await assert.rejects(action({...resolve,outcome:"Verified"},other));
await assert.rejects(action({...resolve,target_id:fleetEvent.id},other));
await assert.rejects(action(resolve,{...other,company_id:"two"}));
await assert.rejects(action({...resolve,target_id:scoped.id,project_id:"other"},other));
const workingCreate=db.Notification.create;
db.Notification.create=async()=>{throw Error("down");};
const done=await action(resolve,other);
assert.equal(done.notified,false,"resolution survives a failed notice");
db.Notification.create=workingCreate;
const again=await action(resolve,other);
assert.equal(again.event.id,done.event.id);
assert.equal(again.notified,true,"retry repairs the notice");
await action(resolve,other);
assert.deepEqual(notices.map(n=>n.recipient_email),[user.email]);
assert.equal(notices[0].deep_link,"/Permitting?wo=job");
await assert.rejects(action({...resolve,reason:"Different"},user),e=>e.status===409);
await action({action:"reopen",target_id:first.id,reason:"Still wrong"});
await action({...resolve,reason:"Mine"});
assert.equal(notices.length,1,"no notice for resolving your own report");
await action({action:"reopen",target_id:first.id,reason:"Again"});
await action(resolve,other);
assert.equal(notices.length,2,"a new resolution after reopening sends one new notice");
// Approved corrections: layered over the record, reversible, never written into it.
const hall=loc.offices.find(o=>o.name==="Village Hall");
hall.contact_phone="513-555-0100";
const before=JSON.stringify(loc);
const hallKey=officeKey(loc,hall);
const wrong=(await action({...report,subject:hallKey,details:{...report.details,previous:"513-555-0100",correction:"513-555-0200"}})).event;
const fix={action:"correct",target_id:wrong.id,value:"513-555-0200",previous:"513-555-0100",reason:"Called"};
const phone=async(ctx)=>directory([],loc,await list(user,ctx),ctx?.project_id ?? project_id).find(o=>o.subject===hallKey);
await assert.rejects(action({...fix,value:"555"},other));
await assert.rejects(action({...fix,reason:""},other));
await assert.rejects(action({...fix,target_id:fleetEvent.id},other));
await assert.rejects(action(fix,{...other,company_id:"two"}));
const closedReport=(await action({...report,details:{...report.details,category:"closed"}})).event;
await assert.rejects(action({...fix,target_id:closedReport.id},other),"only contact fields can be corrected");
const applied=await action(fix,other);
assert.equal(applied.also[0].kind,"resolve");
assert.equal(applied.notified,true);
const total=entries.length;
assert.equal((await action(fix,other)).event.id,applied.event.id);
assert.equal(entries.length,total,"retry adds nothing");
assert.equal((await phone()).phone,"513-555-0200");
assert.equal((await phone()).corrections[0].recorded,"513-555-0100");
hall.contact_phone="513-555-0300";
assert.equal((await phone()).phone,"513-555-0200","a fleet rewrite cannot erase the correction");
assert.equal((await phone()).corrections[0].recorded,"513-555-0300");
hall.contact_phone="513-555-0100";
await assert.rejects(action({...fix,value:"513-555-0400"},other),e=>e.status===409);
const undo=await action({action:"undo_correct",target_id:applied.event.id});
assert.equal((await action({action:"undo_correct",target_id:applied.event.id},other)).event.id,undo.event.id);
assert.equal((await phone()).phone,"513-555-0100");
assert.equal((await phone()).corrections,undefined);
const projectOnly=(await action({...report,scope:"project",subject:hallKey,details:{...report.details,explanation:"Job contact"}})).event;
await action({...fix,target_id:projectOnly.id},other);
assert.equal((await phone()).phone,"513-555-0200");
assert.equal((await phone({project_id:"other"})).phone,"513-555-0100","project corrections stay on the project");
assert.equal(JSON.stringify(loc),before,"office record is never modified");
// Every other permitting screen reads corrections through display copies.
const allFilter=db.PermitOfficeEvent.filter;
db.PermitOfficeEvent.filter=async(q,s,n,i=0)=>(await allFilter({}, s, 1e6)).filter(e=>e.company_id===q.company_id&&(!q.kind?.$in||q.kind.$in.includes(e.kind))).slice(i,i+n);
const corrections=async who=>(await officeAction(db,who,{action:"corrections"})).events;
const shared2=await corrections(other);
assert(shared2.length&&shared2.every(e=>["correct","undo_correct"].includes(e.kind)));
assert.equal((await corrections({...user,company_id:"two"})).length,0);
await assert.rejects(corrections({...user,role:"kiosk"}));
const elsewhere={id:"far",offices:[{id:"j",name:"Village Hall",contact_phone:"1"}]};
const shown=withCorrections([loc,elsewhere],shared2,project_id);
const hallOf=l=>l.offices.find(o=>o.name==="Village Hall");
assert.equal(hallOf(shown[0]).contact_phone,"513-555-0200");
assert.equal(shown[1],elsewhere,"other jurisdictions are untouched");
assert.equal(recordedLocality(shown[0]),loc);
assert.equal(hallOf(loc).contact_phone,"513-555-0100");
assert.equal(withCorrections([loc],shared2,"other")[0],loc,"project corrections do not leak");
assert.equal(withCorrections([loc],shared2)[0],loc);
assert.equal(withCorrections(shown,shared2,"other").length,2);
const viaCopy=directory([],shown[0],await list(user),project_id).find(o=>o.subject===hallKey);
assert.equal(viaCopy.corrections[0].recorded,"513-555-0100","directory still knows the recorded value");
const make=(id,scope,value)=>({id,kind:"correct",scope,project_id:"job",locality_id:"l",subject:hallKey,details:{field:"phone",value}});
assert.equal(hallOf(withCorrections([loc],[make("p","project","P"),make("s","locality","S")],"job")[0]).contact_phone,"P","project correction wins");
// Generic names stay unconfirmed, but usable ones must be listed so they can be reported.
const generic=directory([],{id:"g",offices:[{id:"1",name:"Circleville Building office",authority_verification_status:"staff_verified"},
  {id:"2",name:"Village Zoning office",contact_phone:"1"},{id:"3",name:"Sign permit issuer"}]},[],"");
assert.deepEqual(generic.map(o=>[o.placeholder,o.usable]),[[true,true],[true,true],[true,false]]);
console.log("PASS synthetic authorization, overlapping hides, restoration, lead isolation, identity and search");