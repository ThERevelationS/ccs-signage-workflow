import { addOneOffPartToProduct, updateManualProductPart } from '../src/components/estimator/parts/customProductService.js';
import { staffEntities } from '../src/components/staff/staffEntities.js';
import { priceEvidenceKey, confirmedPriceEvidence, previewEvidenceMedian, normalizePartPriceEvidence, comparisonUnit } from '../src/components/estimator/experience/ai/priceEvidencePreview.js';
import { base44 } from '@/api/base44Client';
import { getSessionToken } from '@/components/auth/EmailGate';
import fs from 'node:fs';

const out = { steps: [] };
const step = (name, data) => { out.steps.push({ name, ...data }); console.log('STEP', name, JSON.stringify(data).slice(0, 300)); };
const ESTIMATE_ID = '6b2957129e4ee9f82fbf773a';

// Phase 1: use the duplicated foundation product already on the estimate
const estimate = await staffEntities.AllInOneEstimate.get(ESTIMATE_ID);
if (!estimate) throw new Error('estimate not found');
step('estimate-loaded', { status: estimate.status, lines: (estimate.line_items||[]).length, updated: estimate.updated_date });
const foundationLine = (estimate.line_items||[]).find(l => l.module_key === 'foundation' && l.builder_product_id);
if (!foundationLine) throw new Error('no foundation builder product line on the fixture');
const builderProductId = foundationLine.builder_product_id;
step('using-builder-product', { builderProductId: builderProductId.slice(-6), lineId: (foundationLine.line_id||'').slice(-6) });

// Phase 2: add the one-off manual part through the real service
const part = await addOneOffPartToProduct({
  builderProductId,
  expectedEstimateUpdatedAt: estimate.updated_date || '',
  draft: {
    name: 'Bagged concrete', target_source_key: 'concrete_stone',
    unit_type: 'bag', cost_per_unit: '5.00', quantity: '10',
    description: 'QA evidence chain probe part', supplier: '', notes: '',
  },
});
step('oneoff-part-added', { partId: part.id.slice(-6), cost: part.frozen_unit_cost, sync: part.builder_sync_state });

// Phase 3: live inventory search (exactly what the panel does)
const searchRes = await base44.functions.invoke('estimatorPriceEvidenceAction', {
  action: 'search_inventory', session_token: getSessionToken(),
  item_description: 'Bagged concrete', unit_label: 'bag',
});
const result = searchRes?.data;
if (!result?.success) throw new Error('search failed: ' + JSON.stringify(result).slice(0,200));
const rows = result.evidence || [];
step('inventory-searched', { rows: rows.length, incomplete: result.incomplete_sources || [] });
if (!rows.length) throw new Error('no evidence rows returned live');

// Phase 4: staff confirmation of all comparable rows (operator decision), median via real modules
const unit = 'bag';
const confirmed = new Set();
for (const row of rows) {
  const key = priceEvidenceKey(row);
  if (key) confirmed.add(key);
}
const { amounts, cents } = previewEvidenceMedian(rows, confirmed, unit);
step('median-computed', { amounts, cents });
if (cents == null) throw new Error('no median — confirmation produced nothing');
const cost = cents / 100;
const confirmedRows = confirmedPriceEvidence(rows, confirmed, unit);
const staged = normalizePartPriceEvidence(confirmedRows, unit, cost);
step('evidence-staged', { rows: staged.length, cost });

// Phase 5: save through the real guarded mutation
const saved = await updateManualProductPart(part.id, {
  frozen_unit_cost: cost,
  price_evidence: confirmedRows,
  manual_cost_override_reason: 'ZZ QA: X5-03 evidence chain live validation',
}, { expectedEstimateUpdatedAt: '', expectedPartUpdatedAt: part.updated_date || '' });
step('part-saved', { cost: saved.frozen_unit_cost, evidence: Array.isArray(saved.price_evidence) ? saved.price_evidence.length : 0 });

// Phase 6: independent readback
const readback = await staffEntities.BuilderPart.get(part.id);
out.readback = {
  cost: readback.frozen_unit_cost,
  qty: readback.quantity,
  extended: readback.frozen_extended_cost,
  price_state: readback.price_state,
  manual_override: !!readback.manual_cost_override,
  evidenceCount: Array.isArray(readback.price_evidence) ? readback.price_evidence.length : 0,
  evidenceRows: (readback.price_evidence || []).map(r => ({
    source_type: r.source_type, cents: r.unit_cost_cents, unit: r.unit_label,
    verified: r.verification_status, hasQuote: !!r.quoted_text, hasUrl: !!r.url,
    checked: r.checked_at, invEntity: r.inventory_entity, invId: (r.inventory_part_id||'').slice(-6),
  })),
};
out.estimateId = ESTIMATE_ID;
out.partId = part.id;
out.builderProductId = builderProductId;
fs.writeFileSync('.audit-work/x503-chain-result.json', JSON.stringify(out, null, 1));
console.log('CHAIN-RESULT ' + JSON.stringify(out.readback));
