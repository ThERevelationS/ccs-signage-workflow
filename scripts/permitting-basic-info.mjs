#!/usr/bin/env node
// Basic-info pass-through lane (last-resort coverage, explicitly rescan-able).
//
// For every OH/KY locality without a stamped basic contact, add a
// general-contact office carrying the best phone lead the fleet found.
// NOT an authority verification — no resolved roles. Exists so the
// permitting workflow never dead-ends on an unresolved role.
//
// Every touch is stamped for future rescan:
//   corroboration_tier: 'basic_unconfirmed'
//   recheck_at: +90 days, recheck_reason: 'basic_info_rescan'
import fs from 'node:fs';

const VERIFIER = 'basic-info-pass-through';
const RECHECK_DAYS = 90;
const NOW = new Date().toISOString();
const recheckAt = new Date(Date.now() + RECHECK_DAYS * 864e5).toISOString();

const rows = JSON.parse(fs.readFileSync('.audit-work/mirrors/localities.json', 'utf8'));
const arr = Array.isArray(rows) ? rows : (rows.rows || Object.values(rows));

const phoneOf = (o) => {
  for (const k of Object.keys(o || {})) if (/phone/i.test(k) && typeof o[k] === 'string' && /\d{3}/.test(o[k])) return o[k];
  return null;
};

const plan = [];
let alreadyOk = 0, noPhone = 0;
for (const loc of arr) {
  if (!['OH', 'KY'].includes(loc.state) || loc.duplicate_of) continue;
  const offices = loc.offices || [];
  if (offices.some((o) => o.corroboration_tier === 'basic_unconfirmed' || o.recheck_reason === 'basic_info_rescan' || /^basic-/.test(o.id || ''))) { alreadyOk++; continue; }
  if (/paper|no permitting authority/i.test(String(loc.name || ''))) continue;

  let bestPhone = null, bestOffice = null;
  const ranked = [...offices].sort((a, b) => {
    const score = (o) => /clerk|zoning|building|planning|permits?|fiscal|trustee|admin|city hall|village/i.test(o.name || '') ? 1 : 0;
    return score(b) - score(a);
  });
  for (const o of ranked) { const p = phoneOf(o); if (p) { bestPhone = p; bestOffice = o; break; } }
  if (!bestPhone) { noPhone++; continue; }

  plan.push({
    locality_id: loc.id, name: loc.name, state: loc.state, county: loc.county_name || '',
    phone: bestPhone, source_office: bestOffice.name, source_office_id: bestOffice.id || null,
  });
}

console.log(JSON.stringify({ plan: plan.length, already_stamped: alreadyOk, no_phone_lead: noPhone }, null, 1));
fs.writeFileSync('.audit-work/bbs/basic-info-plan.json', JSON.stringify({ generated_at: NOW, entries: plan }, null, 1));

if (process.argv.includes('--apply')) {
  const journal = '.audit-work/outbox.jsonl';
  let written = 0;
  for (const e of plan) {
    const office = {
      id: `basic-${e.locality_id}`,
      name: `${e.name} — general contact (unconfirmed)`,
      office_type: 'General contact',
      contact_phone: e.phone,
      authority_roles: [],
      authority_verification_status: 'needs_verification',
      corroboration_tier: 'basic_unconfirmed',
      recheck_at: recheckAt,
      recheck_reason: 'basic_info_rescan',
      authority_verified_by: VERIFIER,
      authority_verification_notes: `BASIC-INFO PLACEHOLDER — not an authority verification. No role is confirmed for this office; it exists so the workflow has a contact for unresolved roles. Phone lead from fleet research office "${e.source_office}". MUST be re-researched: scheduled for rescan (${RECHECK_DAYS}d). Verifier: ${VERIFIER}.`,
    };
    const loc = arr.find((r) => r.id === e.locality_id);
    if (!loc) continue;
    const offices = [...(loc.offices || []).map((o) => ({ ...o })), office];
    const line = JSON.stringify({ at: Date.now(), attempts: 0, entity: 'PermitLocality', op: 'update', id: e.locality_id, data: { offices } });
    fs.writeFileSync(journal, line + '\n', { flag: 'a' });
    written++;
  }
  console.log(JSON.stringify({ written, journal }, null, 1));
}
