import { createClientFromRequest } from "npm:@base44/sdk@0.8.23";
import { authenticateSignShopSession } from "../../shared/signShopSession.ts";
import { withEntityRateLimitRetry } from "../../shared/entityRateLimitRetry.ts";
import { runJurisdictionResearch } from "../../shared/runJurisdictionResearch.ts";

const TYPES = ["city", "village", "township", "county", "municipality"];
const FLEET_STATES = ["OH", "KY"];
const REASON = "manual_search";
const normalize = (value: unknown) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
const stripType = (value: string) => value
  .replace(/^(city|village|township|county|municipality) of /i, "")
  .replace(/ (city|village|township|county|municipality)$/i, "");
const baseName = (value: unknown) => stripType(normalize(value));
const countyKey = (value: unknown) => normalize(value).replace(/ county$/, "");
const countyOf = (row: any) => row.county_name || row.parent_county?.name || row.parent_county_name || "";
const fail = (message: string, status = 400) => Object.assign(new Error(message), { status });

function readTarget(body: any) {
  const clean = (value: unknown, label: string) => {
    if (typeof value !== "string" || value.length > 100 || !/^[\p{L}\p{M}\d .\u2019'-]+$/u.test(value.trim())) {
      throw fail(`Enter a valid ${label}.`);
    }
    return value.trim().replace(/\s+/g, " ");
  };
  const name = clean(body.name, "place name");
  const state = String(body.state || "").toUpperCase();
  const type = normalize(body.type);
  if (!/^[A-Z]{2}$/.test(state) || !TYPES.includes(type)) throw fail("Choose a state and jurisdiction type.");
  const county = `${clean(body.county, "county").replace(/\s+county$/i, "")} County`;
  if (type === "county" && baseName(name) !== countyKey(county)) throw fail("The county name must match the site county.");
  return { name, state, type, county };
}

function matchCounty(row: any, target: any) {
  if (target.type === "county") return true;
  return String(countyOf(row)).split("/").some(value => countyKey(value) === countyKey(target.county));
}

function matchType(row: any, target: any) {
  const type = normalize(row.type || row.jurisdiction_type);
  const municipal = ["city", "village", "municipality"];
  return type === target.type || (municipal.includes(type) && municipal.includes(target.type)
    && (type === "municipality" || target.type === "municipality"));
}

async function sameName(entity: any, target: any) {
  const words = baseName(target.name).split(" ").map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const type = "(?:city|village|township|county|municipality)";
  const rows = await entity.filter({
    state: target.state,
    name: { $regex: `^\\s*(?:${type}\\s+of\\s+)?${words.join("\\s+")}(?:\\s+${type})?\\s*$`, $options: "i" },
  }, "id", 100);
  if (!Array.isArray(rows) || rows.length >= 100) throw fail("Too many possible matches to choose the locality safely.", 409);
  return rows;
}

async function findLocality(entity: any, target: any) {
  const rows = (await sameName(entity, target)).filter(row => !row.duplicate_of);
  const matches = rows.filter(row => matchType(row, target) && matchCounty(row, target));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1 || rows.some(row => (!row.jurisdiction_type || matchType(row, target)) && (!countyOf(row) || matchCounty(row, target)))) {
    throw fail("Matching locality records need staff review before this place can be queued.", 409);
  }
  return null;
}

const creating = new Map<string, Promise<any>>();
async function queueLocality(entities: any, target: any) {
  const key = [target.state, countyKey(target.county), target.type, baseName(target.name)].join("|");
  if (creating.has(key)) return creating.get(key);
  const pending = (async () => {
    const locality = await findLocality(entities.PermitLocality, target);
    if (locality?.research_requested_at && locality.research_request_reason === REASON) return locality;
    const patch = {
      research_requested_at: new Date().toISOString(),
      research_request_reason: REASON,
      research_request_outcome: "",
    };
    let row;
    if (locality) {
      await entities.PermitLocality.updateMany({ id: locality.id, updated_date: locality.updated_date }, { $set: patch });
      row = await entities.PermitLocality.get(locality.id);
    } else {
      try {
        row = await entities.PermitLocality.create({
          name: target.name, state: target.state, county_name: target.county,
          jurisdiction_type: target.type, research_identity_pending: true, ...patch,
        });
      } catch (error) {
        const recovered = await findLocality(entities.PermitLocality, target);
        if (!recovered) throw error;
        row = recovered;
      }
    }
    if (!row?.research_requested_at || row.research_request_reason !== REASON) {
      throw fail("The verification request could not be saved. Please retry.", 503);
    }
    return row;
  })();
  creating.set(key, pending);
  try { return await pending; } finally { creating.delete(key); }
}

