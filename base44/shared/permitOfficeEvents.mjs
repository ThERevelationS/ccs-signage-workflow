function check(condition, status = 400) {
  if (!condition) throw Object.assign(new Error("Invalid directory request"), {status});
}

function text(value, limit = 160) {
  check(value == null || typeof value === "string");
  const result = (value || "").trim();
  check(result.length <= limit && !/[\u0000-\u0008]/.test(result));
  return result;
}

const required = (value, limit) => {
  const result = text(value, limit);
  check(result);
  return result;
};

const reportCategories = ["name","phone","email","address","website","responsibility","location","closed","duplicate","other"];

const resolutions = ["Report was correct","Record was right","Unable to confirm","Duplicate report"];

const correctable = {
  phone:v => /^1?\d{10}$/.test(v.replace(/(?:ext\.?|x)\s*\d+$/i, "").replace(/\D/g, "")),
  email:v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
  address:v => v.length > 4,
  website:v => /^https?:\/\/[^\s]+$/i.test(v),
};

// Only the reporting employee hears about a resolution. The key is tied to the
// resolution event, so a retry repairs a missed notice without sending another.
async function notifyReporter(db, report, resolution) {
  if (report.actor === resolution.actor) return;
  const dedupe_key = `${report.actor}:permit-report:${resolution.id}`;
  const sent = await db.Notification.filter({dedupe_key}, "-created_date", 1);
  if (sent.some(n => n.dedupe_key === dedupe_key)) return;
  const d = report.details;
  const evidence = resolution.details.source_url || d.fleet?.evidence?.find(e => e?.url)?.url || "";
  await db.Notification.create({recipient_email:report.actor, category:"permit_report", severity:"info",
    title:`Office report resolved: ${d.name}`.slice(0, 300),
    body:[resolution.details.outcome, resolution.reason, evidence && `Source: ${evidence}`].filter(Boolean).join(" / ").slice(0, 1000),
    deep_link:report.project_id ? `/Permitting?wo=${encodeURIComponent(report.project_id)}` : `/Permitting?jurisdiction=${encodeURIComponent(d.locality || "")}`, source_event:"permit_office_report", source_id:report.id,
    meta:{resolution_id:resolution.id, locality_id:report.locality_id, project_id:report.project_id || ""},
    dedupe_key, creation_request_key:`notif:${dedupe_key}`.slice(0, 256), created_by:resolution.actor});
}

