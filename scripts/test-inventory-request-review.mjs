import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

// X7-04 review-UI coverage: the type-restriction filter the reviewer dialog
// applies to server-generated inputs (5th-element type arrays), extracted as
// the pure exported helper visibleReviewInputs. Bagged concrete approves with
// no dimensional inputs while brick dimensions stay brick-only — a regression
// here either strands reviewers (brick dims hidden for brick) or misleads them
// (dims shown for bagged concrete).
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '.tmp-request-review.mjs');
// Plugin stubs — esbuild alias rejects relative specifiers like ./InventoryFormModal.
const stubs = {
  '@/api/base44Client': 'export const base44 = { entities: {}, functions: { invoke: async () => ({ data: { ok: true } }) } }; export const isRetryableFunction = () => false;',
  '@/components/auth/EmailGate': 'export const getSessionToken = () => "test-token";',
  'react-router-dom': 'export const Link = () => null;',
  '@/components/ui/button': 'export const Button = () => null;',
  './InventoryFormModal': 'export default function InventoryFormModal() { return null; }',
  // inventorySources drags in @/entities/all (a virtual build-plugin module) and
  // lucide-react — only its SOURCE_BY_KEY labels matter to the dialog, nothing
  // to the helper under test.
  './inventorySources': 'export const SOURCE_BY_KEY = {};',
  'react': 'export const useState = () => []; export const useEffect = () => {}; export const useCallback = (fn) => fn; export const useRef = () => ({}); export default {};',
  'react/jsx-runtime': 'export const jsx = () => null; export const jsxs = () => null; export const Fragment = 0;',
};
await build({
  entryPoints: [resolve(here, '../src/components/masterInventory/InventoryRequestReview.jsx')],
  bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent',
  jsx: 'automatic',
  define: { 'import.meta.env': '{}' },
  plugins: [{
    name: 'synthetic-review-dependencies',
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, (args) => {
        if (Object.hasOwn(stubs, args.path)) return { path: args.path, namespace: 'synthetic' };
      });
      builder.onLoad({ filter: /.*/, namespace: 'synthetic' }, (args) => ({ contents: stubs[args.path], loader: 'js' }));
    },
  }],
});
const { visibleReviewInputs } = await import(pathToFileURL(out).href);
assert.equal(typeof visibleReviewInputs, 'function', 'helper is exported');

// Server-shaped inputs mirroring the concrete_stone review config: name/cost
// unrestricted, brick dimensions restricted to brick_stone at index 4.
const concreteInputs = [
  ['name', 'Part name', 'text'],
  ['cost_per_unit', 'Unit cost', 'number'],
  ['brick_length_inches', 'Brick length', 'number', true, ['brick_stone']],
  ['brick_width_inches', 'Brick width', 'number', true, ['brick_stone']],
  ['brick_height_inches', 'Brick height', 'number', true, ['brick_stone']],
];

// Bagged concrete selected: brick dimensions hidden, unrestricted inputs visible.
{
  const visible = visibleReviewInputs(concreteInputs, { product_type: 'bagged_concrete' }, { types: ['brick_stone', 'bagged_concrete'] }).map(([key]) => key);
  assert.deepEqual(visible, ['name', 'cost_per_unit'], 'bagged concrete hides every brick dimension');
}

// Brick selected: dimensions visible again.
{
  const visible = visibleReviewInputs(concreteInputs, { product_type: 'brick_stone' }, {}).map(([key]) => key);
  assert.deepEqual(visible, ['name', 'cost_per_unit', 'brick_length_inches', 'brick_width_inches', 'brick_height_inches'], 'brick shows its dimensions');
}

// Empty-type edge (requester proposed no type — the draft starts blank):
// restricted inputs stay hidden until the reviewer actually chooses brick.
{
  const visible = visibleReviewInputs(concreteInputs, { product_type: '' }, {}).map(([key]) => key);
  assert.deepEqual(visible, ['name', 'cost_per_unit'], 'blank type hides restricted inputs');
  const missing = visibleReviewInputs(concreteInputs, {}, {}).map(([key]) => key);
  assert.deepEqual(missing, ['name', 'cost_per_unit'], 'missing type key hides restricted inputs');
}

// Unrestricted inputs: non-array 5th element (or none) never filters out.
{
  const inputs = [['a', 'A', 'text'], ['b', 'B', 'number', true, 'not-an-array'], ['c', 'C', 'number', false]];
  const visible = visibleReviewInputs(inputs, { product_type: 'anything' }, {}).map(([key]) => key);
  assert.deepEqual(visible, ['a', 'b', 'c'], 'non-array restrictions never hide');
}

// Empty restriction array hides for every type.
{
  const inputs = [['x', 'X', 'text', true, []]];
  assert.deepEqual(visibleReviewInputs(inputs, { product_type: 'brick_stone' }, {}).length, 0, 'empty restriction list hides always');
}

// typeKey override: installation catalogs key the restriction off product_type,
// but a config may name another key.
{
  const inputs = [['mount', 'Mount', 'text', true, ['wall']]];
  const config = { typeKey: 'install_type' };
  assert.deepEqual(visibleReviewInputs(inputs, { install_type: 'wall' }, config).length, 1, 'custom typeKey match shows');
  assert.deepEqual(visibleReviewInputs(inputs, { install_type: 'pole' }, config).length, 0, 'custom typeKey mismatch hides');
  assert.deepEqual(visibleReviewInputs(inputs, { product_type: 'wall' }, config).length, 0, 'default key ignored when overridden');
}

// Degenerate inputs: null/undefined/empty are safe.
{
  assert.deepEqual(visibleReviewInputs(null, {}, {}), [], 'null inputs -> empty');
  assert.deepEqual(visibleReviewInputs(undefined, undefined, undefined), [], 'everything missing -> empty');
  assert.deepEqual(visibleReviewInputs([], {}, {}), [], 'empty inputs -> empty');
}

// Inputs array is not mutated.
{
  const inputs = [['a', 'A', 'text', true, ['brick_stone']]];
  visibleReviewInputs(inputs, { product_type: 'other' }, {});
  assert.equal(inputs.length, 1, 'inputs array unmutated');
}

// Static wiring: the dialog filters through the helper (not an inline copy).
{
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(resolve(here, '../src/components/masterInventory/InventoryRequestReview.jsx'), 'utf8');
  assert.match(source, /\.\.\.visibleReviewInputs\(config\?\.inputs, draft, config\)/, 'dialog filters through the helper');
  assert.ok(!source.includes('input[4].includes(draft['), 'no inline filter copy remains');
}

rmSync(out, { force: true });
console.log('PASS inventory-request-review visibleReviewInputs');
