import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { verifyPriceEvidenceContent } from '../base44/shared/priceEvidenceMatch.mjs';

const quote = 'Aluminum bracket USD $1,234.56 per piece';
const match = (html, text = quote, cost = 123456) => verifyPriceEvidenceContent(html, {
  quotedText: text, unitCostCents: cost,
}).verification_status;

assert.equal(match('<p>Aluminum&nbsp; bracket <strong>1234.56</strong> per piece</p>'), 'verified');
assert.equal(match('<p>Aluminum bracket $1,234.56 per piece.</p>'), 'verified');
assert.equal(match('<p>Aluminum bracket per piece</p><p>Other SKU $1,234.56</p>', 'Aluminum bracket per piece'), 'mismatch');
assert.equal(match('<p>Aluminum bracket $999 per piece</p><p>Other SKU $1,234.56</p>'), 'mismatch');
assert.equal(match('<script>Aluminum bracket $1,234.56 per piece</script>'), 'mismatch');
assert.equal(match('<template>Aluminum bracket $1,234.56 per piece</template>'), 'mismatch');
assert.equal(match('<p>Aluminum bracket -$1,234.56 per piece</p>'), 'mismatch');
assert.equal(match('<p>Aluminum bracket $12.00 each</p>', 'Aluminum bracket $12 each', 1200), 'verified');
assert.equal(match('<p>Aluminum bracket $12.001 each</p>', 'Aluminum bracket $12 each', 1200), 'mismatch');
// Punctuation dashes before a price must not poison extraction (X2-07 live
// validation finding): typography like "bracket — $7.83" is commonplace on
// vendor pages; only an attached sign marks a negative amount.
assert.equal(match('<p>Mounting bracket, 4 inch — $7.83 each — in stock.</p>', 'Mounting bracket, 4 inch — $7.83 each — in stock.', 783), 'verified');
assert.equal(match('<p>Mounting bracket - $7.83 each</p>', 'Mounting bracket - $7.83 each', 783), 'verified');
assert.equal(match('<p>Aluminum bracket -$1,234.56 per piece</p>', 'Aluminum bracket -$1,234.56 per piece', 123456), 'mismatch');

const schema = JSON.parse(readFileSync(new URL('../base44/entities/EstimatorPriceEvidence.jsonc', import.meta.url), 'utf8'));
for (const key of ['evidence_id', 'module_key', 'source_type', 'unit_cost_cents', 'quoted_text', 'captured_at', 'verified_at']) {
  assert.ok(schema.properties[key], key);
}
for (const op of ['read', 'create', 'update', 'delete']) {
  assert.equal(schema.rls[op].user_condition.role, '__estimatorpriceevidence_backend_only__');
}

const entry = 'base44/functions/estimatorPriceEvidenceAction/entry.ts';
const compiled = buildSync({ entryPoints: [entry], bundle: true, format: 'cjs', platform: 'node', write: false,
  external: ['npm:*', '../../shared/signShopSession.ts', '../../shared/entityRateLimitRetry.ts'],
}).outputFiles[0].text;
let handler;
let stored;
let trusted = '';
let networkCalls = 0;
let fetchImpl = async () => { throw new Error('Unexpected fetch'); };
const Inventory = { get: async () => ({ id: 'part', cost_per_unit: 12, unit_type: 'per_piece',
  supplier: 'Actual supplier', material_type: 'Aluminum', product_type: 'Angle', size: '2x2' }),
  list: async (_, limit, skip) => {
    assert.equal(limit, 100);
    if (!skip) return Array.from({ length: limit }, (_, i) => ({ id: `filler-${i}`, material_type: 'Steel' }));
    assert.equal(skip, 100);
    return [
      { id: 'part', material_type: 'Aluminum', product_type: 'Angle', size: '2x2', unit_type: 'per_piece', cost_per_unit: 12 },
      { id: 'wrong-size', material_type: 'Aluminum', product_type: 'Angle', size: '3x3', unit_type: 'per_piece', cost_per_unit: 10 },
      { id: 'wrong-unit', material_type: 'Aluminum', product_type: 'Angle', size: '2x2', unit_type: 'per_foot', cost_per_unit: 2 },
      { id: 'retired', material_type: 'Aluminum', product_type: 'Angle', size: '2x2', unit_type: 'per_piece', cost_per_unit: 2, deleted: true },
    ];
  } };
