// Assemble the user-facing failed-review queue. This is a read-model only:
// verification/recycling remains file-based and the controller simply serves a
// cached, bounded view with enough context for a person to give useful guidance.
import { isFinalReviewFailure, recycleDisplayState, failureSummary } from './review-recycling.mjs';
import { researchForOffice } from '../permitting-authority-verifier.mjs';

const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
const uniq = (arr) => [...new Set((arr || []).map(clean).filter(Boolean))];

function liveKeys(localities) {
  const keys = new Set();
  const locById = new Map();
  for (const loc of localities || []) {
    if (!loc?.id) continue;
    locById.set(String(loc.id), loc);
    for (const office of loc.offices || []) keys.add(`${loc.id}:${office.id || office.name}`);
  }
  return { keys, locById };
}

function findOffice(loc, rec) {
  return (loc?.offices || []).find((o) => (rec.office_id && (o.id || o.name) === rec.office_id) || clean(o.name) === clean(rec.office_name)) || null;
}

function slimOffice(o, rec) {
  if (!o) return null;
  return {
    id: o.id || null,
    name: o.name || null,
    roles: o.authority_roles || [],
    status: o.authority_verification_status || null,
    phone: o.contact_phone || o.phone || null,
    email: o.contact_email || o.email || null,
    address: o.address || null,
    website_url: o.website_url || null,
    permitting_url: o.permitting_url || null,
    unproven_roles: rec.missing_roles ?? o.unproven_roles ?? [],
    auto_verification_gaps: rec.verification_gaps ?? o.auto_verification_gaps ?? [],
  };
}

function evidenceRows(profile, loc, office, roles) {
  if (!profile || !office) return { entries: [], official_urls: [] };
  let rows = [];
  try { rows = researchForOffice(profile, office.name, loc, roles || [], office.id || null) || []; } catch { rows = []; }
  const entries = rows.slice(0, 12).map((r) => ({
    role: r.role || null,
    office_name: r.office_name || null,
    label: r.label || null,
    verification_status: r.verification_status || null,
    official_source_url: r.official_source_url || null,
    responsibility_quote: r.responsibility_quote || null,
    delegation_quote: r.delegation_quote || null,
    service_area: r.service_area || null,
    applicability: r.applicability || null,
    notes: r.notes || null,
    contact: r.contact_info || null,
  }));
  return { entries, official_urls: uniq(entries.map((e) => e.official_source_url)).slice(0, 12) };
}

function plainReason(rec) {
  const roles = uniq(rec.missing_roles || []);
  const base = failureSummary(rec);
  return `The automatic verifier could not prove ${roles.length ? `who handles ${roles.join(', ')}` : 'this office\'s permitting role'} here. ${base}`;
}

export function buildReviewQueue({ localities = [], officeState = {}, profileForLocality = () => null, adjudication = {}, limit = 200, offset = 0 } = {}) {
  const { keys: live, locById } = liveKeys(localities);
  const records = [];
  const counts = { failed_review: 0, recycling: 0, awaiting_adjudication: 0, awaiting_recycle: 0, strike_limited: 0, tracked: 0 };
  for (const [key, rec] of Object.entries(officeState || {})) {
    if (!rec || !live.has(key)) continue;
    counts.tracked++;
    const state = recycleDisplayState(rec);
    if (state === 'recycling') counts.recycling++;
    else if (state === 'awaiting_recycle') counts.awaiting_recycle++;
    if ((Number(rec.recycle_count) || 0) === 1 && rec.recycle_outcome === 'failed') counts.awaiting_adjudication++;
    if ((Number(rec.attempts) || 0) >= 20) counts.strike_limited++;
    if (isFinalReviewFailure(rec)) {
      counts.failed_review++;
      records.push([key, rec]);
    }
  }
  records.sort((a, b) => String(a[1].jurisdiction).localeCompare(String(b[1].jurisdiction)) || String(a[1].office_name).localeCompare(String(b[1].office_name)));
  const page = records.slice(offset, offset + limit);
  const items = page.map(([key, rec]) => {
    const loc = locById.get(String(rec.locality_id)) || null;
    const office = findOffice(loc, rec);
    const profile = loc ? profileForLocality(loc) : null;
    const research = evidenceRows(profile, loc, office, rec.missing_roles || office?.authority_roles || []);
    const adj = adjudication[key] || null;
    return {
      id: key,
      office_key: key,
      locality_id: rec.locality_id,
      jurisdiction: {
        name: loc?.name || String(rec.jurisdiction || '').replace(/,\s*[A-Z]{2}$/, ''),
        state: loc?.state || null,
        county: loc?.county_name || loc?.parent_county_name || null,
        type: loc?.jurisdiction_type || null,
      },
      office: slimOffice(office, rec) || { id: rec.office_id || null, name: rec.office_name || null, roles: rec.missing_roles || [] },
      review: {
        state: 'failed_review',
        plain_reason: plainReason(rec),
        failure_reasons: rec.reasons || [],
        missing_roles: rec.missing_roles || [],
        verification_attempts: rec.attempts || 0,
        recycle_count: rec.recycle_count || 0,
        recycle_outcome: rec.recycle_outcome || null,
        last_failed_at: rec.last_failed_at || null,
        last_evaluated_at: rec.last_at || null,
        history: rec.recycle_history || [],
      },
      research: {
        profile_id: profile?.id || loc?.jurisdiction_profile_id || null,
        profile_name: profile?.name || null,
        official_urls: research.official_urls,
        entries: research.entries,
      },
      adjudication: adj ? {
        verdict: adj.verdict || null,
        action: adj.action || null,
        confirmed: Boolean(adj.confirmed),
        attempts: adj.attempts || 0,
        roles_resolved: adj.roles_resolved || [],
        proof_expectation: adj.proof_expectation || null,
        errors: adj.errors || [],
        at: adj.at || null,
      } : null,
      sibling_offices: (loc?.offices || []).filter((o) => o !== office).slice(0, 10).map((o) => slimOffice(o, officeState[`${loc.id}:${o.id || o.name}`] || {})),
      feedback: {
        endpoint: '/review-feedback',
        accepts: ['what to look for', 'correct office/provider names', 'known ordinances or minutes', 'whether the role is handled elsewhere'],
      },
    };
  });
  return {
    at: new Date().toISOString(),
    total: records.length,
    offset,
    limit,
    counts,
    empty_message: records.length ? null : 'Nothing needs your help — the automatic pipeline is handling everything.',
    items,
  };
}
