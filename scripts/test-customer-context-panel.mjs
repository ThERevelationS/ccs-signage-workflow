// X4-01 smoke test: CustomerContextView renders the customer context payload
// fields (tier, tax, flags, terms, PO-required, open balance, contacts by
// role, estimate/WO links) — SSR, no network, no business records.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { writeFile, unlink } from 'node:fs/promises';

// Stub the app- coupling modules so the bundle is self-contained.
const stubs = {
  '@/api/base44Client': 'export const base44 = { functions: { invoke: async () => ({ success: true }) } };',
  '@/components/auth/EmailGate': 'export const getSessionToken = () => "t";',
  '@/components/ui/badge': 'import React from "react"; export const Badge = ({ children, className }) => React.createElement("span", { className }, children);',
  '@/utils': 'export const createPageUrl = (p) => "/" + p;',
  'lucide-react': 'import React from "react"; const I = () => React.createElement("i"); export const AlertTriangle = I, User = I, FileText = I, Briefcase = I, ChevronDown = I, ChevronRight = I;',
  'react-router-dom': 'import React from "react"; export const Link = ({ children, to }) => React.createElement("a", { href: to }, children);',
};
const plugin = {
  name: 'stubs',
  setup(b) {
    for (const [id, code] of Object.entries(stubs)) {
      b.onResolve({ filter: new RegExp('^' + id.replace(/[/@]/g, '\$&') + '$') }, () => ({ path: id, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'jsx' }));
    }
  },
};

const outPath = new URL('../node_modules/.x4-ctx-panel-test.mjs', import.meta.url);
const output = await build({
  entryPoints: ['src/components/estimator/workspace/CustomerContextPanel.jsx'],
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  plugins: [plugin],
});
await writeFile(outPath, output.outputFiles[0].text);
const mod = await import(outPath.href);
await unlink(outPath);
const { CustomerContextView } = mod;
assert.ok(CustomerContextView, 'view export exists');

const payload = {
  customer: {
    id: 'c1', company_name: 'ZZ Panel Co', pricing_tier: 'Gold',
    tax_exempt: true, tax_exempt_expires: '2099-01-01',
    warning_flags: ['credit_hold'], terms: 'Net 30', credit_limit: 5000,
    po_required: true, po_required_note: 'PO on every invoice',
  },
  totals: { balance: 1234.5 },
  contacts: [
    { id: 'ct1', name: 'Pat Owner', contact_roles: ['primary', 'decision_maker'] },
    { id: 'ct2', name: 'Sam Billing', role: 'billing' },
  ],
  estimates: [{ id: 'e1', estimate_number: 'EST-100', status: 'sent', quote_total: 2500 }],
  work_orders: [{ id: 'w1', title: 'WO Alpha', status: 'in_progress' }],
};
const render = (data) => renderToStaticMarkup(
  React.createElement(CustomerContextView, { data, open: true, setOpen: () => {} })
);

test('renders identity, tier, terms, credit limit and open balance', () => {
  const html = render(payload);
  assert.match(html, /ZZ Panel Co/);
  assert.match(html, /Gold/);
  assert.match(html, /Net 30/);
  assert.match(html, /\$5,000\.00/);
  assert.match(html, /\$1,234\.50 open/);
});

test('renders tax-exempt state and warning flags', () => {
  const html = render(payload);
  assert.match(html, /exempt until 2099-01-01/);
  assert.match(html, /credit hold/);
});

test('renders PO requirement with note', () => {
  assert.match(render(payload), /PO required — PO on every invoice/);
});

test('renders contacts with roles normalized', () => {
  const html = render(payload);
  assert.match(html, /Pat Owner/);
  assert.match(html, /primary, decision maker/);
  assert.match(html, /Sam Billing/);
});

test('renders estimate and work order links', () => {
  const html = render(payload);
  assert.match(html, /EST-100/);
  assert.match(html, /WO Alpha/);
  assert.match(html, /EstimateDetail\?id=e1/);
  assert.match(html, /MainWorkflow\?wo=w1/);
});

test('expired certificate surfaces the expiry badge', () => {
  const html = render({ ...payload, customer: { ...payload.customer, tax_exempt_expires: '2000-01-01' } });
  assert.match(html, /tax exempt expired 2000-01-01/);
});

test('no balance hides the open-balance chip', () => {
  const html = render({ ...payload, totals: { balance: 0 } });
  assert.doesNotMatch(html, /open</);
});

test('empty customer still renders without crashing', () => {
  const html = render({ customer: {}, totals: {}, contacts: [], estimates: [], work_orders: [] });
  assert.match(html, /Customer/);
});
