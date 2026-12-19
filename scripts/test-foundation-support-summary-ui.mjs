// scripts/test-foundation-support-summary-ui.mjs
// Server-render integration check: ReinforcementDraftGeometry actually renders
// the derivation readout for a derivable draft and suppresses it otherwise.
// renderToStaticMarkup — no browser, no I/O, no records.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reactPath = path.dirname(require.resolve('react/package.json'));
const reactDomPath = path.dirname(require.resolve('react-dom/package.json'));

fs.mkdirSync('.audit-work/foundation-summaryui01', { recursive: true });
// Alias react/react-dom to the real installs so the component and the renderer
// share one React instance.
const bundle = await esbuild.build({
  entryPoints: ['src/components/estimator/foundation/ReinforcementDraftGeometry.jsx'],
  bundle: true, format: 'esm', platform: 'node', write: false,
  loader: { '.js': 'jsx', '.jsx': 'jsx' },
  // react/react-dom stay external so the bundle and the renderer below resolve
  // the same node_modules instance — bundling CJS react into ESM nulls the
  // default export interop.
  external: ['react', 'react-dom', 'react/*', 'react-dom/*'],
});
fs.writeFileSync('.audit-work/foundation-summaryui01/panel.bundle.mjs', bundle.outputFiles[0].text);
const { default: ReinforcementDraftGeometry } = await import(
  pathToFileURL(path.resolve('.audit-work/foundation-summaryui01/panel.bundle.mjs')).href
);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};

const item = {
  component_id: 'cmp-1', foundation_type: 'spread_foot',
  length_inches: 96, width_inches: 96, depth_inches: 12, quantity: 1, include_rebar: true,
};
const mkDraft = (supports) => ({
  schema_version: 1,
  design: {
    version: 2, bar_diameter_inches: '0.5',
    cover_inches: { side: '3', top: '3', bottom: '3' },
    supports,
    spread: { mats: [{ id: 'm1', bearing_elevation_inches: '3', max_spacing_x_inches: '12', max_spacing_z_inches: '12' }], inter_mat_ties: [] },
    pillar: { hoops: [], longitudinal: {} },
  },
  material: { kind: 'catalog', inventory_id: 'rebar1' },
  overrides: { quantity_ft: null, cost_per_ft: null },
});
const render = (draft) => renderToStaticMarkup(
  React.createElement(ReinforcementDraftGeometry, {
    draft, item, supportCatalog: [], disabled: false, onChange: () => {},
  })
);

ok('renders the derivation readout with count and stand height for a derivable draft', () => {
  const html = render(mkDraft({ mode: 'auto', spacing_inches: '24' }));
  assert.match(html, /support-derivation-summary/);
  assert.match(html, /Derives 25 supports per footing/);
  assert.match(html, /25 for mat m1 at 3 in stand height/);
});
ok('ceiling-derived spacing carries the disclosure in the readout', () => {
  const html = render(mkDraft({ mode: 'auto', spacing_inches: '' }));
  assert.match(html, /Derives 16 supports per footing/);
  assert.match(html, /not a project specification/);
});
ok('unconfigured mode renders no readout', () => {
  const html = render(mkDraft({ mode: 'unconfigured' }));
  assert.ok(!html.includes('support-derivation-summary'));
});
ok('manual without spacing renders no readout (nothing derivable yet)', () => {
  const html = render(mkDraft({ mode: 'manual', spacing_inches: '' }));
  assert.ok(!html.includes('support-derivation-summary'));
});
ok('off mode renders no readout', () => {
  const html = render(mkDraft({ mode: 'off', reason: 'mud slab' }));
  assert.ok(!html.includes('support-derivation-summary'));
});
ok('the readout never prices anything — no cost figures in the markup', () => {
  const html = render(mkDraft({ mode: 'auto', spacing_inches: '24' }));
  const summary = html.match(/support-derivation-summary[^<]*<\/p>/)?.[0] ?? '';
  assert.ok(!summary.includes('$'), 'no dollar amounts in the readout');
});

console.log(`foundation-support-summary-ui passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
process.exit(0);
