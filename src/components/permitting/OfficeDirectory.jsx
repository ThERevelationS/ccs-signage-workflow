import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, EyeOff, Search } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { chooseTerritory, matchTerritory, territoryIds } from "./officeTerritory.mjs";
import { CORRECTIONS_CHANGED } from "./officeCorrections.js";
import { activeCoverage, activePreferences, preferredFor, commonRoles, directory, dutyLabel, search, visibility } from "./officeDirectory.mjs";

const invoke = async body => (await base44.functions.invoke("permitOfficeAction", body)).data;
const control = "w-full min-w-0 rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-900";
const button = "rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const primary = "rounded-md bg-teal-800 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-50";
const roleTitle = role => role === "electrical_inspection" ? "Identify inspector" : "Identify provider";
const fields = {name:"Office or inspector name",person:"Contact person",phone:"Phone",email:"Email",address:"Address",website:"Website",notes:"Notes"};

export function useOfficeDirectory(loc, projectId, token, request = invoke) {
  const context = useMemo(() => ({locality_id:loc?.id, project_id:projectId || "", session_token:token}), [loc?.id,projectId,token]);
  const [snapshot, setSnapshot] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    if (!context.locality_id || !context.session_token) return;
    let active = true;
    (async () => {
      const events = new Map();
      let offset = 0;
      do {
        const page = await request({...context, action:"list", offset});
        if (!active) return;
        for (const e of page.events) events.set(e.id, e);
        if (page.next != null && page.next <= offset) throw Error("Invalid cursor");
        offset = page.next;
      } while (offset != null);
      setSnapshot({context, events:[...events.values()]});
    })().catch(() => { if (active) setSnapshot({context, failed:true}); });
    return () => { active = false; };
  }, [context, request, refresh]);
  const current = snapshot?.context === context ? snapshot : null;
  const events = current?.events;
  const hidden = useMemo(() => visibility(events || [],loc?.id,projectId), [events,loc?.id,projectId]);
  async function save(input) {
    if (busy.current || !events) throw Error("Not ready");
    busy.current = true;
    setSaving(true);
    try {
      const {event,also = []} = await request({...input,...context});
      const saved = [event,...also];
      if (!event?.id) throw Error("No receipt");
      if (event.kind === "correct" || event.kind === "undo_correct") window.dispatchEvent(new Event(CORRECTIONS_CHANGED));
      setSnapshot(prev => prev?.context === context ? {...prev,events:[...prev.events.filter(e => !saved.some(s => s.id === e.id)),...saved]} : prev);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  return {events,hidden,save,saving,failed:current?.failed,reload:() => setRefresh(n => n+1)};
}

const FLEET_STATUS = {
  claimed:["Research in progress","text-sky-800"],
  confirmed_listing:["Fleet confirmed this listing","text-teal-800"],
  partial_evidence:["Fleet found partial evidence","text-amber-800"],
  no_website_manual_followup:["Needs manual verification","text-amber-800"],
  site_unreachable:["Fleet could not reach the site","text-amber-800"],
  invalid_input:["Details need correction","text-red-800"],
  correction_found:["Possible correction found","text-teal-800"],
  conflicting_evidence:["Conflicting evidence","text-amber-800"],
  unable_to_confirm:["Unable to confirm","text-amber-800"],
};
function FleetLine({fleet}) {
  const [label,tone] = FLEET_STATUS[fleet?.status] || ["Queued for fleet research","text-slate-500"];
  const links = (fleet?.evidence || []).filter(e => e?.url).slice(0,3);
  return <div className={`text-xs ${tone}`}>
    Fleet: {label}{fleet?.summary ? ` — ${fleet.summary}` : ""}
    {links.map((e,i) => <a key={i} className="ml-1 underline" href={e.url} target="_blank" rel="noreferrer">source{links.length > 1 ? ` ${i+1}` : ""}</a>)}
  </div>;
}

const categories = {phone:"Phone",email:"Email",address:"Address",website:"Website",name:"Office name",responsibility:"Responsibility",location:"Location or coverage",closed:"Office closed or moved",duplicate:"Duplicate office",other:"Something else"};
const correctable = ["phone","email","address","website"];
const researchable = d => ["phone","email"].includes(d.category) && (d.source_url || d.website);
function Report({event, state, disabled, onChange}) {
  const d = event.details;
  const resolved = state?.kind === "resolve";
  return <div className="mt-1 break-words rounded bg-amber-50 p-2 text-xs text-amber-900">
    <strong>{categories[d.category]} reported as incorrect{d.blocking && " / Blocking work"}</strong>
    <div>{[d.previous && `Recorded: ${d.previous}`,d.correction && `Reported: ${d.correction}`].filter(Boolean).join(" / ")}</div>
    <div>{d.explanation}</div>
    {d.fleet || researchable(d) ? <FleetLine fleet={d.fleet}/> : <div>Submitted. Needs staff review.</div>}
    {state && <div><strong>{resolved ? `Resolved: ${state.details?.outcome}` : "Reopened"}</strong> / {state.reason} / {state.actor}
      {state.details?.source_url && <a className="ml-1 underline" href={state.details.source_url} target="_blank" rel="noreferrer">source</a>}</div>}
    {!resolved && correctable.includes(d.category) && <button type="button" className={button+" mr-2 mt-1"} disabled={disabled} onClick={()=>onChange(event,"correct")}>Apply correction</button>}
    <button type="button" className={button+" mt-1"} disabled={disabled} onClick={()=>onChange(event,resolved ? "reopen" : "resolve")}>{resolved ? "Reopen report" : "Resolve report"}</button>
  </div>;
}

const lineStatus = {matched:["Will connect","text-teal-800"],ambiguous:["Choose one","text-amber-900"],unmatched:["Not found","text-amber-900"],
  conflict:["Not allowed","text-red-800"],excluded:["Excluded","text-slate-600"],duplicate:["Already listed","text-slate-600"]};
const placeLabel = l => `${l.name} (${[l.jurisdiction_type,l.county_name || "county not recorded"].filter(Boolean).join(", ")})`;
const shortDate = v => new Date(`${v}T12:00:00`).toLocaleDateString();

function Contact({item:o, reports, reportProps, onUndo, onUncover, preferences, onUnprefer}) {
  return <div className="min-w-0 break-words">
    <div className="font-semibold text-slate-900">{o.parent && `${o.parent} / `}{o.name}</div>
    <div className="text-xs text-slate-600">{[o.locality,o.county,o.state].filter(Boolean).join(", ")} &middot; {o.identity}</div>
    <div className="text-xs text-slate-700">{[o.person,o.phone,o.email,o.website].filter(Boolean).join(" / ")}</div>
    <div className="text-xs text-slate-500">{o.address || "Physical address not located"}{/\bp\.?\s*o\.?\s+box\b/i.test(o.address) && " / Mailing only"}{o.shared && " / Shared contact"}</div>
    {o.evidence && <div className="text-xs text-slate-600">Identity source: {o.evidence}</div>}
    {o.matchedRoles.length > 0 && <div className="text-xs text-teal-800">Recorded authority here: {o.matchedRoles.map(dutyLabel).join(", ")}</div>}
    {o.assignments?.map((a,i)=><div className="text-xs text-teal-800" key={i}>{dutyLabel(a.role)} / {a.source} / {a.scope === "project" ? "This project" : "Jurisdiction"}
      {a.notes && <p className="text-slate-600">{a.notes}</p>}
      {a.fleet !== undefined && <FleetLine fleet={a.fleet} />}
    </div>)}
    {o.corrections?.map(c=><div key={c.id} className="mt-1 break-words text-xs text-teal-900">
      {categories[c.field]} corrected by {c.actor}{c.scope === "project" && " for this project"}: {c.reason}. {c.recorded && c.recorded !== c.value ? `Office record says ${c.recorded}.` : ""}
      {onUndo && <button type="button" className="ml-1 underline" onClick={()=>onUndo(c)}>Undo correction</button>}
    </div>)}
    {preferences?.map(e=><div key={e.id} className="mt-1 break-words text-xs font-semibold text-teal-900">
      {e.audience === "personal" ? "Your" : "Company"} preferred contact for {dutyLabel(e.details.role).toLowerCase()}{e.scope === "project" && " on this project"}
      {e.audience === "shared" && <span className="font-normal"> / {e.actor}</span>}{e.details.note && <span className="font-normal"> / {e.details.note}</span>}
      <button type="button" className="ml-2 font-normal underline" onClick={()=>onUnprefer(e)}>Remove preference</button>
    </div>)}
    {o.coverage?.map(c=><div key={c.id} className="mt-1 break-words text-xs text-teal-900">
      {dutyLabel(c.role)}: {c.here ? "covers this jurisdiction" : "doesn't cover this jurisdiction"}{c.count > 1 && `, ${c.count} in total`}{c.unincorporated && ", unincorporated areas only"}{c.to && `, until ${shortDate(c.to)}`}. {c.source}, added by {c.actor}.
      {c.source_url && <a className="ml-1 underline" href={c.source_url} target="_blank" rel="noreferrer">source</a>}
      {c.notes && <p className="text-slate-600">{c.notes}</p>}
      {onUncover && c.here && <button type="button" className="mr-3 underline" onClick={()=>onUncover(c,true)}>Remove from this jurisdiction</button>}
      {onUncover && c.count > 1 && <button type="button" className="underline" onClick={()=>onUncover(c,false)}>Remove all {c.count}</button>}
    </div>)}
    {reports?.map(e=><Report key={e.id} event={e} {...reportProps(e)}/>)}
  </div>;
}

export default function OfficeDirectory({loc, localities, projectId, store}) {
  const [open,setOpen] = useState(false);
  const [mode,setMode] = useState("list");
  const [role,setRole] = useState("electrical_inspection");
  const [query,setQuery] = useState("");
  const [allStates,setAllStates] = useState(false);
  const [showHidden,setShowHidden] = useState(false);
  const [limit,setLimit] = useState(12);
  const [target,setTarget] = useState(null);
  const [scope,setScope] = useState("locality");
  const [audience,setAudience] = useState("personal");
  const [reason,setReason] = useState("");
  const [draft,setDraft] = useState({});
  const [message,setMessage] = useState("");
  const {events,hidden,save,saving,failed,reload} = store;
  const items = useMemo(() => open ? directory(localities,loc,events || [],projectId) : [], [open,localities,loc,events,projectId]);
  const local = items.filter(o => o.locality_id === loc.id);
  const duties = [...new Set([...commonRoles,...local.flatMap(o => o.roles)])];
  const missing = duties.filter(r => !local.some(o => o.matchedRoles.includes(r)) &&
    (["electrical_inspection","sign_permit","zoning"].includes(r) || local.some(o => o.roles.includes(r))) &&
    !(loc.offices || []).some(o => o.not_applicable_roles?.[r]));
  const results = useMemo(() => mode === "search" ? search(items,loc,role,query,allStates,hidden,showHidden) : [],
    [mode,items,loc,role,query,allStates,hidden,showHidden]);
  const officeList = [...new Map(local.filter(o => !o.placeholder || o.usable).map(o => [o.subject,o])).values()];
  const hiddenCount = officeList.filter(o => hidden.has(o.subject)).length;
  const ready = !!events && !saving;
  const reports = (events || []).filter(e => e.kind === "report");
  const states = new Map((events || []).filter(e => e.kind === "resolve" || e.kind === "reopen").map(e => [e.target_id,e]));
  const reportsFor = o => reports.filter(e => e.subject === o.subject && states.get(e.id)?.kind !== "resolve");
  const resolvedReports = reports.filter(e => !e.mine && states.get(e.id)?.kind === "resolve");
  const reportProps = e => ({state:states.get(e.id),disabled:!ready,onChange:(event,action) => {
    const found = event.details.fleet?.status === "correction_found" ? event.details.fleet.evidence?.find(e => e.kind === `${event.details.category}_near_name`)?.value : "";
    setTarget(event); setDraft({action,outcome:"Report was correct",value:event.details.correction || found || ""}); setReason(""); setMessage(""); setMode("resolve");
  }});
  const mine = reports.filter(e => e.mine);
  const preferences = useMemo(() => activePreferences(events || [],loc?.id,projectId), [events,loc?.id,projectId]);
  const top = new Set(preferences.map(e => preferredFor(preferences,e.details.role).subject));
  const ordered = [...officeList].sort((a,b) => top.has(b.subject) - top.has(a.subject));
  const prefer = o => {
    setTarget(o); setRole(o.roles[0] || role); setScope("locality"); setAudience("personal"); setDraft({}); setMessage(""); setMode("prefer");
  };
  const unprefer = e => { if (ready) submit({action:"undo_prefer",target_id:e.id},"Preference removed."); };
  const [territory,setTerritory] = useState(null);
  const cover = o => {
    setTarget(o); setRole(o.roles[0] || role); setDraft({source:"Official source"}); setTerritory(null); setMessage(""); setMode("coverage");
  };
  const checkList = () => {
    const connected = new Map();
    for (const e of activeCoverage(events)) if (e.details.role === role) for (const id of e.ids)
      if (connected.get(id) !== "same") connected.set(id, e.subject === target.subject ? "same" : "other");
    setTerritory(matchTerritory(draft.list,localities,{state:loc.state,unincorporated:!!draft.unincorporated,connected}));
  };
  const chosenIds = territory ? territoryIds(territory) : [];
  const saveCoverage = () => submit({action:"coverage",subject:target.subject,locality_ids:chosenIds,details:{
    ...Object.fromEntries(["name","person","phone","email","address","website"].map(k => [k,target[k] || ""])),role,source:draft.source,
    source_url:draft.source_url || "",notes:draft.notes || "",from:draft.from || "",to:draft.to || "",unincorporated:territory.some(r => r.limited)}},
    `Connected to ${chosenIds.length} ${chosenIds.length === 1 ? "jurisdiction" : "jurisdictions"}. Permit authority and existing lines are unchanged.`);
  const uncover = (c,only) => { if (ready && (only || window.confirm(`Remove this connection from all ${c.count} jurisdictions?`)))
    submit({action:"undo_coverage",target_id:c.id,only:only ? loc.id : ""},only ? "Removed from this jurisdiction." : "Connection removed everywhere."); };
  function identify(r) {
    setMessage(""); setRole(r); setMode("search"); setLimit(12); setQuery(""); setAllStates(false);
  }
  async function submit(input, notice) {
    try {
      await save(input);
      setMessage(notice); setMode("list"); setDraft({}); setReason(""); setTarget(null);
    } catch { setMessage("Could not confirm the save. Refresh the directory before retrying."); }
  }
  const restore = e => submit({action:"restore",target_id:e.id},"Visibility rule removed. Other rules may still apply.");
  const undo = c => { if (ready) submit({action:"undo_correct",target_id:c.id},"Correction removed. The earlier value is showing again."); };
  const current = mode === "resolve" ? local.find(o => o.subject === target.subject)?.[target.details.category] ?? target.details.previous : "";
  const hide = o => {
    setTarget(o); setScope("locality"); setAudience("personal"); setReason(""); setMessage(""); setMode("hide");
  };
  const report = o => {
    setTarget(o); setScope("locality"); setDraft({category:"phone"}); setMessage(""); setMode("report");
  };
  const sendReport = () => submit({action:"report",subject:target.subject,scope,details:{name:target.name,website:target.website || "",
    category:draft.category,previous:target[draft.category] || "",correction:draft.correction || "",explanation:draft.explanation,
    source_url:draft.source_url || "",blocking:!!draft.blocking}},"Report submitted. The office record is unchanged. Check My reports for the outcome.");
  const edit = o => {
    setTarget(o); setDraft({name:o?.name || "",source:"Possible lead"}); setScope("locality"); setMode("lead"); setMessage("");
  };
  const record = () => {
    const details = Object.fromEntries(Object.keys(fields).map(k => [k,draft[k] ?? target?.[k] ?? ""]));
    details.source = draft.source;
    details.role = role;
    const subject = target?.subject || `lead:${crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
    return submit({action:"lead",subject,scope,details},"Provider recorded for review. Permit authority and existing lines are unchanged.");
  };
  const hiddenToggle = <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showHidden} onChange={e=>setShowHidden(e.target.checked)}/> Include hidden offices</label>;
  return <section className="min-w-0 rounded-xl border border-teal-200 bg-white text-sm text-slate-800">
    <button type="button" className="flex w-full items-center gap-2 rounded-xl bg-teal-50 p-3 text-left font-semibold text-teal-900" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Search size={16}/> Office directory &amp; inspectors <ChevronDown className="ml-auto" size={16}/>
    </button>
    {failed && <div role="alert" className="p-2 text-xs text-amber-900">Visibility unavailable. Showing original offices. <button type="button" className={button} onClick={reload}>Retry</button></div>}
    {open && <div className="space-y-3 p-3">
      <p className="text-xs text-slate-600">Directory identity is separate from permit authority. Hiding does not change selected lines, existing permits or research.</p>
      {!events && !failed && <p role="status">Loading saved choices...</p>}
      {message && <p role="status" className="rounded bg-slate-100 p-2">{message}</p>}
      {mode !== "list" && <button type="button" className={button} disabled={saving} onClick={()=>{setMode("list");setMessage("");}}>Back to directory</button>}
      {mode === "list" && <>
        <div className="space-y-2 rounded-lg bg-amber-50 p-3">
          <h4 className="font-semibold">Unresolved responsibilities</h4>
          {missing.length === 0 && <p className="text-xs">No open duties listed. Confirm project requirements separately.</p>}
          {missing.map(r=><div key={r} className="flex flex-wrap items-center justify-between gap-2">
            <span>{dutyLabel(r)} &middot; {local.some(o=>o.assignments?.some(a=>a.role === r)) ? "Lead recorded" : "Provider unconfirmed"}</span>
            <button type="button" className={button} onClick={()=>identify(r)}>{roleTitle(r)}</button>
          </div>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Responsibility" className={control+" flex-1"} value={role} onChange={e=>setRole(e.target.value)}>
            {duties.map(r=><option key={r} value={r}>{dutyLabel(r)}</option>)}
          </select>
          <button type="button" className={primary} onClick={()=>identify(role)}>Search or add provider</button>
        </div>
        <div className="flex flex-wrap justify-between gap-2">{hiddenToggle}<button type="button" className="text-xs underline" disabled={saving} onClick={reload}>Refresh directory</button></div>
        {ordered.filter(o => showHidden || !hidden.has(o.subject)).map((o,i)=><div key={i} className="flex flex-wrap justify-between gap-2 border-t pt-2">
          <Contact item={o} reports={reportsFor(o)} reportProps={reportProps} onUndo={undo} onUncover={uncover} preferences={preferences.filter(e => e.subject === o.subject)} onUnprefer={unprefer}/>
          <div className="flex flex-wrap gap-2 self-start">
            <button type="button" disabled={!ready} className={button} onClick={()=>prefer(o)}>Prefer</button>
            <button type="button" disabled={!ready} className={button} onClick={()=>cover(o)}>Areas covered</button>
            <button type="button" disabled={!ready} className={button} onClick={()=>report(o)}>Report</button>
            {hidden.has(o.subject) ? <span>Hidden</span> : <button type="button" disabled={!ready} className={button} onClick={()=>hide(o)}><EyeOff size={14} className="mr-1 inline"/>Hide</button>}
          </div>
        </div>)}
        {mine.length > 0 && <details><summary className="cursor-pointer font-semibold">My reports ({mine.length})</summary>
          {mine.map(e=><div key={e.id} className="mt-2"><div className="font-semibold">{e.details.name}</div><Report event={e} {...reportProps(e)}/></div>)}
        </details>}
        {resolvedReports.length > 0 && <details><summary className="cursor-pointer font-semibold">Resolved reports from others ({resolvedReports.length})</summary>
          {resolvedReports.map(e=><div key={e.id} className="mt-2"><div className="font-semibold">{e.details.name}</div><Report event={e} {...reportProps(e)}/></div>)}
        </details>}
        <details><summary className="cursor-pointer font-semibold">Hidden offices ({hiddenCount})</summary>
          {officeList.filter(o=>hidden.has(o.subject)).map((o,i)=><div key={i} className="mt-2 rounded bg-slate-50 p-2"><Contact item={o}/>
            {hidden.get(o.subject).map(e=><div key={e.id} className="mt-2 break-words text-xs">
              {e.audience} / {e.scope} &middot; {e.reason} &middot; {e.actor} {e.created_date?.slice(0,10)}{" "}
              <button type="button" className={button} disabled={!ready} onClick={()=>restore(e)}>Restore</button>
            </div>)}
          </div>)}
        </details>
      </>}
      {mode === "hide" && <>
        <Contact item={target}/>
        <select className={control} aria-label="Who to hide for" value={audience} onChange={e=>setAudience(e.target.value)}>
          <option value="personal">Only me</option><option value="shared">Everyone at this company</option>
        </select>
        <select className={control} aria-label="Hide scope" value={scope} onChange={e=>setScope(e.target.value)}>
          {projectId && <option value="project">This project</option>}<option value="locality">This jurisdiction</option><option value="global">Everywhere this exact office is linked</option>
        </select>
        <label className="block">Reason (required)<textarea className={control} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <button type="button" className={primary} disabled={!ready || !reason.trim()} onClick={()=>submit({action:"hide",subject:target.subject,scope,audience,reason},"Office hidden. Restore from Hidden offices.")}>Confirm hide</button>
      </>}
      {mode === "resolve" && <>
        <h4 className="font-semibold">{{reopen:"Reopen report",resolve:"Resolve report",correct:"Apply correction"}[draft.action]}: {target.details.name}</h4>
        <p className="break-words text-xs">{categories[target.details.category]} / {target.details.explanation}</p>
        {draft.action === "correct" && <>
          <div className="break-words rounded bg-slate-50 p-2 text-xs"><div>Before: {current || "Nothing recorded"}</div><div className="font-semibold">After: {draft.value || "Enter the correct value"}</div></div>
          <label className="block text-xs">Correct {categories[target.details.category].toLowerCase()}<input className={control} maxLength={500} value={draft.value} onChange={e=>setDraft({...draft,value:e.target.value})}/></label>
          <p className="text-xs">Shows on permit work for {target.scope === "project" ? "this project" : "this jurisdiction"} and closes the report. The original record and existing permits are kept, and you can undo this.</p>
        </>}
        {draft.action === "resolve" && <>
          <label className="block text-xs">Outcome
            <select className={control} value={draft.outcome} onChange={e=>setDraft({...draft,outcome:e.target.value})}>
              {["Report was correct","Record was right","Unable to confirm","Duplicate report"].map(v=><option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="block text-xs">Source web page, if any<input className={control} type="url" placeholder="https://" maxLength={500} value={draft.source_url || ""} onChange={e=>setDraft({...draft,source_url:e.target.value})}/></label>
          <p className="text-xs">This closes the report only. Update the office record separately if it is wrong.</p>
        </>}
        <label className="block text-xs">{draft.action === "reopen" ? "Why reopen? (required)" : "What did you find? (required)"}<textarea className={control} required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <button type="button" className={primary} disabled={!ready || !reason.trim() || draft.action === "correct" && (!draft.value.trim() || draft.value.trim() === current) || !!draft.source_url && !/^https?:\/\/\S+$/i.test(draft.source_url.trim())}
          onClick={()=>submit({action:draft.action,target_id:target.id,reason,outcome:draft.outcome,value:draft.value,previous:current || "",source_url:draft.source_url || ""},draft.action === "reopen" ? "Report reopened." : draft.action === "correct" ? "Correction applied." : "Report resolved. The office record is unchanged.")}>Confirm</button>
      </>}
      {mode === "prefer" && <>
        <Contact item={target}/>
        <label className="block text-xs">Preferred contact for<select className={control} value={role} onChange={e=>setRole(e.target.value)}>{duties.map(r=><option key={r} value={r}>{dutyLabel(r)}</option>)}</select></label>
        <label className="block text-xs">Who is this for?<select className={control} value={audience} onChange={e=>setAudience(e.target.value)}>
          <option value="personal">Only me</option><option value="shared">Everyone at this company</option></select></label>
        <label className="block text-xs">Where?<select className={control} value={scope} onChange={e=>setScope(e.target.value)}>
          <option value="locality">This jurisdiction</option>{projectId && <option value="project">This project</option>}</select></label>
        <label className="block text-xs">Note, if helpful<input className={control} maxLength={300} placeholder="For example: ask for Sam, mornings are best" value={draft.note || ""} onChange={e=>setDraft({...draft,note:e.target.value})}/></label>
        <p className="text-xs">Lists this office first. It doesn't choose the permitting authority or change permit lines.{audience === "shared" && " Replaces the company's current choice for this responsibility."}</p>
        <button type="button" className={primary} disabled={!ready} onClick={()=>submit({action:"prefer",subject:target.subject,scope,audience,details:{role,note:draft.note || ""}},"Preference saved.")}>Save preference</button>
      </>}
      {mode === "coverage" && <>
        <Contact item={target}/>
        <label className="block text-xs">Responsibility
          <select className={control} value={role} onChange={e=>{setRole(e.target.value);setTerritory(null);}}>{duties.map(r=><option key={r} value={r}>{dutyLabel(r)}</option>)}</select>
        </label>
        <label className="block text-xs">Places in {loc.state} this provider covers<textarea className={control} rows={6} maxLength={20000} placeholder={"One per line, for example:\nLake Township, Stark County\nVillage of Hartville"} value={draft.list || ""} onChange={e=>{setDraft({...draft,list:e.target.value});setTerritory(null);}}/></label>
        <label className="block text-xs"><input type="checkbox" checked={!!draft.unincorporated} onChange={e=>{setDraft({...draft,unincorporated:e.target.checked});setTerritory(null);}}/> Unincorporated areas only</label>
        <button type="button" className={button} disabled={!ready || !draft.list?.trim()} onClick={checkList}>Check list</button>
        {territory && <>
          <p role="status" className="text-xs font-semibold">{chosenIds.length} of {territory.length} lines will connect.{chosenIds.length > 150 && " Save at most 150 at a time."}</p>
          <ul className="max-h-72 space-y-1 overflow-y-auto rounded border border-slate-200 p-2 text-xs">{territory.map(r=><li key={r.index} className="break-words border-b border-slate-100 pb-1">
            <span className={`font-semibold ${lineStatus[r.status][1]}`}>{lineStatus[r.status][0]}</span> {r.text}
            {r.status === "matched" && `: ${placeLabel(r.chosen || r.candidates[0])}`}{r.note && <span className="text-slate-600"> / {r.note}</span>}
            {r.candidates.length > 0 && (r.status === "ambiguous" || r.chosen) && <select aria-label={`Choose ${r.text}`} className={control} value={r.chosen?.id || ""} onChange={e=>setTerritory(chooseTerritory(territory,r.index,e.target.value))}>
              {!r.chosen && <option value="">Leave out</option>}{r.candidates.map(l=><option key={l.id} value={l.id}>{placeLabel(l)}</option>)}
            </select>}
          </li>)}</ul>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs">How do you know?<select className={control} value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value})}>{["Official source","Direct confirmation","Successful project","Referral","Possible lead"].map(v=><option key={v}>{v}</option>)}</select></label>
            <label className="text-xs">Source web page, if any<input className={control} type="url" placeholder="https://" maxLength={500} value={draft.source_url || ""} onChange={e=>setDraft({...draft,source_url:e.target.value})}/></label>
            <label className="text-xs">Starts, if known<input className={control} type="date" value={draft.from || ""} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
            <label className="text-xs">Ends, if known<input className={control} type="date" value={draft.to || ""} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
          </div>
          <label className="block text-xs">Notes or limits<input className={control} maxLength={800} value={draft.notes || ""} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
          <p className="text-xs">Visible to company staff. This records who covers each place. It isn't permission to file.</p>
          <button type="button" className={primary} disabled={!ready || !chosenIds.length || chosenIds.length > 150 || !!draft.from && !!draft.to && draft.from > draft.to || !!draft.source_url && !/^https?:\/\/\S+$/i.test(draft.source_url.trim())} onClick={saveCoverage}>Connect {chosenIds.length} {chosenIds.length === 1 ? "jurisdiction" : "jurisdictions"}</button>
        </>}
      </>}
      {mode === "report" && <>
        <Contact item={target}/>
        <label className="block text-xs">What is incorrect?
          <select className={control} value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}>
            {Object.entries(categories).map(([k,label])=><option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        {target[draft.category] && <p className="break-words text-xs">Recorded now: {target[draft.category]}</p>}
        <label className="block text-xs">Correct information, if known<input className={control} maxLength={500} value={draft.correction || ""} onChange={e=>setDraft({...draft,correction:e.target.value})}/></label>
        <label className="block text-xs">Explanation (required)<textarea className={control} required maxLength={800} value={draft.explanation || ""} onChange={e=>setDraft({...draft,explanation:e.target.value})}/></label>
        <label className="block text-xs">Source web page, if any<input className={control} type="url" placeholder="https://" maxLength={500} value={draft.source_url || ""} onChange={e=>setDraft({...draft,source_url:e.target.value})}/></label>
        <label className="block text-xs"><input type="checkbox" checked={!!draft.blocking} onChange={e=>setDraft({...draft,blocking:e.target.checked})}/> This is blocking work</label>
        {projectId && <label className="block text-xs"><input type="checkbox" checked={scope==="project"} onChange={e=>setScope(e.target.checked?"project":"locality")}/> Only show this report on the current project</label>}
        <p className="text-xs">Visible to company staff. Reporting does not hide or change the office.</p>
        <button type="button" className={primary} disabled={!ready || !draft.explanation?.trim() || !!draft.source_url && !/^https?:\/\/\S+$/i.test(draft.source_url.trim())} onClick={sendReport}>Submit report</button>
      </>}
      {mode === "search" && <>
        <h4 className="font-semibold">{dutyLabel(role)} / {loc.state}</h4>
        <input aria-label="Search providers" className={control} placeholder="Name, agency, county, phone, email or role" value={query} onChange={e=>{setQuery(e.target.value);setLimit(12);}}/>
        <div className="flex flex-wrap gap-3">{hiddenToggle}<label className="text-xs"><input type="checkbox" checked={allStates} onChange={e=>setAllStates(e.target.checked)}/> Include other states</label></div>
        <button type="button" className={primary} onClick={()=>edit(null)}>Add new provider</button>
        <p className="text-xs">{results.length} results. Check coverage before linking.</p>
        {results.slice(0,limit).map(o=><div key={o.subject} className="flex flex-wrap justify-between gap-2 border-t pt-2">
          <Contact item={o}/><button type="button" className={button+" self-start"} onClick={()=>edit(o)}>Use existing</button>
        </div>)}
        {results.length > limit && <button type="button" className={button} onClick={()=>setLimit(n=>n+12)}>More results</button>}
      </>}
      {mode === "lead" && <>
        <h4 className="font-semibold">{dutyLabel(role)} for {loc.name}, {loc.state}</h4>
        {target && <Contact item={target}/>}
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(fields).filter(([k])=>!target || k==="notes").map(([k,label])=><label key={k} className="text-xs">{label}{k==="name"?" *":""}
            <input className={control} type={k==="email"?"email":"text"} maxLength={k==="notes"?800:k==="phone"?60:160} value={draft[k] || ""} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>
          </label>)}
        </div>
        <label className="block text-xs">How do you know?
          <select className={control} value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value})}>
            {["Possible lead","Referral","Official source","Successful project","Direct confirmation"].map(v=><option key={v}>{v}</option>)}
          </select>
        </label>
        {projectId && <label className="block text-xs"><input type="checkbox" checked={scope==="locality"} onChange={e=>setScope(e.target.checked?"locality":"project")}/> Also share with future projects in this jurisdiction</label>}
        <p className="text-xs">Visible to company staff. This records a connection only, not permission to file.</p>
        <button type="button" className={primary} disabled={!ready || !draft.name.trim()} onClick={record}>Save provider</button>
      </>}
    </div>}
  </section>;
}