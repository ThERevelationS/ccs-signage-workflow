// Targeted zoning-authority proof campaign for the sign/zoning-family
// needs-review remainder. These offices mostly exhausted adjudication on
// covered_elsewhere rejections — verdicts that produce NO research boost —
// so the question that actually settles them was never asked: does this
// township have zoning at all, and if so who administers it? Emits one
// zoning_authority_proof boost per office with a two-sided proof
// expectation: find the authority, or find official proof none exists
// (a township without a zoning resolution has no sign/zoning permit
// authority — which is itself the not_applicable evidence). Either answer
// terminates the office honestly; silence terminates it exists_unproven.
// Dry-run by default; --apply writes the boosts.
import { readFileSync } from 'node:fs';
import { addBoostsOnce } from './lib/research-boost.mjs';

const APPLY = process.argv.includes('--apply');
const ZONING_FAMILY = new Set(['sign_permit', 'zoning', 'planning', 'historic_review', 'right_of_way']);
const CASCADE_ROLES = new Set(['building', 'electrical_permit', 'electrical_inspection']);

const rows = JSON.parse(readFileSync('.audit-work/needs-review-full.json', 'utf8')).rows || [];
const targets = [];
for (const row of rows) {
  const missing = row.missing_roles || [];
  const zoningRoles = missing.filter((r) => ZONING_FAMILY.has(r));
  const hasCascade = missing.some((r) => CASCADE_ROLES.has(r));
  if (!zoningRoles.length || hasCascade) continue; // mixed rows are handled by the cascade/partial-resolution path
  targets.push({ row, zoningRoles });
}

const question = (role, name, state) => {
  switch (role) {
    case 'sign_permit':
    case 'zoning':
      return `Determine whether ${name}, ${state} has its own zoning resolution. Find one of: (1) the township zoning resolution or the zoning inspector/zoning commission page naming who administers it, (2) a county planning or auditor page listing zoned townships that shows this township's status, or (3) an official statement or township trustee page showing the township has no zoning — a township without a zoning resolution has no local sign/zoning permit authority at all, and that negative proof is the answer. Quote whatever official page settles it.`;
    case 'right_of_way':
      return `Find who administers right-of-way/road permits for township roads in ${name}, ${state}: the township road department, road superintendent, or trustee page describing road maintenance — Ohio townships ordinarily maintain their own roads. Alternatively find official evidence the county engineer maintains these roads instead. Quote the official page.`;
    case 'historic_review':
      return `Determine whether ${name}, ${state} has any local historic district, landmark ordinance, or design-review authority. Find the ordinance or overlay district listing if one exists; otherwise find official evidence (township zoning resolution table of contents, codified ordinance index, or trustee page) showing there is no such local authority. Quote the official page either way.`;
    case 'planning':
      return `Find the planning authority for ${name}, ${state}: a township zoning/planning commission or the county regional planning commission page showing it serves this township. Quote the official page naming it.`;
    default:
      return `Find the authority responsible for ${role} in ${name}, ${state}, or official proof no such local authority exists. Quote the official page.`;
  }
};

// Ledger rows carry jurisdiction as a combined "Name, ST" string and office
// as a plain name string — parse both apart for the question templates.
const parseJurisdiction = (j) => {
  const m = String(j || '').match(/^(.*),\s*([A-Z]{2})$/);
  return m ? { name: m[1], state: m[2] } : { name: String(j || ''), state: '' };
};

const records = [];
for (const { row, zoningRoles } of targets) {
  const { name, state } = parseJurisdiction(row.jurisdiction);
  const officeName = typeof row.office === 'string' ? row.office : row.office?.name || row.office_id;
  const roles = [...new Set(zoningRoles)];
  const questions = roles.map((r) => question(r, name, state));
  records.push({
    type: 'zoning_authority_proof',
    locality_id: row.locality_id,
    jurisdiction: name,
    state,
    finding: {
      type: 'zoning_authority_proof',
      offices: [row.office_id].filter(Boolean),
      roles,
      missing_proof: questions.join(' '),
      reason: `Sign/zoning-family roles on ${officeName} exhausted adjudication without ever asking the settling question: does this jurisdiction have zoning authority at all? ${questions.join(' ')}`,
    },
  });
}

console.log(`needs-review rows scanned: ${rows.length}`);
console.log(`sign/zoning-only target offices: ${targets.length}`);
if (!APPLY) {
  console.log('dry-run — sample record:');
  console.log(JSON.stringify(records[0], null, 1)?.slice(0, 900));
  console.log('rerun with --apply to write boosts');
} else {
  const results = addBoostsOnce(records);
  const wrote = results.filter((r) => r?.bid && !r.already).length;
  const already = results.filter((r) => r?.already).length;
  const capped = results.filter((r) => r?.loop_capped).length;
  console.log(`boosts written: ${wrote} | already pending: ${already} | loop-capped: ${capped}`);
}
