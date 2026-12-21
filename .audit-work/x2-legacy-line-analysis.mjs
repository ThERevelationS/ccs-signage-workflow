// X2-01b decision support: classify the shape distribution of legacy estimate lines
// (no module_key). Decision-critical ratio: builder-linked (mechanically classifiable)
// vs freeform/blank/kit/import (needs a design answer). Bounded sample, read-only.
import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const BASE = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const out = { generated: new Date().toISOString(), estimates_scanned: 0, lines_total: 0, shapes: {}, module_keys: {}, errors: [] };
const classify = (line) => {
  if (line.module_key) return 'has_module_key';
  if (line.builder_product_id) return 'legacy_builder_linked';
  const type = String(line.line_type || line.type || '').toLowerCase();
  if (type) return `legacy_typed:${type}`;
  if (line.is_blank || type === 'blank') return 'legacy_blank';
  const keys = Object.keys(line).filter((k) => line[k] != null && line[k] !== '').join(',');
  if (!line.project_name && !line.client_product_name && !line.description) return 'legacy_minimal';
  return 'legacy_freeform';
};
let cursor = 0;
const PAGE = 100;
const MAXPAGES = 4;
for (let page = 0; page < MAXPAGES; page++) {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity: 'AllInOneEstimate', op: 'filter', query: {}, sort: '-created_date', limit: PAGE, offset: page * PAGE }) });
  const d = await res.json().catch(() => null);
  const items = d?.items || [];
  if (!items.length) { out.errors.push(`page ${page}: no items (status ${res.status})`); break; }
  for (const est of items) {
    out.estimates_scanned += 1;
    for (const line of (est.line_items || [])) {
      out.lines_total += 1;
      const shape = classify(line);
      out.shapes[shape] = (out.shapes[shape] || 0) + 1;
      if (line.module_key) out.module_keys[line.module_key] = (out.module_keys[line.module_key] || 0) + 1;
    }
  }
  if (items.length < PAGE) break;
}
writeFileSync('.audit-work/x2-legacy-line-analysis.json', JSON.stringify(out, null, 1));
console.log('estimates:', out.estimates_scanned, 'lines:', out.lines_total);
console.log('shapes:', JSON.stringify(out.shapes, null, 1));
console.log('module_keys present:', JSON.stringify(out.module_keys));
if (out.errors.length) console.log('errors:', out.errors);
