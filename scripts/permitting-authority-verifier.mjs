#!/usr/bin/env node
// Authority verifier — the last automation gate. Locality offices arrive from
// the seed scan at authority_verification_status 'needs_verification'; nothing
// ever promotes them, so every resolved address dead-ends in human review.
//
// This worker applies the same evidence guards the manual verifyEvidence path
// checks (official source, quoted responsibility, explicit coverage) against
// the linked profile's office_research.roles and promotes evidence-backed
// offices to staff_verified with verified_by 'evidence-pipeline' — the status
// the resolver's verified_roles / apply_allowed gate already accepts.
//
// All-or-nothing per office: EVERY role in authority_roles must carry passing
// evidence or the office stays needs_verification and gets
// auto_verification_gaps + unproven_roles written for the (<1%) review list.
// That mirrors the resolver's own .every(role => AUTHORITY_ROLES.has(role))
// check — a partially-evidenced office can never satisfy the gate anyway.
//
// Mirror-first: reads localities + state profile mirrors, CAS-writes through
// entity_updateMany {id,updated_date}, then mirrorApply so the fleet sees it.
//
// Usage: node scripts/permitting-authority-verifier.mjs [--once]
//        [--slice i --slices n] [--delay-ms 900]
// Emits auth_verify_* stages to .live-events.jsonl.
import { EVENTS_PATH } from './lib/events-path.mjs';
import { openSync, writeFileSync, readFileSync, appendFileSync, statSync, mkdirSync, readdirSync, renameSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { normalizePermitJurisdictionName } from '../src/components/permitting/jurisdictionPermitBridge.js';
import { mirrorRead, getMirror, mirrorGet, mirrorApply } from './lib/entity-mirror.mjs';
import { drainTriggers } from './lib/event-tail.mjs';
import { enqueue, deepEqual, outboxDepth } from './lib/outbox.mjs';
import { permitCreds } from './lib/permit-creds.mjs';
import { ohioCertifiedDept, kyElectricalRoster } from './lib/rosters/certified-depts.mjs';
import { paceCall, reportCallCost } from './lib/read-ledger.mjs';
import { waitWhilePaused, heartbeat } from './lib/server-control.mjs';
import { buildIdentityIndex, withUnionResearch } from './lib/profile-identity.mjs';
import { sourcePageIdentityVerdict } from './lib/office-research.mjs';
import { readCooldowns, tierExhausted, tiersDone, RESEARCH_GEN, claim, releaseClaim } from './lib/research-claims.mjs';
import { cleanOfficeName, isGenericOfficeName, isNonPermitOfficeName, isPlaceholderOffice, isConcatenatedOfficeName, isSeedTemplateOfficeName } from './lib/office-name-clean.mjs';
import { appendCandidates, verdictMap, pendingCandidates, boundCandidateHash, vkey, resolveJudged, promotable } from './lib/promote-judge.mjs';
import { researchDirectory, writeResearchDirectory } from './lib/permit-research-layers.mjs';
import { addBoostsOnce } from './lib/research-boost.mjs';
import { buildResolutionPatch, validateResolutionPatch } from './lib/needs-review-adjudication.mjs';
import { matchingArchiveFor } from './lib/office-archive.mjs';
import { buildCountyOfficeIndex, countyProvidersFor, countyCoverageForOffice, coverageVerdicts } from './lib/county-cascade.mjs';
import { loadOfficeState, flushOfficeStateRecords } from './lib/verify-office-state.mjs';
import { runReviewRecyclePass, isFinalReviewFailure, recycleDisplayState } from './lib/review-recycling.mjs';

const APP = '68dfcc5e57bbbc35387da97c';
const FN = `https://base44.app/api/apps/${APP}/functions`;
const args = process.argv.slice(2);

// Canonical authority-role vocabulary — staffEntityWrite validates
// PermitLineItem.office_types against this set. Office records also carry
// display labels in office_type/office_types ("Permitting", "Building"), so
// line creates must derive types from authority_roles, never the labels.
const KNOWN_ROLE_SET = new Set(['sign_permit', 'zoning', 'building', 'electrical', 'electrical_permit', 'electrical_inspection', 'right_of_way', 'historic_review', 'planning', 'transportation', 'other']);
const ONCE = args.includes('--once');
const SLICE = args.includes('--slice') ? Number(args[args.indexOf('--slice') + 1]) : 0;
const SLICES = args.includes('--slices') ? Number(args[args.indexOf('--slices') + 1]) : 1;
// Independent scaled instances share the whole candidate list and claim
// localities atomically. --slice/--slices remains for manual partitioned runs;
// --instance only names this process for events, heartbeats, and ledger duty.
const INSTANCE = args.includes('--instance') ? Number(args[args.indexOf('--instance') + 1]) : SLICE;
const WORKER_NAME = INSTANCE === 0 ? 'authority-verifier' : `authority-verifier-${INSTANCE}`;
const DELAY = args.includes('--delay-ms') ? Number(args[args.indexOf('--delay-ms') + 1]) : 900;
// Feedback throttle: the verifier is the largest priority-write producer.
// When the write outbox is deep, slow production rather than letting an
// unbounded local queue pretend progress happened; as the flusher catches up
// the verifier automatically returns to full speed.
const writeBacklogDelay = (ms) => {
  const d = outboxDepth();
  return d >= 2500 ? ms * 3 : d >= 1000 ? ms * 2 : ms;
};
const PASS_SLEEP = 10 * 60 * 1000;
// Verification is overwhelmingly network-bound (adversarial evidence
// re-fetches) plus outbox-depth waits. Locality-level concurrency overlaps
// those waits while all mutation remains in this single Node process.
const VERIFY_CONCURRENCY = Math.max(1, Math.min(16, Number(args.includes('--concurrency') ? args[args.indexOf('--concurrency') + 1] : process.env.PERMIT_VERIFY_CONCURRENCY || 8) || 8));
const DRY = args.includes('--dry-run');
const EVENTS = EVENTS_PATH;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── app plumbing ──
let token = '';
async function freshToken() {
  for (let i = 0; i < 5; i += 1) {
    const t = await fetch(`${FN}/verifyLogin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: permitCreds().user, password: permitCreds().pass }) }).then((r) => r.json()).catch(() => null);
    if (t?.token) { token = t.token; return; }
    await sleep(3000 + i * 3000);
  }
  throw new Error('login failed');
}
async function call(fn, body, retried = false, serverRetry = 0) {
  if (!token) await freshToken();
  await paceCall(fn);
  const r = await fetch(`${FN}/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_token: token, ...body }) });
  if ((r.status === 401 || r.status === 403) && !retried) { await freshToken(); return call(fn, body, true); }
  const j = await r.json().catch(() => ({}));
  reportCallCost(j?.entity_calls);
  if (r.status === 429 || j?.error === 'traffic volume') { await sleep(4000); return call(fn, body, retried, serverRetry); }
  if ((r.status >= 500 || j?.error === 'user-exception') && serverRetry < 6) {
    await sleep(3000 * (serverRetry + 1));
    return call(fn, body, retried, serverRetry + 1);
  }
  if (!r.ok || j?.error) throw new Error(`${fn} HTTP ${r.status}: ${JSON.stringify(j).slice(0, 160)}`);
  return j;
}

const evFd = openSync(EVENTS, 'a');
const emit = (e) => { try { writeFileSync(evFd, JSON.stringify({ t: Date.now(), worker: `authverif${INSTANCE}`, ...e }) + '\n', { flag: 'a' }); } catch {} };

// ── verification ledger (OPERATIONS_MASTERPLAN §1E) ─────────────────────
// verification-ledger.json is rewritten at the end of every pass: the
// fleet's position for the dashboard/status, the gap-reason breakdown, and
// the held (needs_review) list Brett clears by hand.
const LEDGER_FILE = '.audit-work/verification-ledger.json';
const OFFICE_STATE_FILE = '.audit-work/verify-office-state.json';
const PROMOTIONS_LOG = '.audit-work/verify-promotions.jsonl';
const CASCADE_LOG = '.audit-work/county-cascade.jsonl';
const REVIEW_ATTEMPTS = 20; // strikes before an office is held — and even then
// only once its locality's research tiers are exhausted (research-claims.mjs).
// ...spread out — an attempt counts only once per ATTEMPT_SPACING so
// restart-bunched passes re-judging the SAME research can't burn strikes
// while new research is still flowing in.
const ATTEMPT_SPACING_MS = 1 * 3600e3;
const GAP_CATEGORY = {
  no_official_source: 'unofficial_source',
  wrong_jurisdiction_source: 'wrong_jurisdiction_source',
  no_responsibility_quote: 'no_quote',
  quote_off_topic: 'no_quote',
  county_not_unincorporated: 'county_scope',
  non_permit_office: 'non_permit_body',
  research_denied: 'no_role_match',
  role_office_mismatch: 'no_role_match',
  role_keyword_missing: 'no_quote',
  office_name_junk: 'no_role_match',
  office_name_absent_from_evidence: 'no_role_match',
  unknown_role: 'no_role_match',
  no_research_entry: 'no_research',
  research_unknown: 'no_research',
};
const gapCat = (reason) => GAP_CATEGORY[reason] || 'other';
const readControl = () => readJSON('.audit-work/server-control.json', {});
const readJSON = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };

// Per-office state is shared through lib/verify-office-state.mjs: legacy
// monolith as migration input, per-office shards as the live write units.
// Researchers, adjudication, the controller, and this verifier all read the
// same merged view so recycling state can never strand in an invisible shard.

// ── evidence guards (mirroring verifyEvidence's checks, adapted for
//    research-extracted roles rather than staff-selected page quotes) ──
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const clean = (s) => String(s || '').trim();

