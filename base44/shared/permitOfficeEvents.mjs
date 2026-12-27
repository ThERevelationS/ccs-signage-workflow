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

export async function officeAction(db, user, body) {
  const actor = user.email?.trim().toLowerCase();
  const company_id = user.company_id;
  // Session resolution assigns legacy staff to the active default company.
  check(company_id && actor && user.role !== "kiosk", 403);
  const locality_id = required(body.locality_id);
  const project_id = text(body.project_id);
  const events = db.PermitOfficeEvent;
  const allowed = (e) => e?.company_id === company_id &&
    (e.audience === "shared" || e.actor === actor) &&
    (e.scope === "global" || (e.scope === "locality" && (e.locality_id === locality_id || e.kind === "lead"))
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
  const kind = body.action;
  check(["lead","hide","report"].includes(kind));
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
