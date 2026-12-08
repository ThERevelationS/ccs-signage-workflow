#!/usr/bin/env node
// Revert ky-state-electrical-default verifications in counties whose DHBC
// sheet names a local electrical inspector — the state-fallback premise is
// false there. Demotes the state office to needs_verification and lifts
// covered_elsewhere tombstones that pointed at it.
import fs from 'node:fs';
import { getMirror } from './lib/entity-mirror.mjs';
import { enqueue } from './lib/outbox.mjs';

const VERIFIER = 'ky-state-electrical-default';
const localElec = JSON.parse(fs.readFileSync('.audit-work/ky-dhbc/local-electrical.json', 'utf8'));
const counties = new Set(Object.entries(localElec).filter(([, v]) => v).map(([c]) => c.toLowerCase()));
const now = new Date().toISOString();
let reverted = 0, tombstonesLifted = 0;

const mirror = getMirror('localities');
for (const loc of (mirror.rows || []).filter((l) => l?.state === 'KY' && !l?.duplicate_of)) {
  const cn = String(loc.county_name || '').replace(/\s*\/.*$/, '').replace(/\s+County$/i, '').trim().toLowerCase();
  if (!counties.has(cn)) continue;
  const offices = (loc.offices || []).map((o) => ({ ...o }));
  const idx = offices.findIndex((o) => o.authority_verified_by === VERIFIER);
  if (idx < 0) continue;
  const target = offices[idx];
  // lift tombstones that cite the state office as covering
  let lifted = 0;
  for (const o of offices) {
    if (!o.not_applicable_roles) continue;
    for (const [role, rec] of Object.entries(o.not_applicable_roles)) {
      if (rec?.verdict === 'covered_elsewhere' && rec?.na_by === VERIFIER) {
        delete o.not_applicable_roles[role];
        lifted++;
      }
    }
    if (Object.keys(o.not_applicable_roles).length === 0) delete o.not_applicable_roles;
  }
  const note = `[reverted ${now.slice(0, 10)}: the DHBC county sheet for ${loc.county_name} names a local certified electrical inspector, so the 815 KAR 35:020 state fallback does not apply here — needs verification of the actual local inspector]`;
  offices[idx] = {
    ...target,
    authority_verification_status: 'needs_verification',
    recheck_reason: 'conflicting evidence: local electrical inspector named on DHBC county sheet',
    recheck_at: now,
    authority_verification_notes: `${target.authority_verification_notes || ''} ${note}`.trim(),
    contact_notes: `${target.contact_notes || ''} ${note}`.trim(),
  };
  delete offices[idx].authority_verified_at;
  delete offices[idx].verified_at;
  const office_change_log = [...(loc.office_change_log || []), { at: now, summary: `${VERIFIER} revert: county sheet names a local electrical inspector; tombstones lifted ${lifted}`, office_count: offices.length, verified_count: offices.filter((o) => o.authority_verification_status === 'staff_verified').length }].slice(-20);
  enqueue({ entity: 'PermitLocality', op: 'update', id: loc.id, data: { offices, office_change_log }, mirror: 'localities', note: `${loc.name}, KY — electrical fallback revert (local inspector exists)`, priority: 1 });
  reverted++;
  tombstonesLifted += lifted;
}
console.log(JSON.stringify({ reverted, tombstonesLifted }));
