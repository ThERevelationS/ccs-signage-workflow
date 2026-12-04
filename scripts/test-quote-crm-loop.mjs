// X4-02 synthetic test: send-quote CRM loop + follow_up_date + brief view.
// Pure model/SSR checks — no server, no business records.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { writeFile, unlink } from 'node:fs/promises';
import { buildSync } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { computeEstimateFollowUpDate, quoteSendEventCompletion, quoteSendEventNotes } from '../src/components/estimator/quoteCrmLoop.js';
import { newCrmEventFields, isCrmEvent, isClosedEvent } from '../src/components/crm/crmEventsModel.js';

// followupModel uses extensionless imports — bundle it first (test-followups
// pattern).
const here = dirname(fileURLToPath(import.meta.url));
const fuOut = resolve(here, '.tmp-x402-followups.mjs');
buildSync({ entryPoints: [resolve(here, '../src/components/comms/followupModel.js')], bundle: true, format: 'esm', outfile: fuOut, logLevel: 'silent' });
const { normalizeFollowupRules } = await import(pathToFileURL(fuOut).href);

// --- follow_up_date ----------------------------------------------------------

test('follow_up_date = issue date + quote1 days from settings', () => {
  const rules = normalizeFollowupRules({ quote1: 5 });
  assert.equal(computeEstimateFollowUpDate('2026-03-01', rules.quote1), '2026-03-06');
});

test('follow_up_date defaults to +3 days with no settings row', () => {
  const rules = normalizeFollowupRules(undefined);
  assert.equal(rules.quote1, 3);
  assert.equal(computeEstimateFollowUpDate('2026-03-01', rules.quote1), '2026-03-04');
});

test('month rollover is correct', () => {
  assert.equal(computeEstimateFollowUpDate('2026-01-30', 3), '2026-02-02');
});

test('missing issue date yields no stamp', () => {
  assert.equal(computeEstimateFollowUpDate('', 3), '');
  assert.equal(computeEstimateFollowUpDate(undefined, 3), '');
});

// --- CRM event contract ------------------------------------------------------

test('send event is a completed E-Mail: Estimate contact record', () => {
  const fields = newCrmEventFields({
    eventType: 'E-Mail: Estimate',
    subject: 'Estimate #EST-100 emailed',
    customerId: 'c1',
    opportunityId: 'o1',
    source: 'quote_send',
    actor: 'rep@example.com',
    ...quoteSendEventCompletion({ sentAt: '2026-03-01T15:00:00Z' }),
  });
  assert.equal(fields.event_type, 'E-Mail: Estimate');
  assert.equal(fields.completed_at, '2026-03-01T15:00:00Z');
  assert.equal(fields.outcome, 'completed');
  assert.equal(fields.customer_id, 'c1');
  assert.equal(fields.opportunity_id, 'o1');
  // a completed record never appears as an open task on the queue
  assert.equal(isCrmEvent(fields), true);
  assert.equal(isClosedEvent(fields), true);
});

test('send event notes carry number, recipient and project', () => {
  const notes = quoteSendEventNotes({ estimateNumber: 'EST-100', recipientEmail: 'buyer@example.com', projectName: 'Channel letters' });
  assert.match(notes, /#EST-100/);
  assert.match(notes, /buyer@example\.com/);
  assert.match(notes, /Channel letters/);
});

test('manual events stay open — passthrough does not leak', () => {
  const fields = newCrmEventFields({ eventType: 'Call: Proof' });
  assert.equal(fields.completed_at, '');
  assert.equal(isClosedEvent(fields), false);
});

// --- brief view --------------------------------------------------------------

const stubs = {
  'lucide-react': 'import React from "react"; const I = () => React.createElement("i"); export const ClipboardList = I, ChevronDown = I, ChevronRight = I;',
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

const outPath = new URL('../node_modules/.x4-02-brief-test.mjs', import.meta.url);
const output = await build({
  entryPoints: ['src/components/estimator/workspace/EstimatingRequestBrief.jsx'],
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  plugins: [plugin,
    // stub the container-only deps — the pure view never touches them but
    // they are module-level imports.
    {
      name: 'container-stubs',
      setup(b) {
        for (const [id, code] of Object.entries({
          '@/api/base44Client': 'export const base44 = { functions: { invoke: async () => ({}) } };',
          '@/components/auth/EmailGate': 'export const getSessionToken = () => "t";',
        })) {
          b.onResolve({ filter: new RegExp('^' + id.replace(/[/@]/g, '\$&') + '$') }, () => ({ path: id, namespace: 'cstub' }));
          b.onLoad({ filter: /.*/, namespace: 'cstub' }, (a) => {
            const srcs = {
              '@/api/base44Client': 'export const base44 = { functions: { invoke: async () => ({}) } };',
              '@/components/auth/EmailGate': 'export const getSessionToken = () => "t";',
            };
            return { contents: srcs[a.path], loader: 'js' };
          });
        }
      },
    }],
});
await writeFile(outPath, output.outputFiles[0].text);
const mod = await import(outPath.href);
await unlink(outPath);
const { EstimatingRequestBriefView } = mod;

const brief = {
  priority: 'rush',
  opportunity_title: 'Downtown retail sign',
  survey_requirement: 'yes',
  permit_requirement: 'yes',
  installation_requirement: 'no',
  removal_requirement: 'unknown',
  electrical_requirement: 'na',
  desired_install_date: '2026-04-15',
  request_notes: 'Customer wants halo-lit letters.\nLandlord approval required.',
};

test('brief renders notes, requirements, priority and install date', () => {
  const html = renderToStaticMarkup(React.createElement(EstimatingRequestBriefView, { brief, open: true, setOpen: () => {} }));
  assert.match(html, /halo-lit letters/);
  assert.match(html, /Landlord approval required/);
  assert.match(html, /rush/);
  assert.match(html, /2026-04-15/);
  assert.match(html, /Survey: yes/);
  assert.match(html, /Permit: yes/);
  assert.match(html, /Downtown retail sign/);
});

test('unknown and na requirements are hidden', () => {
  const html = renderToStaticMarkup(React.createElement(EstimatingRequestBriefView, { brief, open: true, setOpen: () => {} }));
  assert.doesNotMatch(html, /Removal:/);
  assert.doesNotMatch(html, /Electrical:/);
});

test('empty notes say so honestly', () => {
  const html = renderToStaticMarkup(React.createElement(EstimatingRequestBriefView, { brief: { ...brief, request_notes: '' }, open: true, setOpen: () => {} }));
  assert.match(html, /No notes recorded/);
});
