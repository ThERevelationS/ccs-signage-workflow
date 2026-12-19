// scripts/test-foundation-entry-notice-export.mjs
// Behavioral suite for three small pure modules:
//   foundationFtInEntry (O-093) — feet/inches dimension parsing. Money-critical:
//     a misparsed dimension silently inflates or shrinks concrete volume —
//     the documented ambiguity rules are pinned verbatim.
//   foundationPreliminaryNotice (O-119) — the preliminary-engineering disclosure
//     that must persist on every structural concept (S26/S35's honesty surface).
//   foundationPlanExport — plan/elevation/BOM SVG builders: valid SVG output,
//     honest empty scenes, never a crash on malformed rows.
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const build = async (entry, out) => {
  const bundle = await esbuild.build({
    entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false,
    loader: { '.js': 'jsx', '.jsx': 'jsx' }, external: ['react', 'react-dom', '@/components/ui/input'],
    alias: { '@/components/ui/input': path.resolve('.audit-work/entryx/input-stub.js') },
  }).catch(() => null);
  if (!bundle) return null;
  fs.mkdirSync('.audit-work/entryx', { recursive: true });
  fs.writeFileSync(`.audit-work/entryx/${out}`, bundle.outputFiles[0].text);
  return import(pathToFileURL(path.resolve(`.audit-work/entryx/${out}`)).href);
};
fs.mkdirSync('.audit-work/entryx', { recursive: true });
fs.writeFileSync('.audit-work/entryx/input-stub.js',
  'import { createElement as h } from "react";\nexport const Input = (props) => h("input", props);\n');

const ftin = await build('src/components/estimator/foundation/foundationFtInEntry.js', 'ftin.bundle.mjs');
const notice = await build('src/components/estimator/foundation/foundationPreliminaryNotice.js', 'notice.bundle.mjs');
const planex = await build('src/components/estimator/foundation/foundationPlanExport.js', 'planex.bundle.mjs');

let passed = 0, failed = 0;
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('ok', name); }
  catch (e) { failed += 1; console.log('not ok', name, '-', e.message); }
};
const { parseFoundationDimension, formatFoundationDimension, foundationDimensionDraftValue } = ftin;
const { PRELIMINARY_NOTICE_TEXT, hasPreliminaryNotice, ensurePreliminaryNotice, buildFoundationHandoffText } = notice;
const { buildFoundationPlanSvg, buildFoundationElevationSvg, buildFoundationBomSvg } = planex;

// ─── dimension parsing: the documented ambiguity contract ──────────────────
ok('EN1 bare numbers and inch-marked entries parse as inches', () => {
  for (const [text, expected] of [['150', 150], ['150"', 150], ['12', 12], ['12.5', 12.5]]) {
    const r = parseFoundationDimension(text);
    assert.ok(r.ok, `${text} parses`);
    assert.equal(r.inches, expected, `${text} = ${expected}`);
  }
});
ok('EN2 feet-marked entries multiply by twelve exactly', () => {
  for (const [text, expected] of [["12'", 144], ["12.5'", 150], ["6'", 72]]) {
    const r = parseFoundationDimension(text);
    assert.ok(r.ok && r.inches === expected, `${text} = ${expected} (got ${r.inches})`);
  }
});
ok('EN3 feet+inches pair forms sum exactly per the documented examples', () => {
  for (const [text, expected] of [
    [`12' 6"`, 150], [`12'6"`, 150], [`12'6`, 150], [`12'-6"`, 150],
    ['12 6', 150], ['12 6"', 150], ['-12 6', -150], ['12-6"', 150],
  ]) {
    const r = parseFoundationDimension(text);
    assert.ok(r.ok, `${text} parses`);
    assert.equal(r.inches, expected, `${text} = ${expected} (got ${r.inches})`);
  }
});
ok('EN4 fractions in the inches position parse exactly', () => {
  for (const [text, expected] of [
    ['3/8', 0.375], ['3/8"', 0.375], ['6 1/2"', 6.5], ['1 1/2', 1.5],
    ['12 6 1/2', 150.5], [`12' 6 1/2"`, 150.5], ['12 1/2', 12.5],
  ]) {
    const r = parseFoundationDimension(text);
    assert.ok(r.ok, `${text} parses`);
    assert.ok(Math.abs(r.inches - expected) < 1e-9, `${text} = ${expected} (got ${r.inches})`);
  }
});
ok('EN5 the inches part is never clamped — authored sums stand', () => {
  const r = parseFoundationDimension(`12' 13"`);
  assert.ok(r.ok);
  assert.equal(r.inches, 157, 'documented: 12ft 13in = 157 authored sum');
});
ok('EN6 malformed entries reject honestly — never a guessed dimension', () => {
  for (const bad of ['abc', '12abc', '1e3', '12..5', '5/0', `'`, `12'6"7`, '12 6 5 4']) {
    const r = parseFoundationDimension(bad);
    assert.equal(r.ok, false, `${bad} rejects`);
    assert.ok(!Number.isFinite(r.inches), `${bad} yields no inches`);
  }
});
ok('EN7 formatting round-trips canonical inches to the display spelling', () => {
  assert.equal(formatFoundationDimension(150), `12' 6"`);
  const r = parseFoundationDimension(formatFoundationDimension(150.5));
  assert.ok(r.ok && Math.abs(r.inches - 150.5) < 1e-9, 'format→parse round-trips');
});
ok('EN8 the draft boundary stores malformed text verbatim — diagnostics, not coercion', () => {
  assert.equal(foundationDimensionDraftValue(''), '', 'blank stays blank');
  assert.equal(foundationDimensionDraftValue(`12' 6"`), 150, 'parseable drafts commit canonical inches');
  assert.equal(foundationDimensionDraftValue('xyzzy'), 'xyzzy',
    'malformed drafts store verbatim so field diagnostics report them — never silently coerced');
});