const EstimatorPriceEvidence = {
  create: async (row) => (stored = { id: 'row', updated_date: 'v1', ...row }),
  get: async () => ({ ...stored }),
  updateMany: async (query, update) => {
    if (Object.entries(query).some(([key, value]) => stored[key] !== value)) return { updated: 0 };
    Object.assign(stored, update.$set, { updated_date: `${stored.updated_date}+1` });
    return { updated: 1 };
  },
};
const emptySources = Object.fromEntries([
  'FoundationInventory', 'ChannelLetterInstallEquipment', 'ChannelLetterInstallInventory', 'DimensionalLetterMaterial',
  'VinylInventory', 'SignLightingInventory', 'LaborServiceInventory', 'SignPartsSuppliesInventory',
].map((name) => [name, { list: async () => [] }]));
const SignHardwareInventory = { list: async () => [
  { id: 'hardware', item_name: 'Aluminum angle', size: '2x2', pricing_mode: 'per_piece', cost_per_unit: 14 },
] };
const client = { asServiceRole: { entities: { ...emptySources, Inventory, SignHardwareInventory, EstimatorPriceEvidence } } };
new Function('require', 'Deno', 'fetch', compiled)(
  (name) => ({
    'npm:@base44/sdk@0.8.53': { createClientFromRequest: () => client },
    '../../shared/signShopSession.ts': { authenticateSignShopSession: async (_, token) => token ? { email: 'staff@example.test' } : null },
    '../../shared/entityRateLimitRetry.ts': { withEntityRateLimitRetry: (value) => value },
  })[name],
  {
    serve: (fn) => { handler = fn; },
    env: { get: () => trusted },
    resolveDns: async (_, type) => type === 'A' ? ['93.184.215.14'] : [],
  },
  (...args) => { networkCalls++; return fetchImpl(...args); },
);
const send = (data) => handler(new Request('https://app.example.test', { method: 'POST', body: JSON.stringify(data) }));
const search = { action: 'search_inventory', session_token: 'fixture', item_description: 'Aluminum angle 2x2', unit_label: 'each' };
assert.equal((await send({ ...search, session_token: '' })).status, 401);
assert.equal((await send({ ...search, unit_label: 'unknown' })).status, 400);
const result = await (await send(search)).json();
assert.deepEqual(result.incomplete_sources, []);
assert.deepEqual(result.evidence.map(({ inventory_part_id, unit_cost_cents }) => [inventory_part_id, unit_cost_cents]),
  [['hardware', 1400], ['part', 1200]]);
assert.ok(result.evidence.every(({ requires_match_confirmation, unit_label }) => requires_match_confirmation && unit_label === 'ea'));
assert.equal(stored, undefined);
assert.equal(networkCalls, 0);
emptySources.VinylInventory.list = async () => { throw new Error('fixture catalog unavailable'); };
assert.deepEqual((await (await send(search)).json()).incomplete_sources, ['VinylInventory']);
const inventory = { action: 'create', session_token: 'fixture', module_key: 'metal', item_description: 'Bracket',
  source_type: 'inventory_record', inventory_part_id: 'part', unit_cost_cents: 1200, unit_label: 'ea', vendor_name: 'Client override' };
assert.equal((await send({ ...inventory, session_token: '' })).status, 401);
assert.equal((await send({ ...inventory, unit_cost_cents: 1700 })).status, 409);
assert.equal((await send({ ...inventory, unit_label: 'lb' })).status, 409);
assert.equal((await send(inventory)).status, 201);
assert.equal(stored.vendor_name, 'Actual supplier');
assert.equal(stored.item_description, 'Aluminum Angle');
assert.equal(stored.spec_text, '2x2');
assert.equal(stored.verification_status, 'verified');
const recheck = await (await send({ action: 'verify', session_token: 'fixture', id: 'row' })).json();
assert.equal(recheck.results[0].error, 'verification_rate_limited');

const vendor = { ...inventory, source_type: 'vendor_page', inventory_part_id: undefined,
  url: 'https://vendor.example.test/item', quoted_text: 'Aluminum bracket $12 each' };
assert.equal((await send({ ...vendor, quoted_text: '' })).status, 400);
assert.equal((await send({ ...vendor, currency: 'CAD' })).status, 400);
assert.equal((await send(vendor)).status, 201);
assert.equal(stored.verification_status, 'unreachable');
assert.equal(networkCalls, 0);
trusted = 'https://vendor.example.test';
fetchImpl = async () => new Response(null, { status: 302, headers: { location: 'https://unknown.example.test' } });
await send(vendor);
assert.equal(stored.verification_status, 'unreachable');
assert.equal(networkCalls, 1);
fetchImpl = async () => new Response('<p>Aluminum bracket $12.00 each</p>', { headers: { 'content-type': 'text/html' } });
await send(vendor);
assert.equal(stored.verification_status, 'verified');
stored.verified_at = '2025-01-01T00:00:00.000Z';
const verify = () => send({ action: 'verify', session_token: 'fixture', id: 'row' }).then((response) => response.json());
const before = networkCalls;
const concurrent = await Promise.all([verify(), verify()]);
assert.equal(networkCalls - before, 1);
assert.equal(concurrent.filter((response) => response.results[0].ok).length, 1);
console.log('PASS estimator-price-evidence');
