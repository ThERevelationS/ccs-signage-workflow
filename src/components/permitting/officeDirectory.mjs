const clean = value => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
const general = o => o.corroboration_tier === "basic_unconfirmed" || o.recheck_reason === "basic_info_rescan";
export const dutyLabel = role => String(role).replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
export const commonRoles = ["electrical_inspection","electrical_permit","sign_permit","zoning","building","historic_review","right_of_way","planning","transportation","other"];

// Fleet canonical_provider_id can be a statewide role slug, not an office identity.
export function officeKey(loc, o) {
  const master = o.government_office_id || o.catalog_office_id;
  return master ? JSON.stringify([o.government_office_id ? "government" : "catalog", String(master)])
    : JSON.stringify(["local", loc.id, o.id || null, !o.id || /^scan-/.test(o.id) ? clean(o.name) : null]);
}

export function placeholder(o) {
  return !general(o) && (!clean(o.name) ||
    /(?:^|\s)(?:historic[ /-]+(?:design )?review|sign permit|electrical (?:inspection|permit)|building(?: permit and inspection)?|zoning|planning|right.of.way) (?:authority|issuer|office)$/i.test(clean(o.name)));
}

export function visibility(events, locId, projectId) {
  const restored = new Set(events.filter(e => e.kind === "restore").map(e => e.target_id));
  const hidden = new Map();
  for (const e of events) {
    if (e.kind !== "hide" || restored.has(e.id)) continue;
    if (e.scope === "locality" && e.locality_id !== locId) continue;
    if (e.scope === "project" && (!projectId || e.project_id !== projectId || e.locality_id !== locId)) continue;
    if (!hidden.has(e.subject)) hidden.set(e.subject, []);
    hidden.get(e.subject).push(e);
  }
  return hidden;
}

// Project corrections come last so they win over jurisdiction-wide ones.
export function activeCorrections(events, projectId) {
  const undone = new Set(events.filter(e => e.kind === "undo_correct").map(e => e.target_id));
  const active = events.filter(e => e.kind === "correct" && !undone.has(e.id));
  return [...active.filter(e => e.scope !== "project"), ...active.filter(e => e.scope === "project" && projectId && e.project_id === projectId)];
}

// Display copies remember their source record, so nothing that saves or
// re-reads a locality can mistake a correction for the recorded value.
const recorded = new WeakMap();
export const recordedLocality = loc => recorded.get(loc) || loc;
export function withCorrections(localities, events, projectId) {
  const byLocality = new Map();
  for (const e of activeCorrections(events || [], projectId)) {
    if (!byLocality.has(e.locality_id)) byLocality.set(e.locality_id, []);
    byLocality.get(e.locality_id).push(e);
  }
  if (!byLocality.size || !localities) return localities;
  return localities.map(source => {
    const loc = recordedLocality(source);
    const edits = byLocality.get(loc.id);
    if (!edits) return source;
    let changed = false;
    const offices = (loc.offices || []).map(o => {
      const mine = edits.filter(e => e.subject === officeKey(loc, o));
      if (!mine.length) return o;
      changed = true;
      return {...o, ...Object.fromEntries(mine.map(e => [`contact_${e.details.field}`, e.details.value]))};
    });
    if (!changed) return source;
    const copy = {...loc, offices};
    recorded.set(copy, loc);
    return copy;
  });
}

// One current choice per audience, scope and responsibility. The server only
// returns personal choices to their owner, so "personal" always means mine.
export function activePreferences(events, locId, projectId) {
  const undone = new Set(events.filter(e => e.kind === "undo_prefer").map(e => e.target_id));
  const current = new Map();
  for (const e of events) {
    if (e.kind !== "prefer" || e.locality_id !== locId || (e.scope === "project" && (!projectId || e.project_id !== projectId))) continue;
    current.set(`${e.audience}|${e.scope}|${e.details.role}`, e);
  }
  return [...current.values()].filter(e => !undone.has(e.id));
}
const rank = e => (e.audience === "personal" ? 2 : 0) + (e.scope === "project" ? 1 : 0);
// Mine beats the company's; a project choice beats the jurisdiction's.
export function preferredFor(preferences, role) {
  return preferences.filter(e => e.details.role === role).sort((a, b) => rank(b) - rank(a))[0] || null;
}

// Connections that apply today. Ended and future ones stay in history.
export function activeCoverage(events, today = new Date().toLocaleDateString("en-CA")) {
  const undone = new Map();
  for (const e of events) if (e.kind === "undo_coverage") undone.set(e.target_id, [...(undone.get(e.target_id) || []), e.details?.only || ""]);
  return events.filter(e => e.kind === "coverage" && !(undone.get(e.id) || []).includes("") &&
    (!e.details.from || e.details.from <= today) && (!e.details.to || e.details.to >= today))
    .map(e => ({...e, ids:e.details.locality_ids.filter(id => !(undone.get(e.id) || []).includes(id))})).filter(e => e.ids.length);
}