// ─── preliminary notice: the engineering-honesty surface ───────────────────
ok('EN9 the canonical wording is byte-identical to the masterplan acceptance text', () => {
  assert.equal(PRELIMINARY_NOTICE_TEXT, 'Preliminary estimating only - final engineering required');
});
ok('EN10 ensurePreliminaryNotice prepends once and never double-stamps', () => {
  assert.equal(ensurePreliminaryNotice(null), PRELIMINARY_NOTICE_TEXT);
  assert.equal(ensurePreliminaryNotice(''), PRELIMINARY_NOTICE_TEXT);
  assert.equal(ensurePreliminaryNotice('  '), PRELIMINARY_NOTICE_TEXT);
  const stamped = ensurePreliminaryNotice('Customer asked for a fast turnaround');
  assert.ok(stamped.startsWith(PRELIMINARY_NOTICE_TEXT), 'notice leads');
  assert.ok(stamped.includes('fast turnaround'), 'authored text preserved');
  assert.equal(ensurePreliminaryNotice(stamped), stamped, 'idempotent — repeated snapshot passes never double-stamp');
});
ok('EN11 non-string input fails closed — never coerced into a note', () => {
  assert.throws(() => ensurePreliminaryNotice(42), /string/);
  assert.throws(() => ensurePreliminaryNotice({ text: 'x' }), /string/);
});
ok('EN12 handoff text leads with the notice and carries scope honestly', () => {
  const text = buildFoundationHandoffText(
    { project_name: 'Test job', items: [{}], poles: [{}] },
    { notes: 'pour Monday' },
  );
  const lines = text.split('\n');
  assert.equal(lines[0], PRELIMINARY_NOTICE_TEXT, 'notice is the first line');
  assert.ok(text.includes('Test job'), 'project named');
  assert.ok(text.includes('1 foundation'), 'scope counted');
  assert.ok(text.includes('pour Monday'), 'notes carried');
  assert.ok(hasPreliminaryNotice(text), 'the notice detector agrees');
});
ok('EN13 an empty project still produces a notice-led handoff', () => {
  const text = buildFoundationHandoffText({}, {});
  assert.ok(text.startsWith(PRELIMINARY_NOTICE_TEXT));
  assert.ok(!text.includes('Scope:'), 'no phantom scope on an empty project');
});

// ─── plan export: valid honest SVG ──────────────────────────────────────────
const exportScene = () => ({
  items: [{ component_id: 'it1', foundation_type: 'spread_foot', length_inches: 48, width_inches: 36, depth_inches: 12, x_inches: 10, z_inches: 20, rotation_degrees: 0 }],
  walls: [{ component_id: 'w1', heightInches: 21, shape: { closed: false, points: [{ x: 0, z: 100 }, { x: 96, z: 100 }] } }],
  poles: [{ component_id: 'p1', height_inches: 120, embedment_inches: 36, x_inches: 50, z_inches: 60 }],
  wall_caps: [], signage_cabinets: [],
});
ok('EN14 the plan export produces parseable SVG with scene content', () => {
  const svg = buildFoundationPlanSvg(exportScene());
  assert.ok(typeof svg === 'string' && svg.startsWith('<svg'), 'svg document');
  assert.ok(svg.includes('</svg>'), 'document closes');
  assert.ok(!svg.includes('undefined') && !svg.includes('NaN'), 'no leaked malformed values');
});
ok('EN15 the elevation export produces parseable SVG', () => {
  const svg = buildFoundationElevationSvg(exportScene());
  assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'));
  assert.ok(!svg.includes('NaN'), 'no NaN geometry leaks');
});
ok('EN16 empty and malformed scenes never crash the exporters', () => {
  for (const scene of [{}, { items: null }, { items: [null, 42, 'x'] }]) {
    const svg = buildFoundationPlanSvg(scene);
    assert.ok(svg.startsWith('<svg'), 'empty/malformed scenes still export a document');
    const el = buildFoundationElevationSvg(scene);
    assert.ok(el.startsWith('<svg'));
  }
});
ok('EN17 the BOM export renders supplied lines verbatim, unpriced money as an honest dash', () => {
  const svg = buildFoundationBomSvg([
    { material: 'Concrete', quantity: '27 bags', cost: 189.5 },
    { material: 'Rebar', quantity: '135 ft', cost: null },
  ]);
  assert.ok(svg.includes('Concrete'), 'material verbatim');
  assert.ok(svg.includes('27 bags'), 'quantity verbatim');
  assert.ok(svg.includes('$189.50'), 'priced cost exact');
  assert.ok(svg.includes('>-<'), 'unpriced money is an honest dash — never a fabricated number');
  const empty = buildFoundationBomSvg([]);
  assert.ok(empty.startsWith('<svg'), 'an empty BOM still exports honestly');
});
ok('EN16b user text is XML-escaped — no markup injection through project data', () => {
  const svg = buildFoundationBomSvg([{ material: '<script>alert(1)</script>', quantity: '1', cost: 1 }]);
  assert.ok(!svg.includes('<script>'), 'raw markup never passes through');
});

console.log(`foundation-entry-notice-export passed=${passed} failed=${failed}`);
if (failed) process.exit(1);
