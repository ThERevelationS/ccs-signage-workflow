#!/usr/bin/env node
// E5-01 — verdict quality sampling digest. Renders a human-readable markdown
// digest of recent yes-verdicts (promotions) with the exact evidence behind
// each one — office, role, quote, source URL — so Brett can spot-check
// verdict quality without reading raw JSONL. Quality retention needs a
// feedback loop; this is the loop's output.
// Usage: node scripts/permitting-verdict-digest.mjs [--count 40] [--out .audit-work/verdict-digest.md]
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const count = Math.max(1, Number(args[args.indexOf('--count') + 1]) || 40);
const outPath = args.includes('--out') ? args[args.indexOf('--out') + 1] : '.audit-work/verdict-digest.md';

function loadJson(p) { return JSON.parse(readFileSync(p, 'utf8')); }
function rowsOf(x) { return Array.isArray(x) ? x : (x.rows || Object.values(x)[0] || []); }
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const localities = rowsOf(loadJson('.audit-work/mirrors/localities.json'));
const profiles = [...rowsOf(loadJson('.audit-work/mirrors/profiles-oh.json')), ...rowsOf(loadJson('.audit-work/mirrors/profiles-ky.json'))];
const locById = new Map(localities.map((l) => [l.id, l]));
const profById = new Map(profiles.map((p) => [p.id, p]));

const promotions = readFileSync('.audit-work/verify-promotions.jsonl', 'utf8')
  .split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const sample = promotions.slice(-count).reverse();

// Evidence lookup mirrors the verifier's L2/L3 idea, simplified: same role,
// office-name substring overlap in either direction, else any same-role entry.
function evidenceFor(profile, officeName, role) {
  const entries = Array.isArray(profile?.office_research?.roles) ? profile.office_research.roles : [];
  const sameRole = entries.filter((e) => e.role === role);
  if (!sameRole.length) return null;
  const on = norm(officeName);
  const nameHit = sameRole.find((e) => {
    const en = norm(e.office_name);
    return en && on && (en.includes(on) || on.includes(en) || en.split(' ').filter((w) => w.length > 4 && on.includes(w)).length >= 2);
  });
  return nameHit || sameRole.find((e) => e.responsibility_quote && e.official_source_url) || sameRole[0];
}

const lines = [];
const stats = { promotions: sample.length, with_quote: 0, no_evidence: 0, offices_missing: 0 };
lines.push('# Verdict quality digest — yes-verdicts for spot-check');
lines.push('');
lines.push(`Generated ${new Date().toISOString()} · last ${sample.length} promotions · each entry shows the evidence the verdict rests on.`);
lines.push('Check: does the quote actually prove this office handles this role, and is the URL an official source?');
lines.push('');

sample.forEach((p, i) => {
  const when = new Date(p.at).toISOString().slice(0, 16).replace('T', ' ');
  lines.push(`## ${i + 1}. ${p.jurisdiction} — ${p.office}`);
  lines.push(`_promoted ${when}Z · roles: ${(p.roles || []).join(', ')}_`);
  lines.push('');
  const loc = locById.get(p.locality_id);
  const profile = loc && profById.get(loc.jurisdiction_profile_id);
  if (!profile) {
    stats.offices_missing++;
    lines.push('> ⚠ profile not found in mirror — evidence unavailable');
    lines.push('');
    return;
  }
  for (const role of p.roles || []) {
    const ev = evidenceFor(profile, p.office, role);
    if (!ev || !ev.responsibility_quote) {
      stats.no_evidence++;
      lines.push(`- **${role}**: ⚠ no quotable evidence entry found`);
      continue;
    }
    stats.with_quote++;
    const q = String(ev.responsibility_quote).replace(/\s+/g, ' ').trim();
    const quote = q.length > 280 ? q.slice(0, 277) + '…' : q;
    lines.push(`- **${role}** — evidence entry office: "${ev.office_name || '?'}"`);
    lines.push(`  - quote: "${quote}"`);
    lines.push(`  - source: ${ev.official_source_url || '(none)'}`);
    if (ev.service_area) lines.push(`  - service area: ${String(ev.service_area).slice(0, 120)}`);
  }
  lines.push('');
});

lines.push('---');
lines.push(`coverage: ${stats.with_quote} role-evidence pairs rendered · ${stats.no_evidence} roles without quotable evidence · ${stats.offices_missing} promotions with no profile in mirror`);
writeFileSync(outPath, lines.join('\n'));
console.log(`digest written: ${outPath} — ${sample.length} promotions, ${stats.with_quote} evidence pairs, ${stats.no_evidence} missing evidence, ${stats.offices_missing} missing profiles`);
