#!/usr/bin/env node
// Noise-corrected reclassification of the township zoning extraction.
// The original pass classified any label area with meaningful red pixels as
// "partial" — but thin red COUNTY BOUNDARY lines crossing the sampling window
// produce low red density (3-5%), while the true partial-zoning hatch is a
// dense uniform red grid (>>10%). Below 10% red we ignore red pixels entirely
// and classify on the solid-vs-white balance; at/above 10% the hatch is real.
import fs from 'node:fs';

const SRC = '.audit-work/bbs/oh-township-zoning.json';
const OUT = '.audit-work/bbs/oh-township-zoning-v2.json';

const d = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const out = { ...d, reclassified_at: new Date().toISOString(), results: [] };
const counts = {};
for (const r of d.results) {
  const rec = { ...r, original_status: r.status };
  if (r.status === 'partial' && (r.fracRed || 0) < 0.1) {
    const denom = (r.fracSolid || 0) + (r.fracWhite || 0);
    const ratio = denom > 0 ? (r.fracSolid || 0) / denom : 0;
    if (ratio > 0.65) { rec.status = 'township_zoning'; rec.reclass = 'boundary_noise_to_solid'; }
    else if (ratio < 0.35) { rec.status = 'no_zoning'; rec.reclass = 'boundary_noise_to_white'; }
    else { rec.status = 'uncertain'; rec.reclass = 'boundary_noise_mixed'; }
  } else if (r.status === 'partial') {
    rec.reclass = 'true_partial_hatch';
  }
  counts[rec.status] = (counts[rec.status] || 0) + 1;
  out.results.push(rec);
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
const reclass = {};
for (const r of out.results) if (r.reclass) reclass[r.reclass] = (reclass[r.reclass] || 0) + 1;
console.log('reclassified statuses:', JSON.stringify(counts));
console.log('reclass actions:', JSON.stringify(reclass));
console.log('out:', OUT);