async function fleetAction(entities: any, body: any) {
  if (typeof body.locality_id !== "string" || typeof body.requested_at !== "string") throw fail("Request identity is required.");
  const store = entities.PermitLocality;
  const locality = await store.get(body.locality_id);
  if (!locality || locality.duplicate_of || locality.research_request_reason !== REASON
      || locality.research_requested_at !== body.requested_at) return { status: "stale" };
  const query = { id: locality.id, updated_date: locality.updated_date };
  if (body.action === "complete") {
    if (!["handed_to_verifier", "no_evidence", "identity_review"].includes(body.outcome)) throw fail("Unknown outcome.");
    if (body.outcome !== "identity_review" && !locality.jurisdiction_profile_id) throw fail("No linked research profile.", 409);
    await store.updateMany(query, { $set: {
      research_requested_at: "", research_request_reason: "",
      research_completed_at: new Date().toISOString(), research_request_outcome: body.outcome,
    } });
    const fresh = await store.get(locality.id);
    return { status: fresh?.research_requested_at === "" && fresh.research_request_outcome === body.outcome ? "completed" : "retry", locality: fresh };
  }

  const target = readTarget({ ...locality, type: locality.jurisdiction_type, county: countyOf(locality) });
  const profiles = entities.JurisdictionProfile;
  const activeMatch = (row: any) => row && row.verification_status !== "historical" && !row.duplicate_of
    && row.state === target.state && baseName(row.name) === baseName(target.name)
    && matchType(row, target) && matchCounty(row, target);
  let profile;
  if (locality.jurisdiction_profile_id) {
    profile = await profiles.get(locality.jurisdiction_profile_id);
    if (!activeMatch(profile)) return { status: "identity_review" };
  } else {
    const candidates = (await sameName(profiles, target)).filter(activeMatch);
    if (candidates.length > 1) return { status: "identity_review" };
    profile = candidates[0];
    if (!profile && body.proof) {
      const proof = body.proof;
      // Only the authenticated fleet can supply a Census inventory match.
      if (proof.state !== target.state || proof.type !== target.type || baseName(proof.name) !== baseName(target.name)
          || !matchCounty(proof, target) || !/^https:\/\/tigerweb\.geo\.census\.gov\/tigerwebmain\/Files\/[a-z0-9/_]+\.html$/i.test(proof.url)
          || !/^\d{5,10}$/.test(proof.geoid)) throw fail("Invalid geography evidence.");
      profile = await profiles.create({
        name: locality.name, state: target.state, type: target.type,
        ...(target.type === "county" ? {} : { parent_county: { name: target.county } }),
        verification_status: "needs_verification",
        verification_notes: `Geography from Census TIGERweb (${proof.geoid}): ${proof.url}. Permitting authority is not verified.`,
      });
    }
    if (!profile?.id) return { status: "identity_review" };
  }
  if (locality.jurisdiction_profile_id === profile.id && !locality.research_identity_pending) {
    return { status: "ready", locality, profile };
  }
  await store.updateMany(query, { $set: { jurisdiction_profile_id: profile.id, research_identity_pending: false } });
  const fresh = await store.get(locality.id);
  if (fresh.research_requested_at !== body.requested_at) return { status: "stale" };
  if (fresh.jurisdiction_profile_id !== profile.id || fresh.research_identity_pending) return { status: "retry" };
  return { status: "ready", locality: fresh, profile };
}

Deno.serve(async (req) => {
  try {
    const body = await req.json().catch(() => null);
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req));
    const user = await authenticateSignShopSession(base44, body?.session_token);
    if (!user?.email) throw fail("Authentication required.", 401);
    const entities = base44.asServiceRole.entities;
    if (body.action === "prepare" || body.action === "complete") {
      if (user.role !== "admin" || String(user.email).toLowerCase() !== "permitbot@cincisigns.com") throw fail("Fleet access required.", 403);
      return Response.json(await fleetAction(entities, body));
    }
    if (body.action !== "research") throw fail("Unknown research action.");
    const target = readTarget(body);
    let locality = null;
    let queueError = "";
    if (FLEET_STATES.includes(target.state)) {
      try { locality = await queueLocality(entities, target); }
      catch (error: any) {
        console.error("Manual locality queue:", error?.message);
        queueError = error?.status === 409 ? error.message : "Deep verification could not be queued. Retry to send it to the fleet.";
      }
    } else {
      queueError = "Fleet verification is currently available for Ohio and Kentucky only.";
    }
    let data = null;
    let researchError = "";
    try {
      ({ data } = await runJurisdictionResearch(base44, user, {
        jurisdictionName: stripType(target.name),
        jurisdictionState: target.state,
        jurisdictionType: target.type,
        jurisdictionCounty: target.county,
        includeParentCounty: target.type !== "county",
      }));
    } catch (error: any) {
      console.error("Manual locality instant pass:", error?.message);
      researchError = "Instant research could not be completed safely.";
    }
    return Response.json({ success: true, locality, queue_error: queueError, data, research_error: researchError });
  } catch (error: any) {
    const status = [400, 401, 403, 409, 429, 503].includes(error?.status) ? error.status : 500;
    if (status === 500) console.error("manualLocalityResearch:", error?.message);
    return Response.json({ error: status === 500 ? "Locality research is temporarily unavailable." : error.message }, { status });
  }
});
