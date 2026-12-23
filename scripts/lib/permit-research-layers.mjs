import { renameSync, writeFileSync } from 'node:fs';

const nextStep = {
  verified: 'Use the verified role; check submission requirements.',
  enforcement: 'Confirm who issues the permit before filing.',
  role_lead: 'Ask the named provider to confirm this duty and coverage.',
  office_contact: 'Contact the office for a referral or confirmation.',
  office_name: 'Check the staff directory or ask the jurisdiction for this office.',
  jurisdiction_contact: 'Ask the jurisdiction for the responsible office.',
  jurisdiction_only: 'Locate a clerk or government directory.',
  archived_review: 'Review retirement evidence before using this historical lead.',
  recovered_lead: 'Historical record with no documented proof of absence. Confirm identity before use.',
};

const text = (v) => typeof v === 'string' && !/^(?:n\/a|unknown|not found|null)$/i.test(v.trim()) ? v.trim() : '';
const nameKey = (v) => text(v).toLowerCase().replace(/\s+/g, ' ');
const url = (v) => /^https?:\/\/\S+$/i.test(text(v)) ? text(v) : '';
const channels = (o) => ({
  phone: text(o?.contact_phone) || text(o?.phone) || text(o?.contact_info?.phone),
  email: text(o?.contact_email) || text(o?.email) || text(o?.contact_info?.email),
  website: url(o?.contact_website) || url(o?.website_url) || url(o?.permitting_url) || url(o?._manual_website_url),
  address: text(o?.contact_address) || text(o?.address) || text(o?.contact_info?.address),
});
const reachable = (c) => Object.values(c).some(Boolean);
const rolesOf = (v) => Array.isArray(v) ? v : Object.keys(v || {}).filter((k) => v[k]);

export function needsRoleCall(loc, role) {
  const has = (v) => rolesOf(v).some((r) => String(r).replace(/_2$/, '') === role);
  const live = loc.offices || [];
  if (live.some((o) => has(o.authority_roles) && o.authority_verification_status === 'staff_verified'
    && !has(o.enforcement_only_roles) && !has(o.not_applicable_roles))) return false;
  if (live.some((o) => !has(o.not_applicable_roles) && (has(o.authority_roles) || has(o.unproven_roles)))) return true;
  return ![...live, ...(loc.archived_offices || [])].some((o) =>
    !/^phantom:/i.test(o.retired_reason || '') && has(o.not_applicable_roles));
}

// The directory is a projection, not a replacement for authority status.
// Never copy a referral's contact details onto the office being researched.
export function researchDirectory(localities, profiles) {
  const rows = [], counts = {};
  for (const loc of localities) {
    if (loc.duplicate_of) continue;
    const profile = profiles.get(loc.jurisdiction_profile_id);
    const offices = loc.offices || [];
    const referral = offices.find((o) => /clerk|administration|city hall|fiscal officer/i.test(o.name) && reachable(channels(o)));
    const alternatives = [loc, profile, referral].filter(Boolean).map((o) => ({ name: o.name, ...channels(o) }));
    const fallback = alternatives.find((o) => o.phone || o.email) || alternatives.find((o) => o.website || o.address);
    const add = (office, role, archived = false) => {
      const active = role && rolesOf(office?.authority_roles).includes(role);
      const verified = active && office.authority_verification_status === 'staff_verified';
      const direct = channels(office);
      const evidence = !archived && role && (profile?.office_research?.roles || []).filter((r) =>
        r.role === role && r.applicability === 'potentially_applicable' && url(r.official_source_url)
        && (r.office_id ? r.office_id === office.id : nameKey(office.name) && nameKey(r.office_name) === nameKey(office.name)));
      const source = evidence && (evidence.find((r) => reachable(channels(r.contact_info))) || evidence[0]);
      const research = channels(source?.contact_info);
      const contact = Object.fromEntries(Object.entries(direct).map(([key, value]) => [key, value || research[key]]));
      const reason = text(office?.retired_reason);
      const recoverable = archived && /no (?:trace|listing|record|mention|official|evidence)|not found|cannot be found|unable to find/i.test(reason)
        && !/duplicate|garbl|concatenat|different county|wrong county|mis-?seed|incoherent|artifact/i.test(reason)
        && !offices.some((o) => nameKey(o.name) === nameKey(office.name));
      const layer = archived ? (recoverable ? 'recovered_lead' : 'archived_review')
        : verified ? (office.enforcement_only_roles?.includes(role) ? 'enforcement' : 'verified')
        : source ? 'role_lead' : reachable(contact) ? 'office_contact'
        : text(office?.name) ? 'office_name' : fallback ? 'jurisdiction_contact' : 'jurisdiction_only';
      counts[layer] = (counts[layer] || 0) + 1;
      rows.push({
        locality_id: loc.id, jurisdiction: loc.name, state: loc.state, county: loc.county_name,
        office_id: office?.id, office: office?.name, role, layer, next_step: nextStep[layer],
        ...contact, research_url: url(source?.official_source_url), research_quote: text(source?.responsibility_quote),
        referral: fallback?.name, referral_phone: fallback?.phone, referral_email: fallback?.email,
        referral_website: fallback?.website, referral_address: fallback?.address,
        jurisdiction_site: channels(profile).website || channels(loc).website,
        permit_site: url(profile?.permitting_url), contact_person: text(office?.contact_person),
        status: office?.authority_verification_status, notes: text(office?.contact_notes),
        application: url(office?.application_form_url) || url(source?.research_fields?.application_form_url),
        fees: url(office?.fee_schedule_url) || text(office?.fee_schedule_text) || url(source?.research_fields?.fee_schedule_url),
        submission: Array.isArray(office?.submission_methods) ? office.submission_methods.join(', ') : text(office?.submission_methods),
        review_time: text(office?.typical_review_time), verified_at: verified && !archived ? office.authority_verified_at || office.verified_at : '',
        evidence_at: source?.updated_at || source?.researched_at || '',
        broken_contact: Boolean(office?.broken_contact || office?.contact_disconnected || office?.website_broken),
        retirement_reason: archived ? office.retired_reason : '',
      });
    };
    if (!offices.length) add(null, '');
    for (const office of offices) {
      const roles = new Set([...rolesOf(office.authority_roles), ...rolesOf(office.unproven_roles)]
        .filter((r) => r && !rolesOf(office.not_applicable_roles).includes(r)));
      if (!roles.size) add(office, '');
      for (const role of roles) add(office, role);
    }
    for (const office of loc.archived_offices || []) {
      if (/^phantom:/i.test(office.retired_reason || '')) {
        const roles = rolesOf(office.not_applicable_roles);
        add(office, (roles.length ? roles : rolesOf(office.authority_roles)).join('; '), true);
      }
    }
  }
  return { rows, counts };
}

export function writeResearchDirectory(directory, file = '.audit-work/permit-research-layers.csv') {
  const columns = [...new Set(directory.rows.flatMap(Object.keys))];
  const cell = (value) => {
    const s = (value && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')).replace(/[\r\n]+/g, ' ');
    return `"${/^\s*[=+@-]/.test(s) ? "'" : ''}${s.replace(/"/g, '""')}"`;
  };
  const lines = directory.rows.map((r) => columns.map((k) => cell(r[k])).join(','));
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, [columns.join(','), ...lines].join('\r\n'));
  renameSync(tmp, file);
}
