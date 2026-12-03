// Batch instruction hoisting — the credit-efficiency regression test.
// Judge units share one fixed rulebook; a batch must send it ONCE, keep every
// unit's data + id, preserve the output contract, and fall back to inline
// prompts for legacy/mixed units.
import assert from 'node:assert/strict';
import { judgeUnit } from './lib/promote-judge.mjs';
import { batchPrompt } from './lib/devin-llm.mjs';

const roles = [
  { role: 'sign_permits', entry_office_name: 'Building Dept', quote: 'The Building Department issues sign permits for the Village.', url: 'https://x.test/a' },
  { role: 'electrical_permits', entry_office_name: 'County Inspections', quote: 'Electrical inspections are performed by the county.', url: 'https://x.test/b' },
];
const units = [];
for (let i = 0; i < 10; i++) units.push({ ...judgeUnit(`office${i}`, { jurisdiction: `Town${i}`, office_name: `Dept${i}` }, roles), kind: 'judge' });

// hoist correctness
const hoisted = batchPrompt(units);
assert.equal(hoisted.split('permit-authority evidence judge').length - 1, 1, 'instructions appear exactly once');
assert.ok(units.every((u, i) => hoisted.includes(`Town${i}`)), 'every unit jurisdiction present');
assert.ok(units.every((u) => hoisted.includes(u.id)), 'every unit id present');
assert.ok(hoisted.includes('SHARED INSTRUCTIONS'), 'shared-instructions framing present');
assert.ok(hoisted.includes('{"results":[{"id":"<unit id>","output":{...}}]}'), 'output contract intact');
assert.ok(hoisted.includes('sign permits for the Village'), 'role quote data survives');
assert.ok(!hoisted.includes('"prompt"'), 'slim units carry no inline prompt');

// the money assertion: a full judge batch shrinks decisively
const inlineCost = units.reduce((n, u) => n + u.prompt.length, 0);
const ratio = inlineCost / hoisted.length;
assert.ok(ratio > 2.5, `batch input shrinks >2.5x (got ${ratio.toFixed(2)}x)`);

// single-unit batches hoist harmlessly
const single = batchPrompt(units.slice(0, 1));
assert.ok(single.includes('SHARED INSTRUCTIONS'));

// legacy/mixed units fall back to inline prompts
const legacy = [{ id: 'x1', prompt: 'do the legacy thing', schema: {} }];
const fb = batchPrompt(legacy);
assert.ok(fb.includes('do the legacy thing'), 'legacy prompt inlined');
assert.ok(!fb.includes('SHARED INSTRUCTIONS'), 'no hoisting for legacy units');
const mixed = batchPrompt([...units.slice(0, 2), ...legacy]);
assert.ok(!mixed.includes('SHARED INSTRUCTIONS'), 'mixed batch stays inline (no unit loses its prompt)');
assert.ok(mixed.includes('do the legacy thing'));

// instructions diverging across units (different prompt versions mid-deploy) never hoist
const drifted = units.slice(0, 2).map((u, i) => ({ ...u, instructions: u.instructions + (i ? 'x' : '') }));
assert.ok(!batchPrompt(drifted).includes('SHARED INSTRUCTIONS'), 'diverged instructions never hoist');

console.log(`PASS batch-hoist: instructions sent once, data complete, contract stable, ${ratio.toFixed(1)}x input reduction on a full judge batch`);