export async function officeAction(db, user, body) {
  const actor = user.email?.trim().toLowerCase();
  const company_id = user.company_id;
  // Session resolution assigns legacy staff to the active default company.
  check(company_id && actor && user.role !== "kiosk", 403);
  if (body.action === "corrections") {
    const offset = body.offset ?? 0;
    check(Number.isSafeInteger(offset) && offset >= 0 && offset < 100000);
    const page = await db.PermitOfficeEvent.filter({company_id, kind:{$in:["correct","undo_correct"]}}, "created_date", 100, offset);
    return {events:page.filter(e => e.company_id === company_id && ["correct","undo_correct"].includes(e.kind)),
      next:page.length === 100 ? offset + 100 : null};
  }
  const locality_id = required(body.locality_id);
  const project_id = text(body.project_id);
  const events = db.PermitOfficeEvent;
  const allowed = (e) => e?.company_id === company_id &&
    (e.audience === "shared" || e.actor === actor) &&
    (e.scope === "global" || (e.scope === "locality" && (e.locality_id === locality_id || ["lead","coverage","undo_coverage"].includes(e.kind)))
      || (e.scope === "project" && e.project_id === project_id && e.locality_id === locality_id));

  if (body.action === "list") {
    const result = [];
    const offset = body.offset ?? 0;
    check(Number.isSafeInteger(offset) && offset >= 0 && offset < 100000);
    const query = {company_id, $or: [{audience:"shared"}, {actor}]};
    const page = await events.filter(query, "created_date", 100, offset);
    for (const event of page) if (allowed(event)) result.push(event.kind === "report" ? {...event, mine:event.actor === actor} : event);
    return {events:result, next:page.length === 100 ? offset + 100 : null};
  }
  if (body.action === "restore") {
    const hide = await events.get(required(body.target_id));
    check(allowed(hide) && hide.kind === "hide", 403);
    return {event:await events.create({company_id, actor, kind:"restore", audience:hide.audience,
      scope:hide.scope, subject:hide.subject, locality_id:hide.locality_id, project_id:hide.project_id || "", target_id:hide.id})};
  }
  // Corrections are layered over the office record, never written into it: the
  // fleet replaces whole office lists and would silently erase a direct edit.
  if (body.action === "correct") {
    const report = await events.get(required(body.target_id));
    check(allowed(report) && report.kind === "report", 403);
    const field = report.details.category;
    check(Object.hasOwn(correctable, field));
    const value = required(body.value, 500);
    check(correctable[field](value));
    const reason = required(body.reason, 500);
    const linked = (await events.filter({company_id, target_id:report.id}, "-created_date", 100)).filter(e => e.target_id === report.id);
    const last = linked.find(e => e.kind === "correct");
    const undone = last && (await events.filter({company_id, target_id:last.id}, "-created_date", 1)).some(e => e.target_id === last.id);
    const retry = last && !undone && last.actor === actor && last.reason === reason && last.details.value === value;
    const state = linked.find(e => e.kind === "resolve" || e.kind === "reopen");
    check(retry || state?.kind !== "resolve", 409);
    const event = retry ? last : await events.create({company_id, actor, kind:"correct", audience:"shared", scope:report.scope,
      subject:report.subject, locality_id:report.locality_id, project_id:report.project_id || "", target_id:report.id, reason,
      details:{field, value, previous:text(body.previous, 500)}});
    // The correction is saved even if closing the report fails; it can be resolved by hand.
    const closed = await officeAction(db, user, {action:"resolve", target_id:report.id, locality_id, project_id,
      outcome:"Report was correct", reason, source_url:body.source_url}).catch(() => null);
    return {event, also:closed?.event ? [closed.event] : [], notified:!!closed?.notified};
  }
  // One provider, many reviewed jurisdictions. Names were matched and confirmed
  // on screen; the server re-checks that every id is a real, active place here.
  if (body.action === "coverage") {
    const input = body.details || {};
    const ids = body.locality_ids;
    check(Array.isArray(ids) && ids.length > 0 && ids.length <= 150 && ids.every(id => typeof id === "string" && id && id.length <= 80));
    const locality_ids = [...new Set(ids)].sort();
    const home = await db.PermitLocality.get(locality_id);
    check(home?.id === locality_id && !home.duplicate_of && (!home.company_id || home.company_id === company_id), 403);
    const day = value => { const v = text(value, 10); check(!v || /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))); return v; };
    const details = {name:required(input.name), role:required(input.role, 80), person:text(input.person), phone:text(input.phone, 60),
      email:text(input.email, 254), address:text(input.address, 300), website:text(input.website, 500), state:required(home.state, 40),
      source:required(input.source, 80), source_url:text(input.source_url, 500), notes:text(input.notes, 800),
      unincorporated:input.unincorporated === true, from:day(input.from), to:day(input.to), locality_ids};
    check(["Possible lead","Referral","Official source","Successful project","Direct confirmation"].includes(details.source));
    check([details.source_url, details.website].every(v => !v || /^https?:\/\/[^\s]+$/i.test(v)));
    check(!details.from || !details.to || details.from <= details.to);
    const subject = required(body.subject, 650);
    for (let i = 0; i < locality_ids.length; i += 25) {
      const part = locality_ids.slice(i, i + 25);
      const rows = await db.PermitLocality.filter({id:{$in:part}}, "name", 25, 0, ["id","state","jurisdiction_type","duplicate_of","company_id"]);
      const valid = new Set(rows.filter(l => !l.duplicate_of && l.state === home.state && (!l.company_id || l.company_id === company_id) &&
        !(details.unincorporated && ["city","village"].includes(l.jurisdiction_type))).map(l => l.id));
      check(part.every(id => valid.has(id)));
    }
    const earlier = (await events.filter({company_id, actor, kind:"coverage", subject}, "-created_date", 20))
      .find(e => e.kind === "coverage" && e.actor === actor && e.subject === subject && JSON.stringify(e.details) === JSON.stringify(details));
    const removed = earlier && (await events.filter({company_id, target_id:earlier.id}, "-created_date", 1)).some(e => e.target_id === earlier.id);
    return {event:earlier && !removed ? earlier : await events.create({company_id, actor, kind:"coverage", audience:"shared", scope:"locality",
      subject, locality_id, project_id:"", details})};
  }
  // Removes one jurisdiction, or the whole list when no jurisdiction is named.
  if (body.action === "undo_coverage") {
    const target = await events.get(required(body.target_id));
    check(allowed(target) && target.kind === "coverage", 403);
    const only = text(body.only, 80);
    check(!only || target.details.locality_ids.includes(only));
    const earlier = (await events.filter({company_id, target_id:target.id}, "-created_date", 200))
      .find(e => e.target_id === target.id && (!e.details?.only || e.details.only === only));
    return {event:earlier || await events.create({company_id, actor, kind:"undo_coverage", audience:"shared", scope:"locality",
      subject:target.subject, locality_id:target.locality_id, project_id:"", target_id:target.id, details:{only}})};
  }
  if (body.action === "undo_prefer") {
    const target = await events.get(required(body.target_id));
    check(allowed(target) && target.kind === "prefer", 403);
    const earlier = (await events.filter({company_id, target_id:target.id}, "-created_date", 1)).find(e => e.target_id === target.id);
    return {event:earlier || await events.create({company_id, actor, kind:"undo_prefer", audience:target.audience, scope:target.scope,
      subject:target.subject, locality_id:target.locality_id, project_id:target.project_id || "", target_id:target.id})};
  }
  if (body.action === "undo_correct") {
    const target = await events.get(required(body.target_id));
    check(allowed(target) && target.kind === "correct", 403);
    const earlier = (await events.filter({company_id, target_id:target.id}, "-created_date", 1)).find(e => e.target_id === target.id);
    return {event:earlier || await events.create({company_id, actor, kind:"undo_correct", audience:"shared", scope:target.scope,
      subject:target.subject, locality_id:target.locality_id, project_id:target.project_id || "", target_id:target.id})};
  }
  if (body.action === "resolve" || body.action === "reopen") {
    const report = await events.get(required(body.target_id));
    check(allowed(report) && report.kind === "report", 403);
    const reason = required(body.reason, 500);
    const history = (await events.filter({company_id, target_id:report.id}, "-created_date", 100))
      .filter(e => e.target_id === report.id && ["resolve","reopen"].includes(e.kind));
    const latest = history[0];
    const resolved = latest?.kind === "resolve";
    let event;
    if (body.action === "resolve") {
      const details = {outcome:required(body.outcome, 40), source_url:text(body.source_url, 500)};
      check(resolutions.includes(details.outcome));
      check(!details.source_url || /^https?:\/\/[^\s]+$/i.test(details.source_url));
      const retry = resolved && latest.actor === actor && latest.reason === reason && latest.details?.outcome === details.outcome;
      check(!resolved || retry, 409);
      event = retry ? latest : await events.create({company_id, actor, kind:"resolve", audience:"shared", scope:report.scope,
        subject:report.subject, locality_id:report.locality_id, project_id:report.project_id || "", target_id:report.id, reason, details});
      // The resolution is already saved; a failed notice must not report it as lost.
      const notified = await notifyReporter(db, report, event).then(() => true, () => false);
      return {event, notified};
    }
    const retry = latest?.kind === "reopen" && latest.actor === actor && latest.reason === reason;
    check(resolved || retry, 409);
    event = retry ? latest : await events.create({company_id, actor, kind:"reopen", audience:"shared", scope:report.scope,
      subject:report.subject, locality_id:report.locality_id, project_id:report.project_id || "", target_id:report.id, reason});
    return {event};
  }
  const kind = body.action;
  check(["lead","hide","report","prefer"].includes(kind));
  const scope = body.scope;
  check(["locality","project","global"].includes(scope) && (scope !== "project" || project_id));
  const loc = await db.PermitLocality.get(locality_id);
  check(loc?.id === locality_id && !loc.duplicate_of && (!loc.company_id || loc.company_id === company_id), 403);
  if (project_id) {
    const job = await db.WorkOrder.get(project_id);
    check(job?.id === project_id && (!job.company_id || job.company_id === company_id), 403);
  }
  const subject = required(body.subject, 650);
  const base = {company_id, actor, kind, scope, subject, locality_id, project_id};
  if (kind === "hide") {
    check(["personal","shared"].includes(body.audience));
    return {event:await events.create({...base, audience:body.audience, reason:required(body.reason, 500)})};
  }
  check(scope !== "global");
  if (kind === "prefer") {
    check(["personal","shared"].includes(body.audience));
    const details = {role:required(body.details?.role, 80), note:text(body.details?.note, 300)};
    const place = scope === "project" ? project_id : "";
    // The newest choice for the same person, place and responsibility wins.
    const last = (await events.filter({company_id, kind, locality_id, scope, audience:body.audience}, "-created_date", 200))
      .find(e => e.kind === kind && e.locality_id === locality_id && e.scope === scope && e.audience === body.audience && e.details?.role === details.role &&
        (e.project_id || "") === place && (body.audience === "shared" || e.actor === actor));
    const undone = last && (await events.filter({company_id, target_id:last.id}, "-created_date", 1)).some(e => e.target_id === last.id);
    const same = last && !undone && last.subject === subject && last.details.note === details.note;
    return {event:same ? last : await events.create({...base, project_id:place, audience:body.audience, details})};
  }
  const input = body.details || {};
  if (kind === "report") {
    const details = {name:required(input.name), state:required(loc.state, 40), locality:text(loc.name), county:text(loc.county_name),
      category:required(input.category, 40), previous:text(input.previous, 500), correction:text(input.correction, 500),
      explanation:required(input.explanation, 800), source_url:text(input.source_url, 500), website:text(input.website, 500),
      blocking:input.blocking === true};
    check(reportCategories.includes(details.category));
    check(!details.source_url || /^https?:\/\/[^\s]+$/i.test(details.source_url));
    // A retried save returns the original report instead of a second request.
    const earlier = await events.filter({company_id, actor, kind, subject, locality_id}, "-created_date", 100);
    const same = earlier.find(e => e.kind === kind && e.company_id === company_id && e.actor === actor && e.subject === subject &&
      e.locality_id === locality_id && e.scope === scope && (e.project_id || "") === project_id &&
      ["category","previous","correction","explanation","source_url"].every(k => (e.details?.[k] || "") === details[k]));
    return {event:{...(same || await events.create({...base, audience:"shared", details})), mine:true}};
  }
  const details = {name:required(input.name), role:required(input.role, 80), state:required(loc.state, 40),
    locality:text(loc.name), county:text(loc.county_name), person:text(input.person), phone:text(input.phone, 60),
    email:text(input.email, 254), address:text(input.address, 300), website:text(input.website, 500),
    source:required(input.source, 80), notes:text(input.notes, 800)};
  check(["Possible lead","Referral","Official source","Successful project","Direct confirmation"].includes(details.source));
  check(!details.website || /^https?:\/\/[^\s]+$/i.test(details.website));
  return {event:await events.create({...base, audience:"shared", details})};
}