export function directory(localities, selected, events, projectId) {
  const items = [];
  for (const loc of [selected, ...localities.filter(l => l.id !== selected.id)].map(recordedLocality)) {
    if (!loc.id || loc.duplicate_of) continue;
    const offices = loc.offices || [];
    const used = new Map();
    for (const o of offices) {
      for (const v of [o.contact_phone, o.contact_email].filter(Boolean)) used.set(clean(v), (used.get(clean(v)) || 0) + 1);
    }
    for (const o of offices) {
      const meta = o.government_office || {};
      const roles = [...new Set([...(o.authority_roles || []), ...(o.unproven_roles || [])])].filter(r => !o.not_applicable_roles?.[r]);
      const shared = [o.contact_phone, o.contact_email].some(v => v && (used.get(clean(v)) > 1 ||
        [loc.contact_phone,loc.contact_email].some(other => clean(other) === clean(v))));
      const identityReviewed = meta.verification_status === "staff_verified" && clean(meta.name) === clean(o.name);
      items.push({subject:officeKey(loc,o), locality_id:loc.id, locality:loc.name, state:loc.state, county:loc.county_name,
        parent:o.parent_organization || meta.parent_name || "", name:o.name || "Unnamed office",
        person:o.contact_person, phone:o.contact_phone, email:o.contact_email, address:o.contact_address,
        website:o.contact_website, shared, roles, aliases:[o.aliases,meta.aliases,o.office_type,o.office_types,o.service_area].flat().join(" "),
        placeholder:placeholder(o) && !identityReviewed,
        // A generic name still needs reporting when staff rely on its contacts or approval.
        usable:o.authority_verification_status === "staff_verified" || [o.contact_phone,o.contact_email,o.contact_address].some(v => clean(v)), general:general(o),
        matchedRoles:o.authority_verification_status === "staff_verified"
          ? (o.authority_roles || []).filter(r => !o.enforcement_only_roles?.includes(r) && !o.not_applicable_roles?.[r]) : [],
        evidence:identityReviewed ? [meta.source_url,meta.verified_at].filter(Boolean).join(" / ") : "",
        identity:general(o) ? "General contact" : identityReviewed ? "Office verified" : "Identity not confirmed"});
    }
  }
  for (const event of events) {
    if (event.kind !== "lead" || (event.scope === "project" && (event.project_id !== projectId || event.locality_id !== selected.id))) continue;
    const d = event.details;
    const existing = items.find(o => o.subject === event.subject && o.locality_id === event.locality_id && !o.placeholder);
    const fleet = d.fleet && typeof d.fleet === "object" ? {status:d.fleet.status || "", summary:d.fleet.summary || "", evidence:d.fleet.evidence || []} : null;
    const assignment = {role:d.role, source:d.source, scope:event.scope, notes:d.notes, actor:event.actor, fleet};
    if (existing) {
      existing.roles = [...new Set([...existing.roles,d.role])];
      existing.assignments = [...(existing.assignments || []),assignment];
    } else {
      items.push({...d, fleet, subject:event.subject, locality_id:event.locality_id, roles:[d.role], matchedRoles:[],
        assignments:[assignment], identity:d.source === "Direct confirmation" ? "Staff confirmed" : "Staff lead"});
    }
  }
  for (const e of activeCoverage(events)) {
    const d = e.details;
    const coverage = {id:e.id, role:d.role, source:d.source, source_url:d.source_url, count:e.ids.length, unincorporated:d.unincorporated, to:d.to, actor:e.actor, notes:d.notes};
    for (const o of items) if (o.subject === e.subject) o.coverage = [...(o.coverage || []), {...coverage, here:o.locality_id === selected.id && e.ids.includes(selected.id)}];
    if (!e.ids.includes(selected.id)) continue;
    const existing = items.find(o => o.subject === e.subject && o.locality_id === selected.id);
    if (existing) { existing.roles = [...new Set([...existing.roles, d.role])]; continue; }
    items.push({name:d.name, person:d.person, phone:d.phone, email:d.email, address:d.address, website:d.website, subject:e.subject,
      locality_id:selected.id, locality:selected.name, state:selected.state, county:selected.county_name, roles:[d.role], matchedRoles:[],
      coverage:[{...coverage, here:true}], identity:"Connected by staff"});
  }
  for (const e of activeCorrections(events, projectId)) {
    const {field,value} = e.details;
    for (const o of items.filter(o => o.subject === e.subject && o.locality_id === e.locality_id)) {
      o.corrections = [...(o.corrections || []).filter(c => c.field !== field),
        {id:e.id,field,value,recorded:o.corrections?.find(c => c.field === field)?.recorded ?? o[field] ?? "",reason:e.reason,actor:e.actor,scope:e.scope}];
      o[field] = value;
      if (field === "phone" || field === "email") o.shared = false;
    }
  }
  return items;
}

export function search(items, selected, role, query, allStates, hidden, includeHidden) {
  const terms = clean(query).split(/\s+/);
  const bySubject = new Map();
  for (const o of items) {
    if (o.placeholder || (!includeHidden && hidden.has(o.subject))) continue;
    const sameState = clean(o.state) === clean(selected.state);
    if (!sameState && !allStates) continue;
    const acronym = o.name.split(/[^a-z0-9]+/i).filter(w => w && !/^(the|of|and)$/i.test(w)).map(w => w[0]).join("");
    const index = clean([o.name, acronym, o.parent, o.aliases, o.locality, o.county, o.state, o.person, o.phone,
      o.phone?.replace(/\D/g,""), o.email, o.website, o.address, ...o.roles.map(dutyLabel)].join(" "));
    if (!terms.every(t => index.includes(t))) continue;
    const rank = o.locality_id === selected.id ? 0 : !sameState ? 4 : o.county && clean(o.county) === clean(selected.county_name) ? 1 : 3;
    const score = rank + (o.roles.includes(role) ? 0 : 5);
    if (!bySubject.has(o.subject) || score < bySubject.get(o.subject).score) bySubject.set(o.subject,{...o,score});
  }
  return [...bySubject.values()].sort((a,b) => a.score - b.score || a.name.localeCompare(b.name));
}