const REJECT_HOST = /facebook|linkedin|twitter|instagram|yelp|wikipedia|blogspot|wordpress|wixsite|weebly|squarespace|google\.com|mapquest|zoominfo|yellowpages|manta|patch\.com|nextdoor/i;
const NOT_FOUND = /information not found|not available|unknown/i;
const STOP_WORDS = new Set(['city', 'township', 'village', 'of', 'the', 'county', 'town', 'oh', 'ky', 'ohio', 'kentucky', 'new', 'north', 'south', 'east', 'west', 'upper', 'lower']);
const nameTokens = (n) => norm(n).split(' ').filter((t) => t.length >= 4 && !STOP_WORDS.has(t));
export function isOfficialSource(url, profile) {
  const u = clean(url);
  if (!/^https?:\/\//i.test(u) || REJECT_HOST.test(u) || NOT_FOUND.test(u)) return false;
  const host = u.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase().replace(/^www\./, '');
  if (/\.gov$|\.us$|\.oh\.us$|\.ky\.us$|ohio\.gov$|kentucky\.gov$|ky\.gov$/i.test(host)) return true;
  for (const site of [profile?.website_url, profile?.permitting_url]) {
    const h = clean(site).replace(/^https?:\/\//i, '').split('/')[0].toLowerCase().replace(/^www\./, '');
    if (h && (host === h || host.endsWith(`.${h}`) || h.endsWith(`.${host}`))) return true;
  }
  // Jurisdiction-name domain — how a human recognizes "cityofdayton.org".
  const compact = host.replace(/[^a-z0-9]/g, '');
  return [...nameTokens(profile?.name), ...nameTokens(profile?.county_name)].some((t) => compact.includes(t));
}
// Per-role evidence verdict for one research entry (already applicability-positive).
// The quote-shape vocabulary lives in scripts/lib/evidence-shape.mjs — shared
// with the extraction pipeline so researchers aim at exactly what passes here.
import { quoteEvidences, RESP_VERB } from './lib/evidence-shape.mjs';
// Role↔office coherence: extraction stamps one page's office (zoning contact,
// license bureau) onto every role. An entry may claim electrical for a zoning
// inspector — incoherent unless the office name fits the role's department
// family or the quote itself names the function.
// (no bare "department|office|city|county" — every office name carries those;
// coherence must come from role-family words or the quote naming the function)
const ROLE_DEPT = {
  sign_permit: /sign|zoning|planning|building|development|community|permit|code|inspect|engineer|administ|clerk|commission/i,
  zoning: /zoning|planning|building|development|community|permit|code|inspect|commission|administ|clerk/i,
  building: /building|housing|planning|development|community|permit|code|inspect|zoning|certified/i,
  electrical_permit: /electr|building|housing|development|community|code|certified|division of industrial|dhbc/i,
  electrical_inspection: /electr|building|housing|development|community|code|certified|division of industrial|dhbc/i,
  right_of_way: /street|road|engineer|public works|service|utility|highway|right|way/i,
  historic_review: /historic|preserv|landmark|architectural|design|certified local/i,
};
const ROLE_FUNC = {
  sign_permit: /sign/i, zoning: /zoning|land use|plat|subdivis/i, building: /building|construct|permit/i,
  electrical_permit: /electr/i, electrical_inspection: /electr/i,
  right_of_way: /right.?of.?way|road|street|encroach|highway/i, historic_review: /historic|preserv|landmark|architectural/i,
};
// Bodies that never issue sign/zoning/building/electrical/ROW/historic permits.
// "Community Corrections Planning Board" passed the zoning dept check on the
// word "Planning" and was promoted as three townships' zoning office.
const NON_PERMIT_BODY = /correction|probation|parole|\btax\b|taxation|auditor|treasurer|sheriff|police|court|coroner|recorder|prosecutor|library|school|cemetery|senior|veteran|election|board of health|health (dep|dist)|animal|dog warden|jail|\b911\b|\bems\b|emergency management|soil (and|&) water|job and family|children services|mental health|developmental disabilit/i;
export function roleEvidence(role, entry, profile) {
  const gaps = [];
  const src = clean(entry?.official_source_url);
  if (!src || !isOfficialSource(src, profile)) gaps.push(`${role}:no_official_source`);
  const q = clean(entry?.responsibility_quote);
  if (!q || q.length < 20 || NOT_FOUND.test(q)) gaps.push(`${role}:no_responsibility_quote`);
  else if (!quoteEvidences(q)) gaps.push(`${role}:quote_off_topic`);
  const on = clean(entry?.office_name);
  if (on && NON_PERMIT_BODY.test(on)) gaps.push(`${role}:non_permit_office`);
  if (on && ROLE_DEPT[role] && !ROLE_DEPT[role].test(on) && !ROLE_FUNC[role]?.test(q)) gaps.push(`${role}:role_office_mismatch`);
  // County roles must be unincorporated-only — the "never combine" rule.
  // Ohio counties' unincorporated territory IS the townships, and county sites
  // phrase scope as "outside city limits" or put it inside the quote itself —
  // accept every honest spelling of county-scope, never a municipal claim.
  if (profile?.type === 'county') {
    const SCOPE_OK = /unincorporated|township|outside.{0,30}(city|village|incorporat|municipal)|rural|county.?wide|all areas|entire county/i;
    const area = `${clean(entry?.service_area)} ${clean(entry?.applicability)}`.toLowerCase();
    if (area && !SCOPE_OK.test(area) && !SCOPE_OK.test(clean(entry?.responsibility_quote))) gaps.push(`${role}:county_not_unincorporated`);
  }
  return gaps;
}
// One research role entry supplies one role's evidence for one office.
// Direct path: provider names must substring-match. Stub offices ("Zoning
// authority", "Sign permit issuer", "City of <Jurisdiction>") carry a role
// but no real provider name — county-administered / shared-service research
// (joint planning commissions, county building depts serving villages)
// can never substring-match those, so they blocked forever with no gap
// recorded. Fallback accepts research that is tagged county-administered,
// names the parent county, or names the jurisdiction itself. roleEvidence()
// gates (official URL, quote, county-unincorporated) still apply downstream.
const STUB_OFFICE = /sign permit issuer|zoning authority|building dept|permit office|permits?|government|jurisdiction|municipal|permitting/;
function isStubOffice(officeName, locName) {
  const key = norm(officeName), locKey = norm(locName);
  return !key || (locKey && key.includes(locKey)) || STUB_OFFICE.test(key);
}
// Extraction noise can role-type a page's office_name wrong (a zoning
// quote scraped off a police page). Wrong-domain providers can't carry
// permitting roles — filtering them keeps role-attribution honest.
const WRONG_DEPT = /police|fire\b|ems\b|sheriff|water\b|sewer|utility|sanitation|parks?\b|recreation|library|school|cemetery|transit|ambulance/i;
// Evidence lookup, three levels (fixed 2026-11-26 — record names drifted
// from research names, so ~1/3 of verified offices found no evidence at all):
//   L1 office_id — future research may stamp the office record it describes;
//   L2 cleaned/normalized name + aliases — match BOTH the entry's
//      office_name and its label, against the raw and cleaned office name;
//   L3 profile union — every same-role entry in the profile (minus
//      wrong-domain providers). Candidates only: the tightened check below
//      still requires the office name in the quote or the entry name.
export function researchForOffice(profile, officeName, loc, officeRoles = [], officeId = null, countyProfile = null) {
  const roles = Array.isArray(profile?.office_research?.roles) ? profile.office_research.roles : [];
  // Provider-county profiles: a village office named "X County Building
  // Department" is county-administered — its evidence was researched on the
  // parent county's profile, which the own-profile lookup can never see.
  const countyRoles = countyProfile && countyProfile !== profile
    ? (Array.isArray(countyProfile?.office_research?.roles) ? countyProfile.office_research.roles : []) : [];
  // L1 — research stamped with the office record id.
  if (officeId) {
    const byId = roles.filter((r) => r?.office_id && r.office_id === officeId);
    if (byId.length) return byId;
  }
  // L2 — name/alias, trying the entry's office_name AND label, in the own
  // profile and the county profile's research. An exact normalized match in
  // either pool outranks a substring containment in the other — "Test County
  // Building Department" is the county entry verbatim, not the village's own
  // "Building Department" which merely sits inside the longer name.
  const keys = new Set([norm(officeName), norm(cleanOfficeName(officeName).clean)].filter(Boolean));
  const namesOf = (r) => [r?.office_name, r?.label].map(norm).filter(Boolean);
  const exactHit = (r) => namesOf(r).some((rn) => keys.has(rn));
  const nameHit = (r) => namesOf(r).some((rn) => [...keys].some((k) => rn === k || rn.includes(k) || k.includes(rn)));
  const exact = [...roles.filter(exactHit), ...countyRoles.filter(exactHit)];
  if (exact.length) return exact;
  const hits = roles.filter(nameHit);
  if (hits.length) return hits;
  const countyHits = countyRoles.filter(nameHit);
  if (countyHits.length) return countyHits;
  // Stub offices: county-administered / shared-service / loc-named loose
  // match (unchanged — see block comment above).
  let loose = [];
  if (isStubOffice(officeName, loc?.name)) {
    const countyToks = nameTokens(profile?.county_name || loc?.parent_county_name || loc?.county_name || '');
    const locToks = nameTokens(loc?.name || '');
    loose = roles.filter((r) => {
      const rn = norm(r?.office_name || r?.label);
      if (!rn) return false;
      if (/county.administered|county.wide|unincorporated/i.test(`${r?.service_area || ''} ${r?.notes || ''}`)) return true;
      if (countyToks.length && countyToks.every((t) => rn.includes(t))) return true;
      if (locToks.length && locToks.every((t) => rn.includes(t))) return true;
      return false;
    });
    if (loose.length) return loose;
  }
  // L3 — profile union (+ county union): a same-role entry IS the discovered
  // authority for a stub, and a candidate for a drifted real name. The
  // strict check gates misattribution (office name must appear in the quote
  // or the entry name).
  if (officeRoles.length) {
    const byRole = [...roles, ...countyRoles].filter((r) => officeRoles.includes(r?.role) && !WRONG_DEPT.test(String(r?.office_name || r?.label || '')));
    if (byRole.length) return byRole;
  }
  return loose;
}

// The strict bar: everything roleEvidence checks AND the quote carries the
// role's own keyword (the old OR-coherence let a dept word in the office NAME
// substitute for role evidence), AND the office's cleaned name isn't junk /
// generic / non-permit / placeholder, AND its distinctive tokens appear in
// the quote or in the entry's provider name (the alias path — a "Sign permit
// issuer" entry still counts when it names this office's real provider).
// A quote missing the role keyword may still be rescued by its own page:
// the role keyword in the URL path or the stored page title counts when the
// quote is a real responsibility sentence (permit/issue/review/administer/
// inspect/enforce verb, ≥40 chars — nav and title-only quotes never qualify)
// and the source is official. sign_permit is NOT rescued by a /zoning or
// /building path; electrical is not rescued by /building-inspections.
const urlPath = (u) => { try { return new URL(u).pathname; } catch { return String(u || ''); } };
export function strictRoleEvidence(role, entry, officeName, locName, profile) {
  const gaps = roleEvidence(role, entry, profile);
  const q = clean(entry?.responsibility_quote);
  let kwOk = !ROLE_FUNC[role] || ROLE_FUNC[role].test(q);
  if (!kwOk && ROLE_FUNC[role] && q.length >= 40 && RESP_VERB.test(q)) {
    const src = clean(entry?.official_source_url);
    if (src && isOfficialSource(src, profile) && (ROLE_FUNC[role].test(urlPath(src)) || ROLE_FUNC[role].test(clean(entry?.page_title) || clean(entry?.title)))) kwOk = true;
  }
  if (!kwOk) gaps.push(`${role}:role_keyword_missing`);
  const cname = cleanOfficeName(officeName).clean;
  if (isNonPermitOfficeName(officeName) || isConcatenatedOfficeName(officeName, locName)) {
    // Wrong-body junk (nav glue that names a real non-permit body, or a
    // fabricated concatenation composite) can never absorb permitting
    // evidence — no rename path exists for it.
    gaps.push(`${role}:office_name_junk`);
  } else if (!cname || isGenericOfficeName(cname) || isPlaceholderOffice(officeName, locName) || isSeedTemplateOfficeName(officeName, locName)) {
    // Stub/placeholder/seed-template records ("Sign permit issuer", "X County
    // Zoning office", "Ross Township Zoning Commission") are the designed
    // rename path: the record means "whoever administers this role here",
    // administers this role here", and promotion renames it to the evidenced
    // provider. Requiring the stub's own template words inside the evidence
    // is impossible by construction, so instead the ENTRY must name a real
    // provider — a junk/empty/generic provider leaves nothing to rename to
    // and the office stays unverifiable no matter how strong the quote is.
    // Every other gate (official source, quote shape, role keyword, county
    // scope, judge yes, live re-fetch) applies unchanged.
    const rawProvider = clean(entry?.office_name || entry?.label);
    const provider = cleanOfficeName(rawProvider).clean;
    const providerSolid = provider && !isGenericOfficeName(provider) && !isPlaceholderOffice(provider, locName) && !isNonPermitOfficeName(rawProvider) && !isConcatenatedOfficeName(rawProvider, locName);
    if (!providerSolid) gaps.push(`${role}:office_name_junk`);
    // No token-binding check here — unlike the named-office path there is no
    // fixed record identity to bind against (the rename IS the design), the
    // extraction window inherently pairs provider and quote, and real prose
    // rarely repeats the provider's full name inside the responsibility
    // sentence. The binding that matters is adjudicated by the judge and the
    // verbatim live re-fetch — both unchanged.
  } else {
    const toks = nameTokens(cname);
    if (toks.length) {
      const has = (hay) => { const h = ` ${norm(hay)} `; return toks.every((t) => h.includes(` ${t} `) || h.includes(t)); };
      if (!has(q) && !has(`${entry?.office_name || ''} ${entry?.label || ''}`)) gaps.push(`${role}:office_name_absent_from_evidence`);
    }
  }
  return gaps;
}

const AUTHORITY_ROLES = new Set(['sign_permit', 'zoning', 'building', 'electrical', 'electrical_permit', 'electrical_inspection', 'right_of_way', 'historic_review', 'planning', 'transportation', 'other']);

async function loadProfiles() {
  const [oh, ky] = await Promise.all([
    mirrorRead('profiles-oh.slim', 45 * 60 * 1000, async () => null),
    mirrorRead('profiles-ky.slim', 45 * 60 * 1000, async () => null),
  ]);
  const rows = [...(oh || []), ...(ky || [])];
  const byId = new Map(), byKey = new Map();
  for (const p of rows) {
    if (p?.id) byId.set(p.id, p);
    const k = `${p?.state}|${normalizePermitJurisdictionName(p?.name || '')}|${normalizePermitJurisdictionName(p?.county_name || '')}`;
    if (p?.name && !byKey.has(k)) byKey.set(k, p);
  }
  return { rows, byId, byKey, identity: buildIdentityIndex(rows) };
}
async function loadLocalities() {
  return (await mirrorRead('localities', 20 * 60 * 1000, async () => null)) || [];
}

// Provider-county index: `${state}|${norm(county name)}` → county profile.
// A village office named "X County Building Department" is county-administered
// — its evidence was researched on the county's profile, which its own
// linked profile never contains (the 650-office no_matching_entry class).
export function buildCountyIndex(rows) {
  const m = new Map();
  for (const p of rows || []) {
    if (String(p?.type) !== 'county' || !p?.name) continue;
    const k = `${String(p.state || '').toUpperCase().trim()}|${normalizePermitJurisdictionName(p.name)}`;
    const prev = m.get(k);
    if (!prev) { m.set(k, p); continue; }
    // Identity-equal county dupes carry research too (Darke County has an
    // 8-entry row and an empty one) — union the roles so the empty row
    // can't shadow the researched one.
    const extra = p.office_research?.roles || [];
    if (extra.length) m.set(k, { ...prev, office_research: { ...(prev.office_research || {}), roles: [...(prev.office_research?.roles || []), ...extra] } });
  }
  return m;
}
export function countyProfileFor(loc, countyIndex) {
  if (!loc || !countyIndex) return null;
  const st = String(loc.state || '').toUpperCase().trim();
  for (const part of String(loc.county_name || loc.parent_county_name || '').split('/')) {
    const hit = countyIndex.get(`${st}|${normalizePermitJurisdictionName(part.trim())}`);
    if (hit) return hit;
  }
  return null;
}

function profileFor(loc, idx) {
  if (loc.jurisdiction_profile_id && idx.byId.has(loc.jurisdiction_profile_id)) return idx.byId.get(loc.jurisdiction_profile_id);
  return idx.byKey.get(`${loc.state}|${normalizePermitJurisdictionName(loc.name || '')}|${normalizePermitJurisdictionName(loc.county_name || '')}`) ||
    idx.byKey.get(`${loc.state}|${normalizePermitJurisdictionName(loc.name || '')}|`) || null;
}

// Page text vs stored quote: research stored decoded text ("Planning & Zoning")
// while raw HTML carries entities ("&amp;") — undecoded, only ~1 in 70 live
// pages ever matched, so nothing was promoted. Decode entities, drop
// script/style, and fold smart quotes/dashes on both sides.
const decodeEntities = (s) => String(s || '')
  .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;|&rsquo;|&lsquo;/gi, "'").replace(/&ldquo;|&rdquo;/gi, '"')
  .replace(/&ndash;|&mdash;/gi, '-').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const comparableText = (s) => decodeEntities(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').toLowerCase().trim();
const pageText = (html) => comparableText(String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));

export function liveQuoteVerdict(source, quote) {
  if (source.status !== 'html') return source.status;
  const needle = comparableText(quote);
  return needle && source.text.includes(needle) ? 'live' : 'dead';
}

// Keep the current candidate stable while waiting for its judgment. Once
// rejected, it must not permanently hide another strictly eligible passage.
function chooseRoleCandidate(entries, verdictFor) {
  let first, pending;
  for (const e of entries) {
    first ??= e;
    const v = verdictFor(e);
    if (promotable(v) && v.url === clean(e.official_source_url) && v.entry_office_name === clean(e.office_name || e.label)) return e;
    if (!v) pending ??= e;
  }
  return pending || first;
}

// Verify-first is a priority lane, not a FIFO floodgate: when fresh county
// research is present it must outrank other fresh rows because one verified
// county provider can cascade into many townships. JavaScript's stable sort
// preserves the existing scan order inside each bucket.
export function prioritizeVerifyFirstLocalities(localities, first) {
  const key = (l) => `${String(l?.name || '').toLowerCase().trim()}|${String(l?.state || '').toUpperCase().trim()}`;
  const county = (l) => String(l?.jurisdiction_type || l?.type || '').toLowerCase() === 'county';
  return [...(localities || [])].sort((a, b) => {
    const af = first.has(key(a)), bf = first.has(key(b));
    if (af !== bf) return Number(bf) - Number(af);
    if (af && bf) return Number(county(b)) - Number(county(a));
    return 0;
  });
}

export function oldestPendingFirst(localities, st) {
  const oldest = new Map();
  for (const l of localities) {
    let at = Infinity;
    for (const o of l.offices || []) {
      if (!['needs_verification', 'needs_recheck'].includes(o?.authority_verification_status) || !o.authority_roles?.length) continue;
      const prior = st[`${l.id}:${o.id || o.name}`];
      at = Math.min(at, prior && prior.office_name === o.name ? Date.parse(prior.last_at) || 0 : 0);
    }
    oldest.set(l, at);
  }
  return [...localities].sort((a, b) => oldest.get(a) - oldest.get(b));
}

const RECYCLE_STAMP = '.audit-work/review-recycle-last.json';
let lastReviewRecycleAt = Number(readJSON(RECYCLE_STAMP, null)?.at) || 0;
const REVIEW_RECYCLE_PASS_MS = 5 * 60e3;

function recycleIfDue(localities) {
  if (INSTANCE !== 0 || DRY || Date.now() - lastReviewRecycleAt < REVIEW_RECYCLE_PASS_MS) return;
  lastReviewRecycleAt = Date.now();
  try {
    const recycle = runReviewRecyclePass({ localities: getMirror('localities')?.rows ?? localities, emit });
    writeFileSync(RECYCLE_STAMP, JSON.stringify({ at: lastReviewRecycleAt }));
    if (recycle.queued || recycle.feedback || recycle.passed || recycle.failed || recycle.timeouts) {
      emit({ stage: 'review_recycle_pass', ok: true, detail: `queued ${recycle.queued} boost(s)/${recycle.offices_queued} office(s) · feedback ${recycle.feedback} · passed ${recycle.passed} · failed ${recycle.failed} · final ${recycle.final_failures} · pending ${recycle.pending}` });
    }
  } catch (e) {
    emit({ stage: 'review_recycle_error', ok: false, detail: String(e?.message || e).slice(0, 160) });
  }
}

export async function pass(onlyNames = null) {
  const [idx, localityRows] = await Promise.all([loadProfiles(), loadLocalities()]);
  let localities = localityRows;
  const countyIndex = buildCountyIndex(idx.rows);
  const countyOfficeIndex = buildCountyOfficeIndex(localities);
  // promote_hold: strict-pass offices are CANDIDATES for the AI judge, not
  // promotions. Verdicts accumulate in judge-verdicts.jsonl; when the hold
  // lifts, promotion requires a 'yes' verdict per role on top of strict +
  // live re-fetch. If the judge is unreachable, candidates keep holding —
  // nothing ever promotes on the strict check alone anymore.
  const holdOn = readControl().promote_hold !== false;
  const judgeVerdicts = verdictMap();
  const judgeNoBoosts = []; // {locality_id, office_name, role} — 'no' verdicts needing re-research
  const judgeUnclearBoosts = []; // unclear verdicts — never promote, but target stronger evidence
  const pendingCands = pendingCandidates(); // dedupe repeated candidate emission
  const only = onlyNames ? new Set(onlyNames.map((h) => `${String(h.name || '').toLowerCase().trim()}|${String(h.state || '').toUpperCase().trim()}`)) : null;
  // Fresh-first ordering: enrichers append name|state to verify-first.jsonl
  // the moment evidence lands — re-judging those localities immediately cuts
  // promotion lag from a full scan position to seconds. Stale entries (>20m)
  // are dead weight; feed file self-trims.
  const first = new Set();
  const firstAt = new Map();
  try {
    const lines = readFileSync('.audit-work/verify-first.jsonl', 'utf8').trim().split('\n');
    const fresh = [];
    for (const l of lines) {
      try {
        const e = JSON.parse(l);
        if (Date.now() - (e.at || 0) < 20 * 60e3) {
          const k = `${String(e.name || '').toLowerCase().trim()}|${String(e.state || '').toUpperCase().trim()}`;
          first.add(k);
          firstAt.set(k, Math.max(firstAt.get(k) || 0, e.at || 0));
          fresh.push(l);
        }
      } catch {}
    }
    if (lines.length > 400 || fresh.length !== lines.length) writeFileSync('.audit-work/verify-first.jsonl', fresh.slice(-300).join('\n') + (fresh.length ? '\n' : ''));
  } catch {}
  if (only && first.size) localities = prioritizeVerifyFirstLocalities(localities, first);
  emit({ stage: 'auth_verify_pass', detail: `${localities.length} localities · ${idx.rows.length} profiles${first.size ? ` · ${first.size} verify-first` : ''}` });
  let promoted = 0, gapped = 0, wrote = 0, scanned = 0, cascadeRoles = 0, cascadeOffices = 0;
  const passStart = Date.now();
  // Office-state ledger: per-office failure state persists across passes so
  // attempt counts and the held-review list survive restarts.
  recycleIfDue(localities);
  const officeState = loadOfficeState();
  const st = officeState.offices;
  if (!only) localities = prioritizeVerifyFirstLocalities(oldestPendingFirst(localities, st), first);
  const dirtyOfficeKeys = new Set();
  const recordOffice = (loc, o, outcome) => {
    const k = `${loc.id}:${o.id || o.name}`;
    dirtyOfficeKeys.add(k);
    const prev = st[k] || { attempts: 0 };
    const earns = outcome.countAttempt && Date.now() - (prev.last_attempt_at || 0) >= ATTEMPT_SPACING_MS;
    st[k] = {
      ...prev, // recycling rounds/history/user feedback survive rewrites
      locality_id: loc.id, jurisdiction: `${loc.name}, ${loc.state}`, office_id: o.id || null, office_name: o.name,
      status: outcome.status, reasons: outcome.reasons || [], missing_roles: outcome.missing || [], verification_gaps: outcome.gaps || [],
      attempts: ['staff_verified', 'covered_elsewhere'].includes(outcome.status) ? 0 : (earns ? (prev.attempts || 0) + 1 : (prev.attempts || 0)),
      last_attempt_at: earns ? Date.now() : (prev.last_attempt_at || 0),
      last_at: new Date().toISOString(),
    };
  };
  const hash = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 0);
  let scannedLocs = 0, completedLocs = 0, failedLocs = 0;
  const localityLatency = [];
  // The pass body is one async unit per locality. Node stays single-threaded
  // for mirror/object mutation, but the 15s evidence re-fetches and adaptive
  // outbox sleeps overlap instead of serializing nine thousand offices.
  const processLocality = async (loc) => {
    const locStart = Date.now();
    scannedLocs++;
    // Tombstoned rows (duplicate_of set) are dead — relink/researchers skip
    // them already; scanning their offices wastes pass time and counts dead
    // offices in the ledger.
    if (loc?.duplicate_of) return;
    if (only && !only.has(`${String(loc.name || '').toLowerCase().trim()}|${String(loc.state || '').toUpperCase().trim()}`)) return;
    if (SLICES > 1 && Math.abs(hash(loc.id)) % SLICES !== SLICE) return;
    const offices = Array.isArray(loc.offices) ? loc.offices : [];
    const candidates = offices.filter((o) => (o?.authority_verification_status === 'needs_verification' || o?.authority_verification_status === 'needs_recheck') && Array.isArray(o?.authority_roles) && o.authority_roles.length);
    if (!candidates.length) return;
    // Locality-wide atomic claim: verification mutates the locality's whole
    // offices[] array, so locality (not individual office) is the correct
    // no-overlap unit for independent verifier processes.
    const verifyClaimKey = `verify-${loc.id}`;
    if (!claim(verifyClaimKey, WORKER_NAME)) return;
    try {
    const profile = profileFor(loc, idx);
    if (!profile) { for (const o of candidates) recordOffice(loc, o, { status: 'needs_verification', reasons: ['no_profile'], missing: o.authority_roles }); return; } // no repository identity — the sweep/research pipeline owns that gap
    // Research union: the linked profile's roles PLUS every identity-equal
    // profile's (historical dupes carry research too), deduped role+url+quote.
    const researchProfile = withUnionResearch(idx.identity, profile);
    const countyProfile = countyProfileFor(loc, countyIndex);
    let changed = false;
    const okList = [];
    // County-provider cascade, before ordinary positive verification. This is
    // deliberately narrower than adjudication: the county office must already
    // be staff_verified for the exact role AND its evidence must name this
    // jurisdiction verbatim. A successful cascade uses the adjudication patch
    // shape (not_applicable_roles metadata + archive snapshot when empty).
    let workingLive = { ...loc, offices: offices.map((o) => ({ ...o })) };
    const cascadeList = [];
    const countyProviders = countyProvidersFor(loc, countyOfficeIndex);
    if (countyProfile && countyProviders.length) {
      for (const cand of [...workingLive.offices]) {
        if ((cand?.authority_verification_status !== 'needs_verification' && cand?.authority_verification_status !== 'needs_recheck') || !Array.isArray(cand?.authority_roles) || !cand.authority_roles.length) continue;
        // Archive tombstones are authoritative even when a stale writer left a
        // matching office in the active array; retired offices are never targets.
        if (matchingArchiveFor(cand, workingLive.archived_offices)) continue;
        const coverage = countyCoverageForOffice({ loc, office: cand, providers: countyProviders, countyProfile });
        for (const verdict of coverageVerdicts(coverage)) {
          const targetId = cand.id || cand.name;
          const patch = buildResolutionPatch(workingLive, targetId, verdict, { by: 'authority-verifier-county-cascade' });
          const valid = patch?.data ? validateResolutionPatch(workingLive, targetId, verdict, patch) : { ok: false, errors: [patch?.error || 'no patch'] };
          if (!valid.ok) {
            emit({ stage: 'auth_verify_cascade_reject', jurisdiction: `${loc.name}, ${loc.state}`, detail: `${cand.name}: ${valid.errors.slice(0, 2).join('; ')}`.slice(0, 180) });
            continue;
          }
          workingLive = { ...workingLive, ...patch.data };
          cascadeList.push({
            office: cand.name, office_id: cand.id || null, roles: [...verdict.roles_resolved],
            covering_office: verdict.covering_office_name, source_url: verdict.covering_source_url || null,
            cascade_tier: verdict.cascade_tier || 'verbatim_jurisdiction',
            evidence: verdict.evidence_quotes || [], archived: Boolean(patch.archived),
          });
          cascadeOffices += 1; cascadeRoles += verdict.roles_resolved.length; changed = true;
        }
      }
    }
    const next = workingLive.offices;
    for (const o of next) {
      if ((o?.authority_verification_status !== 'needs_verification' && o?.authority_verification_status !== 'needs_recheck') || !Array.isArray(o?.authority_roles) || !o.authority_roles.length) continue;
      if (matchingArchiveFor(o, workingLive.archived_offices)) continue;
      scanned += 1;
      const hits = researchForOffice(researchProfile, o.name, loc, o.authority_roles, o.id, countyProfile);
      // Research hasn't reached this office yet — WIP, not a gap. Recorded
      // as no_research but no attempt is burned (nothing evaluated).
      if (!hits.length) { recordOffice(loc, o, { status: 'needs_verification', reasons: ['no_research'], missing: o.authority_roles }); continue; }
      // Repair model: the seed bridge claimed every researched role including
      // 'unknown'/'not_applicable_candidate' entries. Keep only roles carrying
      // a potentially_applicable entry that passes the evidence guards;
      // denied/unproven roles move to unproven_roles + auto_verification_gaps
      // for the (<1%) review list. An office whose entire set is unproven
      // stays needs_verification — it contributes nothing to apply_allowed.
      const proven = [], trimmed = [];
      const passingEntries = {};
      const hashFor = (role, e = passingEntries[role]) => boundCandidateHash({ locality_id: loc.id, office_id: o.id, role,
        quote: clean(e.responsibility_quote), url: clean(e.official_source_url), entry_office_name: clean(e.office_name || e.label) || null }, pendingCands);
      const tiers = {};
      for (const r of o.authority_roles) {
        if (!AUTHORITY_ROLES.has(r)) { trimmed.push(`${r}:unknown_role`); continue; }
        const entries = hits.filter((h) => h?.role === r);
        const denied = entries.length && entries.every((e) => String(e?.applicability) === 'not_applicable_candidate');
        if (denied) { trimmed.push(`${r}:research_denied`); continue; }
        const eligible = entries.filter((e) => String(e?.applicability) === 'potentially_applicable' && strictRoleEvidence(r, e, o.name, loc?.name, profile).length === 0);
        const passing = chooseRoleCandidate(eligible, (e) => judgeVerdicts.get(vkey(o.id, r, hashFor(r, e))));
        if (passing) {
          proven.push(r); passingEntries[r] = passing;
          // MP-5.2 — corroboration tier: distinct evidence hosts backing
          // this role. ≥2 sources = corroborated; 1 = single-source.
          const hosts = new Set(entries.filter((e) => String(e?.applicability) === 'potentially_applicable')
            .map((e) => { try { return new URL(e.official_source_url).host.toLowerCase().replace(/^www\./, ''); } catch { return null; } }).filter(Boolean));
          // MP-4.3 roster corroboration — an OH BBS-certified dept is a
          // second source for its own roles; KY electrical roles carry the
          // DHBC structural fact (all KY electrical inspection is by
          // state-certified inspectors).
          if (String(profile.state || '').toUpperCase() === 'OH' && ohioCertifiedDept(profile.name)) hosts.add('ohio-bbs-cert');
          if (String(profile.state || '').toUpperCase() === 'KY' && /electric/i.test(r)) hosts.add('ky-dhbc');
          tiers[r] = hosts.size >= 2 ? 'verified' : 'single_source';
          // judge_prompt_v3 enforcement-as-authority — a yes that leans on
          // enforcement-of-the-governing-code language is real evidence but
          // carries the enforcement/issuance ambiguity Brett accepted. Cap it
          // at single_source no matter how many hosts echo it, so the app
          // never displays it as corroborated-verified.
          const jvr = judgeVerdicts.get(vkey(o.id, r, hashFor(r)));
          if (jvr?.evidence_strength === 'enforcement_only') tiers[r] = 'single_source';
          continue;
        }
        const applicable = entries.find((e) => String(e?.applicability) === 'potentially_applicable');
        if (applicable) trimmed.push(...strictRoleEvidence(r, applicable, o.name, loc?.name, profile));
        else trimmed.push(`${r}:${entries.length ? 'research_unknown' : 'no_research_entry'}`);
      }
      if (proven.length) {
        // MP-5.1 adversarial re-fetch — before promoting, re-GET each distinct
        // evidence URL and require the quote verbatim in live page text. A
        // stale/404/moved source demotes that role to `stale_source` instead
        // of stamping verification on evidence that no longer exists.
        const checked = new Map(); // cache the source, not another role's quote verdict
        const stillProven = [];
        for (const r of proven) {
          const e = passingEntries[r] || {};
          const url = clean(e.official_source_url);
          const quote = clean(e.responsibility_quote);
          if (!url || !quote) { trimmed.push(`${r}:stale_source`); continue; }
          if (!checked.has(url)) {
            let source = { status: 'dead' };
            try {
              // Browser UA — com.ohio.gov and similar .gov hosts 404 bot UAs,
              // which stale_source-demoted live BBS roster evidence. A human
              // sees this page, so the check must fetch what a human gets.
              const resp = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' } });
              if (resp.ok) {
                const ct = String(resp.headers.get('content-type') || '');
                // Binary source (PDF roster like the OH BBS certified list):
                // verbatim-quote can't apply to a compressed stream — the
                // claim was verified by harvest-time parse of THIS document,
                // so document liveness is the correct residual check.
                if (/pdf|octet-stream/i.test(ct) || (/\.pdf([?#]|$)/i.test(url) && !/html/i.test(ct))) source = { status: 'live' };
                else {
                  const html = await resp.text();
                  const sourceIdentity = { name: loc.name, type: loc.jurisdiction_type || profile.type };
                  source = sourcePageIdentityVerdict(html, sourceIdentity, { brandingOnly: true }) === 'mismatch'
                    ? { status: 'wrong_jurisdiction_source' } : { status: 'html', text: pageText(html) };
                }
              }
            } catch {}
            checked.set(url, source);
          }
          const verdict = liveQuoteVerdict(checked.get(url), quote);
          if (verdict === 'live') stillProven.push(r);
          else trimmed.push(`${r}:${verdict === 'wrong_jurisdiction_source' ? verdict : 'stale_source'}`);
        }
        proven.length = 0; proven.push(...stillProven);
      }
      if (proven.length) {
        // Judge gate — a strict pass makes these roles CANDIDATES, not
        // promotions. The AI promotion judge decides per-role; nothing
        // promotes on the strict check alone.
        const fresh = proven.map((r) => {
          const e = passingEntries[r] || {};
          return { role: r, entry_office_name: clean(e.office_name || e.label), quote: clean(e.responsibility_quote), url: clean(e.official_source_url) };
        });
        // Verdicts key on office|role|evidence-hash — new research produces a
        // new hash and gets re-judged instead of inheriting a stale verdict.
        const toQueue = fresh.filter((r) => !pendingCands.has(vkey(o.id, r.role, hashFor(r.role))));
        if (toQueue.length) {
          const vfAt = firstAt.get(`${String(loc.name || '').toLowerCase().trim()}|${String(loc.state || '').toUpperCase().trim()}`);
          appendCandidates(loc, o, toQueue, { pending: pendingCands, evidence_at: vfAt ? new Date(vfAt).toISOString() : null });
        }
        const dj = resolveJudged(o.id, proven, hashFor, judgeVerdicts);
        // Verdict-driven research boosts are not promotions: create them even
        // while promote_hold is on so no/unclear evidence starts improving
        // before the promotion gate opens.
        for (const b of dj.noBoosts) judgeNoBoosts.push({ locality_id: loc.id, jurisdiction: loc.name, state: loc.state, office_name: o.name, role: b.role, reason: b.reason });
        for (const b of dj.unclearBoosts || []) judgeUnclearBoosts.push({ locality_id: loc.id, jurisdiction: loc.name, state: loc.state, office_name: o.name, role: b.role, reason: b.reason, cand_hash: b.cand_hash });
        if (holdOn) {
          recordOffice(loc, o, { status: o.authority_verification_status === 'needs_recheck' ? 'needs_recheck' : 'needs_verification', reasons: ['promote_hold'], missing: [] });
          continue;
        }
        trimmed.push(...dj.gaps);
        proven.length = 0; proven.push(...dj.judged);
      }
      if (proven.length) {
        const entry = passingEntries[proven[0]];
        const providerName = clean(entry?.office_name || entry?.label);
        let promotedName = o.name;
        // Stub names ("Zoning authority", "City of <Jurisdiction>", role
        // templates like "Right-of-way authority") carry no real provider
        // identity — upgrade to the judged/researched provider name so the
        // app shows who actually administers the role.
        if (providerName && (isStubOffice(o.name, loc?.name) || isPlaceholderOffice(o.name, loc?.name)) && norm(providerName) !== norm(o.name)) {
          const v0 = judgeVerdicts.get(vkey(o.id, proven[0], hashFor(proven[0])));
          promotedName = v0?.provider && norm(v0.provider) === norm(providerName) ? v0.provider : providerName;
        }
        if (matchingArchiveFor({ ...o, name: promotedName, authority_roles: proven }, workingLive.archived_offices)) continue;
        o.name = promotedName;
        o.authority_roles = proven;
        // keep display labels consistent with the repaired role set
        const RT = { sign_permit: 'Sign permit', zoning: 'Zoning', building: 'Building', electrical: 'Electrical', electrical_permit: 'Electrical permit', electrical_inspection: 'Electrical inspection', right_of_way: 'Right of way', historic_review: 'Historic review', planning: 'Planning', transportation: 'Transportation', other: 'Permitting' };
        if (Array.isArray(o.office_types)) o.office_types = proven.map((r) => RT[r] || r);
        if (o.office_type) o.office_type = RT[proven[0]] || o.office_type;
        o.authority_verification_status = 'staff_verified';
        delete o.recheck_reason; delete o.recheck_at; // re-proven — the needs_recheck label clears
        o.verified_by = 'evidence-pipeline';
        o.verified_at = new Date().toISOString();
        // Canonical strict-era stamp used by the ai-auditor breaker. Legacy
        // rows only have verified_at (or neither); new promotions must carry
        // the explicit authority_* field so the breaker can distinguish them.
        o.authority_verified_at = o.verified_at;
        o.authority_verified_by = 'evidence-pipeline';
        // MP-5.2 — office-level tier: 'verified' only when EVERY proven role
        // has ≥2 distinct evidence hosts.
        const enforcement = proven.filter((r) => judgeVerdicts.get(vkey(o.id, r, hashFor(r)))?.evidence_strength === 'enforcement_only');
        o.enforcement_only_roles = enforcement;
        const tierList = proven.map((r) => tiers[r] || 'single_source');
        o.corroboration_tier = tierList.every((t) => t === 'verified') ? 'verified' : 'single_source';
        o.corroboration_tiers = tiers;
        // W5.1 — completeness flag: single-source promotes only when the record
        // is COMPLETE. A verified office with zero contact channels stays
        // verified (the evidence is real) but flags for a contact-fill pass —
        // it joins the <1% review surface instead of silently shipping thin.
        const hasContact = ['contact_phone', 'contact_email', 'contact_website', 'contact_address', 'contact_person'].some((f) => String(o[f] || '').trim());
        if (hasContact) delete o.completeness_flag;
        else o.completeness_flag = 'no_contact';
        const openRoles = [...new Set([...(o.unproven_roles || []), ...trimmed.map((g) => g.split(':')[0])])]
          .filter((r) => !proven.includes(r) && !o.not_applicable_roles?.[r]);
        if (openRoles.length) o.unproven_roles = openRoles;
        else delete o.unproven_roles;
        if (trimmed.length) o.auto_verification_gaps = trimmed;
        else delete o.auto_verification_gaps;
        o.contact_notes = `${clean(o.contact_notes)} [evidence-pipeline: ${proven.join('+')} verified ${new Date().toISOString().slice(0, 10)} from official sources on ${profile.name}${profile.state ? `, ${profile.state}` : ''}${trimmed.length ? `; trimmed ${trimmed.length} unproven` : ''}]`.trim();
        if (enforcement.length) o.contact_notes += ` [${enforcement.join(', ')}: code enforcement only; confirm permit issuer before filing]`;
        changed = true;
        // emit only after the write confirms — phantom oks lied last pass
        const timing = proven.map((r) => {
          const h = hashFor(r);
          const key = vkey(o.id, r, h);
          const v = judgeVerdicts.get(key) || {};
          const c = pendingCands.get(key) || {};
          const msBetween = (a, b) => (Date.parse(a || '') && Date.parse(b || '')) ? Math.max(0, Date.parse(b) - Date.parse(a)) : null;
          return {
            role: r, cand_hash: h, cand_at: c.at || v.cand_at || null, verdict_at: v.at || null, evidence_at: c.evidence_at || v.evidence_at || null,
            candidate_to_verdict_ms: msBetween(c.at || v.cand_at, v.at), verdict_to_promotion_ms: msBetween(v.at, new Date().toISOString()), evidence_to_verdict_ms: msBetween(c.evidence_at || v.evidence_at, v.at),
          };
        });
        okList.push({ office_id: o.id, office: o.name, roles: proven, trimmed: trimmed.length, timing });
      } else {
        // A failed scan changes the local work list, not the locality's authority.
        gapped += 1;
        // Evaluated and held — the failure earns an attempt; REVIEW_ATTEMPTS
        // of these move the office to the human-review list in the ledger.
        // Name-structural failures (junk name, name absent from evidence) are
        // record problems for the researcher, not evidence gaps — retrying
        // them only floods the review list, so they earn no attempt.
        const NAME_STRUCT = /office_name_junk|office_name_absent_from_evidence|awaiting_judge|ai_judge/;
        const burnable = trimmed.some((g) => !NAME_STRUCT.test(g));
        const missing = trimmed.map((g) => g.split(':')[0]).filter((v, i, a) => a.indexOf(v) === i);
        // A needs_recheck office that still fails keeps its recheck status in
        // the office-state ledger — it is its own bucket, not a fresh gap.
        const outStatus = o.authority_verification_status === 'needs_recheck' ? 'needs_recheck' : 'needs_verification';
        recordOffice(loc, o, { status: outStatus, reasons: trimmed.map((g) => gapCat(g.split(':').slice(1).join(':'))), missing, gaps: trimmed, countAttempt: burnable });
      }
    }
    if (changed && !DRY) {
      try {
        // Local-first writes: apply my deltas onto the mirror snapshot (loc is
        // mirror-fresh from this pass) and enqueue the update — the flusher
        // streams it to the app at a capped rate instead of every promote
        // hammering staffEntityWrite live. mirrorApply keeps local state true
        // immediately so later passes/verifier sees the promotion now.
        // A pass snapshot predates this locality's claim. Never put it back
        // over an office or retirement that changed while this pass ran.
        const current = mirrorGet('localities', loc.id);
        if (!current || current.duplicate_of || !deepEqual(current.offices, offices)
          || !deepEqual(current.archived_offices || [], loc.archived_offices || [])
          || (cascadeList.length && !deepEqual(current.office_change_log || [], loc.office_change_log || []))) return;
        const merged = next;
        const cascadeData = cascadeList.length ? {
          archived_offices: workingLive.archived_offices || [],
          office_change_log: workingLive.office_change_log || [],
        } : {};
        // `changed` is heuristic (several gap branches rebuild arrays even when
        // their contents are identical). The write boundary must be exact: a
        // full verifier pass otherwise re-enqueues the same offices[] once per
        // pass while the flusher backlog hides the first write.
        if (!deepEqual(merged, offices)) {
          enqueue({ entity: 'PermitLocality', op: 'update', id: loc.id, data: { offices: merged, ...cascadeData }, mirror: 'localities', note: `${loc.name}, ${loc.state} — authority promote`, priority: okList.length ? 2 : 1 });
          wrote += 1;
        }
        for (const c of cascadeList) {
          recordOffice(loc, { id: c.office_id, name: c.office }, { status: 'covered_elsewhere', reasons: ['covered_elsewhere'], missing: [] });
          try { appendFileSync(CASCADE_LOG, JSON.stringify({ at: Date.now(), locality_id: loc.id, jurisdiction: `${loc.name}, ${loc.state}`, ...c }) + '\n'); } catch {}
          emit({ stage: 'auth_verify_cascade', jurisdiction: `${loc.name}, ${loc.state}`, detail: `${c.office} → covered elsewhere (${c.covering_office}: ${c.roles.join('+')}; ${c.cascade_tier})` });
        }
        for (const k of okList) {
          promoted++;
          recordOffice(loc, { id: k.office_id, name: k.office }, { status: 'staff_verified' });
          try { appendFileSync(PROMOTIONS_LOG, JSON.stringify({ at: Date.now(), locality_id: loc.id, jurisdiction: `${loc.name}, ${loc.state}`, office_id: k.office_id, office: k.office, roles: k.roles, timing: k.timing || [] }) + '\n'); } catch {}
          const c2v = (k.timing || []).map((x) => x.candidate_to_verdict_ms).filter((x) => x != null);
          const v2p = (k.timing || []).map((x) => x.verdict_to_promotion_ms).filter((x) => x != null);
          if (c2v.length || v2p.length) emit({ stage: 'auth_verify_promotion_latency', jurisdiction: `${loc.name}, ${loc.state}`, detail: `${k.office} · cand→verdict median ${Math.round(c2v.sort((a, b) => a - b)[Math.floor((c2v.length - 1) / 2)] / 6000) / 10 || 0}m · verdict→promote median ${Math.round((v2p.sort((a, b) => a - b)[Math.floor((v2p.length - 1) / 2)] || 0) / 1000)}s` });
          emit({ stage: 'auth_verify_ok', jurisdiction: `${loc.name}, ${loc.state}`, address: `${loc.name}, ${loc.state}`, detail: `${k.office} → ${k.roles.join('+')}${k.trimmed ? ` (trimmed ${k.trimmed})` : ''}` });
        }
      } catch (e) {
        emit({ stage: 'auth_verify_error', jurisdiction: `${loc.name}, ${loc.state}`, detail: String(e?.message || e).slice(0, 140) });
      }
      await sleep(writeBacklogDelay(DELAY));
    }
    localityLatency.push({ locality_id: loc.id, ms: Date.now() - locStart });
    } finally {
      const prefix = `${loc.id}:`;
      const keys = [...dirtyOfficeKeys].filter((key) => key.startsWith(prefix));
      try {
        flushOfficeStateRecords(officeState, keys);
        for (const key of keys) dirtyOfficeKeys.delete(key);
      } finally { releaseClaim(verifyClaimKey); }
    }
  };

  // Mid-pass checkpoint every 90s. With concurrent localities the pass no
  // longer owns one serial loop, so checkpointing lives on a timer.
  const ledgerTimer = setInterval(() => {
    if (INSTANCE === 0) writeVerificationLedger(localities, officeState, passStart, dirtyOfficeKeys);
    heartbeat(WORKER_NAME, 'busy', `verify pass ${completedLocs}/${localities.length} x${VERIFY_CONCURRENCY}`);
  }, 90e3);
  ledgerTimer.unref?.();
  let cursor = 0, active = 0;
  await new Promise((resolvePool) => {
    const launch = () => {
      while (active < VERIFY_CONCURRENCY && cursor < localities.length) {
        const loc = localities[cursor++];
        active++;
        processLocality(loc).catch((e) => {
          failedLocs++;
          emit({ stage: 'auth_verify_error', jurisdiction: `${loc?.name || '?'}, ${loc?.state || ''}`, detail: String(e?.message || e).slice(0, 140) });
        }).finally(() => { active--; completedLocs++; launch(); });
      }
      if (cursor >= localities.length && active === 0) resolvePool();
    };
    launch();
  });
  clearInterval(ledgerTimer);
  const sortedMs = localityLatency.map((x) => x.ms).sort((a, b) => a - b);
  const pct = (q) => sortedMs.length ? sortedMs[Math.min(sortedMs.length - 1, Math.floor((sortedMs.length - 1) * q))] : 0;
  emit({ stage: 'auth_verify_latency', detail: `concurrency ${VERIFY_CONCURRENCY} - locality p50 ${Math.round(pct(0.5) / 100) / 10}s p90 ${Math.round(pct(0.9) / 100) / 10}s max ${Math.round((sortedMs[sortedMs.length - 1] || 0) / 100) / 10}s - ${completedLocs} done${failedLocs ? ` - ${failedLocs} failed` : ''}` });
  // Pending "apply when verified" requests — the picker's background path.
  // Once a locality is apply-ready (some office staff_verified for sign_permit
  // AND some for zoning), its queued work orders get their permit lines here —
  // the same create shape the Permitting page uses — then the queue clears.
  if (!DRY && INSTANCE === 0 && SLICE === 0) await consumePendingApplies(localities);
  // Judge verdicts target re-research on exactly the affected roles. A 'no'
  // says the evidence is for something/somewhere else; an 'unclear' never
  // promotes but still sends researchers back for a stronger verbatim quote.
  const proposedBoosts = [];
  for (const [list, type, label] of [
    [judgeNoBoosts, 'needs_recheck', 'evidence rejected'],
    [judgeUnclearBoosts, 'judge_unclear', 'evidence unclear'],
  ]) {
    if (!list.length) continue;
    const byLoc = new Map();
    for (const b of list) {
      const cur = byLoc.get(b.locality_id) || { roles: new Set(), offices: new Set(), jurisdiction: b.jurisdiction, state: b.state, cand_hash: b.cand_hash || null };
      cur.roles.add(b.role); cur.offices.add(b.office_name); byLoc.set(b.locality_id, cur);
    }
    for (const [locality_id, b] of byLoc) {
      proposedBoosts.push({
        locality_id, jurisdiction: b.jurisdiction, state: b.state, type,
        finding: { type, roles: [...b.roles], offices: [...b.offices], cand_hash: b.cand_hash, reason: `AI judge: ${label} for ${[...b.roles].join(', ')}` },
      });
    }
  }
  const cappedByType = new Map();
  for (const [i, result] of addBoostsOnce(proposedBoosts).entries()) {
    if (!result.loop_capped) continue;
    const type = proposedBoosts[i].type;
    cappedByType.set(type, (cappedByType.get(type) || 0) + 1);
  }
  for (const [type, count] of cappedByType) {
    emit({ stage: 'auth_verify_step', detail: `${count} ${type} boost(s) suppressed — loop cap reached (non-converging re-research)` });
  }
  flushOfficeStateRecords(officeState, dirtyOfficeKeys);
  recycleIfDue(localities);
  if (INSTANCE === 0 && !DRY && !only) {
    try {
      const directory = researchDirectory(localityRows, idx.byId);
      writeResearchDirectory(directory);
      lastResearchLayers = { at: new Date().toISOString(), role_and_lead_counts: directory.counts };
    } catch (err) {
      emit({ stage: 'research_directory_error', ok: false, detail: String(err.message).slice(0, 160) });
    }
  }
  if (INSTANCE === 0) writeVerificationLedger(localities, officeState, passStart, dirtyOfficeKeys);
  emit({ stage: 'auth_verify_done', detail: `pass ${Math.round((Date.now() - passStart) / 6000) / 10}m · scanned ${scanned} offices · promoted ${promoted} · cascaded ${cascadeOffices} offices/${cascadeRoles} roles · gapped ${gapped} · wrote ${wrote}` });
}

export function promotionsByDay(promos, now = Date.now()) {
  const officeKey = (p) => `${p.locality_id}|${p.office_id || p.office}`;
  const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
  const todayStart = Date.parse(`${utcDay(now)}T00:00:00.000Z`);
  const promoDays = [];
  for (let i = 6; i >= 0; i--) {
    const start = todayStart - i * 86400e3;
    promoDays.push({ day: utcDay(start), start, end: start + 86400e3, keys: new Set(), events: 0 });
  }
  for (const p of promos || []) {
    const bucket = promoDays.find((x) => p.at >= x.start && p.at < x.end);
    if (!bucket) continue;
    bucket.keys.add(officeKey(p));
    bucket.events += 1;
  }
  return promoDays.map(({ day, keys, events }) => ({ day, offices: keys.size, events }));
}

// Ledger tallies cover the WHOLE mirror — the fleet's position, not just
// what this pass scanned. Gap reasons aggregate the primary failure per
// failing office; held offices (>=REVIEW_ATTEMPTS failed evaluations)
// surface on the dashboard instead of looping forever.
let lastResearchLayers = null;
function writeVerificationLedger(localities, officeState, passStart, dirtyOfficeKeys = new Set()) {
  try {
    // Start from every shard's durable per-office records, then overlay only
    // the keys this pass actually touched. Overlaying the whole pass snapshot
    // would resurrect stale rows written by a sibling verifier after this
    // pass started.
    const st = loadOfficeState().offices || {};
    for (const key of dirtyOfficeKeys) if (officeState.offices?.[key]) st[key] = officeState.offices[key];
    const jur = { all_verified: 0, some_verified: 0, none_verified: 0, no_offices: 0 };
    const offices = { total: 0, staff_verified: 0, needs_verification: 0, needs_review: 0, needs_recheck: 0, exists_unproven: 0, adjudicated_resolved: 0, recycling: 0, review_failed: 0 };
    const gapReasons = {}, missingRoles = {};
    const tomb = new Set(localities.filter((l) => l?.duplicate_of).map((l) => l.id));
    // Needs-review adjudications move an office out of the person queue even
    // while the write is still propagating. Only confirmed verdicts count —
    // rejected SWE outputs stay ordinary needs_review work.
    const adjudication = readJSON('.audit-work/adjudication-state.json', { offices: {} })?.offices || {};
    const adjudicationCounts = { not_applicable: 0, covered_elsewhere: 0, exists_unproven: 0, rejected: 0 };
    for (const a of Object.values(adjudication)) {
      if (!a?.confirmed) { if ((a?.errors || []).length) adjudicationCounts.rejected++; continue; }
      if (a.verdict === 'not_applicable') adjudicationCounts.not_applicable++;
      else if (a.verdict === 'covered_elsewhere') adjudicationCounts.covered_elsewhere++;
      else if (a.verdict === 'exists_unproven') adjudicationCounts.exists_unproven++;
    }
    const adjudicatedKey = (l, o) => adjudication[`${l.id}:${o.id || o.name}`]?.confirmed ? adjudication[`${l.id}:${o.id || o.name}`] : null;
    // Needs-a-person requires both strikes AND research exhaustion — offices
    // with untried tiers stay workable needs_verification. Cooldown entries
    // record which tiers ran; any attempts count as T1 done.
    const cds = readCooldowns();
    const exh = (locId, attempts) => tierExhausted(cds[`gap-${locId}`], (attempts || 0) > 0, RESEARCH_GEN);
    const tried = (locId, attempts) => [...tiersDone(cds[`gap-${locId}`], (attempts || 0) > 0, RESEARCH_GEN)].sort();
    // Localities declared as having no permitting authority (paper records
    // tombstoned onto the county/state jurisdiction that actually permits).
    const notPermitting = localities
      .filter((l) => l?.duplicate_of && /no permitting authority/i.test(`${l.name || ''} ${l.permit_required_summary || ''}`))
      .map((l) => ({ name: String(l.name || '').replace(/ *[(][^)]*[)]/g, '').trim(), state: l.state, county: l.county_name, handled_by: l.permit_required_summary || null }))
      .slice(0, 100);
    for (const l of localities) {
      if (l?.duplicate_of) continue;
      const offs = (Array.isArray(l.offices) ? l.offices : []).filter((o) => Array.isArray(o?.authority_roles) && o.authority_roles.length);
      if (!offs.length) { jur.no_offices++; continue; }
      const v = offs.filter((o) => o.authority_verification_status === 'staff_verified').length;
      if (v === offs.length) jur.all_verified++; else if (v) jur.some_verified++; else jur.none_verified++;
      // Adjudication-resolved offices that archived fully leave the active
      // list entirely — count them from the archive so resolved progress is
      // visible instead of the offices silently vanishing from every tally.
      for (const ao of (l.archived_offices || [])) {
        if (/adjudicat/i.test(String(ao.retired_by || '')) || /^(not_applicable|covered_elsewhere|phantom):/.test(String(ao.retired_reason || ''))) {
          offices.adjudicated_resolved++;
        }
      }
      for (const o of offs) {
        offices.total++;
        // Final-failed rechecks count in review_failed exactly like their
        // needs_verification counterparts — a failed terminal round is the
        // same honest outcome regardless of which label the office wears.
        if (o.authority_verification_status === 'needs_recheck') {
          offices.needs_recheck++;
          if (isFinalReviewFailure(st[`${l.id}:${o.id || o.name}`])) offices.review_failed++;
          continue;
        }
        const ok = o.authority_verification_status === 'staff_verified';
        if (ok) { offices.staff_verified++; continue; }
        const adj = adjudicatedKey(l, o);
        if (adj?.verdict === 'exists_unproven') { offices.exists_unproven++; continue; }
        if (adj?.verdict === 'not_applicable' || adj?.verdict === 'covered_elsewhere' || adj?.verdict === 'phantom') { offices.adjudicated_resolved++; continue; }
        const rec = st[`${l.id}:${o.id || o.name}`];
        if (rec?.recycle_active) offices.recycling++;
        const adjudicationReadyFailure = (Number(rec?.recycle_count) || 0) === 1 && rec?.recycle_outcome === 'failed';
        if (isFinalReviewFailure(rec) || adjudicationReadyFailure) { if (isFinalReviewFailure(rec)) offices.review_failed++; offices.needs_review++; continue; }
        if ((rec?.attempts || 0) >= REVIEW_ATTEMPTS && exh(l.id, rec.attempts) && !rec?.recycle_active) { offices.needs_review++; continue; }
        offices.needs_verification++;
      }
    }
    // Failing-office breakdown from the per-office state written this pass
    // AND prior passes — a held office's reason stays attached. Records for
    // renamed/soft-retired offices are dead weight — the live key set drops
    // them from gap tallies and the needs-a-person list.
    const live = new Set();
    for (const l of localities) {
      if (l?.duplicate_of) continue;
      for (const o of l.offices || []) live.add(`${l.id}:${o.id || o.name}`);
    }
    const held = [];
    const etaComposition = { drainable: 0, research_blocked: 0, hopeless_capped: 0 };
    for (const [k, rec] of Object.entries(st)) {
      if (!rec) continue;
      // Recheck offices enter the held list only through the recycling
      // pipeline: a failed guided round is exactly the case the needs-review
      // adjudication lane exists for (the recycler reuses a confirmed
      // exists_unproven verdict's boost as round two). Freshly demoted
      // offices still on the evidence path are never short-circuited.
      const recheckAdjudicable = rec.status === 'needs_recheck' && !rec.recycle_active
        && (Number(rec.recycle_count) || 0) >= 1 && rec.recycle_outcome === 'failed';
      if (rec.status !== 'needs_verification' && !recheckAdjudicable) continue;
      if (tomb.has(rec.locality_id) || !live.has(k)) continue;
      // Adjudicated offices leave the person queue while the machine path is
      // live — terminal verdicts tombstone the office away, an exists_unproven
      // verdict feeds round two. Once that round has also failed the machine
      // path is exhausted and the final failure belongs in the queue, verdict
      // or not.
      if (adjudication[k]?.confirmed && !isFinalReviewFailure(rec)) continue;
      const primary = (rec.reasons || [])[0] || 'other';
      gapReasons[primary] = (gapReasons[primary] || 0) + 1;
      for (const r of rec.missing_roles || []) missingRoles[r] = (missingRoles[r] || 0) + 1;
      const strikeHeld = (rec.attempts || 0) >= REVIEW_ATTEMPTS && exh(rec.locality_id, rec.attempts) && !rec.recycle_active;
      const adjudicationReadyFailure = (Number(rec.recycle_count) || 0) === 1 && rec.recycle_outcome === 'failed';
      const isHeld = recheckAdjudicable || strikeHeld || adjudicationReadyFailure || isFinalReviewFailure(rec);
      // E2-06 backlog composition — each needs_verification office in exactly
      // one bucket: hopeless-capped offices exhausted automation and will never
      // auto-promote; research-blocked offices have no research for the
      // verifier to work with at all, so their drain is gated by researcher
      // throughput rather than the verifier's promotion rate. Only the
      // drainable remainder belongs in the ETA's hours figure. Recheck offices
      // are the adjudication lane's drain, not the verifier's — they never
      // enter the needs_verification ETA math.
      if (recheckAdjudicable) { /* adjudication-lane work, not verifier ETA */ }
      else if (isHeld) etaComposition.hopeless_capped++;
      else if (primary === 'no_research') etaComposition.research_blocked++;
      else etaComposition.drainable++;
      if (isHeld) held.push({ locality_id: rec.locality_id, jurisdiction: rec.jurisdiction, office: rec.office_name, office_id: rec.office_id || null, reasons: rec.reasons, missing_roles: rec.missing_roles, attempts: rec.attempts, last_at: rec.last_at, tiers_tried: tried(rec.locality_id, rec.attempts), recycle_count: rec.recycle_count || 0, recycle_state: recycleDisplayState(rec), recycle_history: (rec.recycle_history || []).slice(-4), user_feedback: rec.user_feedback_pending?.text || null });
    }
    held.sort((a, b) => b.attempts - a.attempts || String(a.jurisdiction).localeCompare(b.jurisdiction));
    const hour = Date.now() - 3600e3, day = Date.now() - 86400e3;
    let promos = [];
    try { promos = readFileSync(PROMOTIONS_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch {}
    const uniqueSince = (since) => new Set(promos.filter((p) => p.at >= since).map((p) => `${p.locality_id}|${p.office_id || p.office}`)).size;
    const h = uniqueSince(hour), d = uniqueSince(day);
    const promotionDays = promotionsByDay(promos);
    const perHour = d / 24;
    const remaining = offices.needs_verification;
    let held_relinks = [];
    try { held_relinks = readFileSync('.audit-work/relink-needs-review.jsonl', 'utf8').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch {}
    const ledger = {
      at: new Date().toISOString(),
      pass_ms: Date.now() - passStart,
      jurisdictions: jur,
      research_layers: lastResearchLayers,
      offices,
      gap_reasons: gapReasons,
      missing_roles: Object.fromEntries(Object.entries(missingRoles).sort((a, b) => b[1] - a[1]).slice(0, 15)),
      promotions: { last_hour: h, last_24h: d, events_last_24h: promos.filter((p) => p.at >= day).length, by_day: promotionDays, last_at: promos.length ? new Date(promos.reduce((at, p) => Math.max(at, p.at), 0)).toISOString() : null },
      eta: {
        needs_verification: remaining,
        promotions_per_hour: Math.round(perHour * 100) / 100,
        // E2-06: hours covers the DRAINABLE queue only. The old figure divided
        // every needs_verification office by the promotion rate, silently
        // counting hopeless-capped offices that never auto-promote and
        // research-blocked offices whose gate is researcher throughput, not
        // verifier passes — the flat 609h-style projection meant nothing.
        hours: perHour > 0 ? Math.round(etaComposition.drainable / perHour) : null,
        drainable: etaComposition.drainable,
        research_blocked: etaComposition.research_blocked,
        hopeless_capped: etaComposition.hopeless_capped,
        // state-file open total can differ from the mirror count above: the
        // composition loop skips tombstoned localities, dead office rows and
        // adjudicated offices. This is the honest open set.
        open_total: etaComposition.drainable + etaComposition.research_blocked + etaComposition.hopeless_capped,
      },
      held_relinks: held_relinks.slice(-50),
      not_permitting: notPermitting,
      needs_review: held.slice(0, 200),
      needs_review_total: held.length,
      adjudication: adjudicationCounts,
    };
    const ledgerTmp = `${LEDGER_FILE}.tmp`;
    writeFileSync(ledgerTmp, JSON.stringify(ledger, null, 1));
    try { renameSync(ledgerTmp, LEDGER_FILE); } catch { writeFileSync(LEDGER_FILE, JSON.stringify(ledger, null, 1)); }
    // Trend history — one line per pass so count movements (e.g. audit-revocation
    // waves vs genuine verification gains) are attributable after the fact.
    try {
      appendFileSync('.audit-work/verification-trend.jsonl', JSON.stringify({
        at: ledger.at,
        all_verified: ledger.jurisdictions?.all_verified ?? null,
        some_verified: ledger.jurisdictions?.some_verified ?? null,
        staff_verified: ledger.offices?.staff_verified ?? null,
        needs_recheck: ledger.offices?.needs_recheck ?? null,
        needs_verification: ledger.offices?.needs_verification ?? null,
        hopeless_capped: ledger.eta?.hopeless_capped ?? null,
        promotions_24h: ledger.promotions?.last_24h ?? null,
      }) + '\n');
    } catch {}
    // Machine-readable full needs-review population. The ledger's needs_review
    // list is display-capped at 200 rows for the dashboard, which hid 85%+ of
    // the review population from the adjudication feed — 1,355 offices had
    // never been adjudicated at all because target selection reads this file.
    try {
      const fullTmp = '.audit-work/needs-review-full.json.tmp';
      writeFileSync(fullTmp, JSON.stringify({ at: ledger.at, rows: held }));
      try { renameSync(fullTmp, '.audit-work/needs-review-full.json'); } catch { writeFileSync('.audit-work/needs-review-full.json', JSON.stringify({ at: ledger.at, rows: held })); }
    } catch {}
  } catch (e) {
    emit({ stage: 'verify_ledger_error', ok: false, detail: String(e?.message || e).slice(0, 160) });
  }
}

const applyReadyOffices = (offices) => {
  const has = (role) => (offices || []).some((o) => o?.authority_verification_status === 'staff_verified' && (o.authority_roles || []).includes(role));
  return has('sign_permit') && has('zoning');
};

async function consumePendingApplies(localities) {
  const records = (r) => [r, r?.records, r?.items, r?.data].find(Array.isArray) ?? null;
  const wants = localities.filter((l) => !l?.duplicate_of && Array.isArray(l?.pending_applies) && l.pending_applies.length);
  for (const loc of wants) {
    const fresh = await call('staffDataRead', { entity: 'PermitLocality', query: { id: loc.id }, limit: 1 }).then((r) => records(r)?.[0]).catch(() => null);
    if (!fresh) continue;
    const pend = Array.isArray(fresh.pending_applies) ? fresh.pending_applies : [];
    if (!pend.length) continue;
    const ready = applyReadyOffices(fresh.offices);
    if (!ready) emit({ stage: 'pending_apply_wait', jurisdiction: `${fresh.name}, ${fresh.state}`, detail: `${pend.length} job(s) queued — offices not verified yet` });
    let remaining = [...pend];
    for (const p of pend) {
      const woId = String(p?.work_order_id || '');
      if (!woId) { remaining = remaining.filter((x) => x !== p); continue; }
      const woRows = await call('staffDataRead', { entity: 'WorkOrder', query: { id: woId }, limit: 1 }).then(records).catch(() => null);
      if (!woRows) continue;
      const wo = woRows[0];
      if (!wo) { remaining = remaining.filter((x) => x !== p); continue; }
      const existing = await call('staffDataRead', { entity: 'PermitLineItem', query: { work_order_id: woId }, limit: 200 }).then(records).catch(() => null);
      if (!existing) continue; // unknown is not proof that no permit lines exist
      if ((existing || []).some((li) => String(li.locality_id || '') === String(loc.id))) {
        if (!ready) continue; // lines exist, still unverified — keep the entry queued for the upgrade pass
        // Lines already on the job — the "add now + auto-verify" path leaves
        // them marked 'Applied before office verification'. Upgrade those
        // placeholders with the real verified office data instead of skipping.
        const mine = existing.filter((li) => String(li.locality_id || '') === String(loc.id));
        const verifiedOffices = (fresh.offices || []).filter((o) => o?.authority_verification_status === 'staff_verified');
        let upgraded = 0;
        for (const li of mine) {
          if (!/before office verification/i.test(String(li.notes || ''))) continue;
          const ltypes = Array.isArray(li.office_types) && li.office_types.length ? li.office_types : li.office_type ? [li.office_type] : [];
          const match = verifiedOffices.find((o) => {
            const ot = Array.isArray(o.office_types) && o.office_types.length ? o.office_types : o.office_type ? [o.office_type] : [];
            return ltypes.some((t) => ot.includes(t));
          }) || verifiedOffices[0];
          const patch = { notes: `Offices verified ${new Date().toISOString().slice(0, 10)} — permit line auto-updated by the evidence pipeline.` };
          if (match) {
            patch.row_name = match.name || li.row_name;
            patch.office_type = (Array.isArray(match.office_types) && match.office_types[0]) || match.office_type || li.office_type;
            patch.office_types = Array.isArray(match.office_types) && match.office_types.length ? match.office_types : (match.office_type ? [match.office_type] : li.office_types);
            patch.locality_office_id = String(match.id || '').trim();
            patch.steps = (match.workflow_steps || []).map((s) => ({ ...s, value: '', checked: false }));
          }
          enqueue({ entity: 'PermitLineItem', op: 'update', id: li.id, data: patch, note: `upgrade pending line — ${wo.client_name || woId}`, priority: 1 });
          upgraded++;
        }
        remaining = remaining.filter((x) => x !== p);
        emit({ stage: 'pending_apply_done', jurisdiction: `${fresh.name}, ${fresh.state}`, detail: `upgraded ${upgraded} pending line(s) on ${wo.client_name || woId} — offices now verified` });
        enqueue({ entity: 'WorkOrder', op: 'updateMany', id: woId, query: { id: woId, updated_date: wo.updated_date }, update: { $set: { pending_permit_locality_id: '', pending_permit_locality_name: '' } }, note: `clear pending marker — ${wo.client_name || woId}`, priority: 1 });
        continue;
      }
      const skipKeys = new Set(Array.isArray(p.skip_office_keys) ? p.skip_office_keys : []);
      const officesToCreate = (Array.isArray(fresh.offices) ? fresh.offices : [])
        .filter((o, i) => !skipKeys.has(o.id || `office-${i}`))
        .map((o) => {
          const roles = (Array.isArray(o?.authority_roles) ? o.authority_roles : []).filter((r) => KNOWN_ROLE_SET.has(r));
          const declared = Array.isArray(o?.office_types) && o.office_types.length ? o.office_types : o?.office_type ? [o.office_type] : [];
          const types = roles.length ? roles : declared.filter((t) => KNOWN_ROLE_SET.has(t));
          return { name: o.name || types[0] || 'Office', office_types: types, office_type: o?.office_type || declared[0] || '', office_id: o.id, steps: (o.workflow_steps || []).map((s) => ({ ...s, value: '', checked: false })) };
        })
        .filter((o) => !p.exclude_electrical || !(o.office_types.some((t) => /electrical/i.test(t)) || /electrical/i.test(o.office_type)));
      const toCreate = officesToCreate.length ? officesToCreate : [{ name: fresh.name || 'Office', office_types: [], office_type: '', office_id: '', steps: [] }];
      let ok = true;
      for (const office of toCreate) {
        // Enqueue through the outbox — the flusher streams creates at the
        // capped rate. Dedupe already happened above against live lines.
        const queued = enqueue({
          entity: 'PermitLineItem', op: 'create',
          data: {
            work_order_id: woId,
            work_order_title: wo.client_name || '',
            work_order_description: wo.description || '',
            row_name: office.name,
            office_type: office.office_type,
            office_types: office.office_types,
            locality_id: loc.id,
            locality_name: fresh.name || '',
            locality_office_id: String(office.office_id || '').trim(),
            status: 'active',
            assigned_to: wo.current_task_assigned_to || wo.assigned_to || '',
            applied_by: `${p.requested_by || 'staff'} (auto-applied${ready ? ' after verification' : ' — pending verification'})`,
            applied_date: new Date().toISOString().slice(0, 10),
            // Lines created before sign+zoning verify carry the same visible
            // needs-review marker the page's "use anyway" path stamps — the
            // upgrade pass swaps it for the verified note once evidence lands.
            ...(ready ? {} : { notes: `Applied before office verification — ${fresh.name || 'this office'} does not have verified sign and zoning offices on file yet. Review this line when verification completes.` }),
            steps: office.steps,
            priority: 0,
          },
          note: `${fresh.name}, ${fresh.state} → ${wo.client_name || woId}`,
          priority: 1,
        });
        if (!queued) { ok = false; emit({ stage: 'pending_apply_error', jurisdiction: `${fresh.name}, ${fresh.state}`, detail: 'outbox enqueue failed' }); }
      }
      if (ok) {
        emit({ stage: 'pending_apply_done', jurisdiction: `${fresh.name}, ${fresh.state}`, detail: `${toCreate.length} permit line(s) ${ready ? 'applied' : 'added marked needs-review'} to ${wo.client_name || woId} — queued by ${p.requested_by || 'staff'}` });
        if (ready) {
          // Verified apply consumes the entry + clears the chip. Unverified
          // lines stay queued — the next pass upgrades them when evidence lands.
          remaining = remaining.filter((x) => x !== p);
          enqueue({ entity: 'WorkOrder', op: 'updateMany', id: woId, query: { id: woId, updated_date: wo.updated_date }, update: { $set: { pending_permit_locality_id: '', pending_permit_locality_name: '' } }, note: `clear pending marker — ${wo.client_name || woId}`, priority: 1 });
        }
      }
    }
    if (remaining.length !== pend.length) {
      enqueue({ entity: 'PermitLocality', op: 'update', id: loc.id, data: { pending_applies: remaining }, mirror: 'localities', note: `pending_applies trim — ${fresh.name}, ${fresh.state}`, priority: 1 });
      mirrorApply('localities', { ...fresh, pending_applies: remaining });
    }
  }
}

function verifyFirstStamp() {
  try { const st = statSync('.audit-work/verify-first.jsonl'); return `${st.size}:${Math.round(st.mtimeMs)}`; } catch { return 'missing'; }
}
function freshVerifyFirstHints() {
  const out = [];
  try {
    for (const line of readFileSync('.audit-work/verify-first.jsonl', 'utf8').trim().split('\n')) {
      try { const e = JSON.parse(line); if (e?.name && Date.now() - (e.at || 0) < 20 * 60e3) out.push({ name: e.name, state: e.state }); } catch {}
    }
  } catch {}
  return out;
}
// Trigger-aware idle that also watches verify-first.jsonl directly. Research
// and extraction append that file before the seed pipeline has necessarily
// emitted seed_office_backfilled; treating the append itself as a verify hint
// is what makes fresh evidence preempt the long full-scan fallback.
async function idleVerifyWait(ms, initialStamp, runHinted) {
  const end = Date.now() + ms;
  let seen = initialStamp;
  while (Date.now() < end) {
    await sleep(Math.min(10000, end - Date.now()));
    await waitWhilePaused(WORKER_NAME, { item: 'between passes' });
    heartbeat(WORKER_NAME, 'idle', 'between passes');
    const triggerHints = drainTriggers('verify');
    const stamp = verifyFirstStamp();
    const feedHints = stamp !== seen ? freshVerifyFirstHints() : [];
    const hints = [...triggerHints, ...feedHints];
    seen = stamp;
    if (!hints.length) continue;
    try { await runHinted(hints); } catch (e) { emit({ stage: 'trigger_pass_error', ok: false, detail: String(e?.message || e).slice(0, 140) }); }
  }
}

async function main() {
  console.log(`[auth-verifier] instance ${INSTANCE} slice ${SLICE}/${SLICES} ${ONCE ? 'once' : 'loop'} — evidence-based staff_verified promotion (x${VERIFY_CONCURRENCY})`);
  do {
    await waitWhilePaused(WORKER_NAME, { item: 'verify pass' });
    const passStamp = verifyFirstStamp();
    try { await pass(); } catch (e) { emit({ stage: 'auth_verify_error', detail: String(e?.message || e).slice(0, 200) }); console.error('[auth-verifier] pass error:', e?.message || e); }
    // Trigger-aware idle: backfilled offices wake a targeted scan within
    // ~20s; the full pass still runs on the 10-min schedule as backstop.
    if (!ONCE) { heartbeat(WORKER_NAME, 'idle', 'between passes'); await idleVerifyWait(PASS_SLEEP, passStamp, async (hints) => {
      emit({ stage: 'auth_verify_trigger', detail: `${hints.length} hint(s) — targeted verify now` });
      await pass(hints);
    }); }
  } while (!ONCE);
}
// isMain guard — the researcher and ai-auditor import isOfficialSource /
// roleEvidence from this module; without it every import spawns a verifier.
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) main();
