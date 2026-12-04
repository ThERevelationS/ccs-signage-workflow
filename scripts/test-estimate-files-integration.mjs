// X4-03 synthetic test: files drawer lazy-mount + quote-PDF filing wiring.
// SSR + source-contract checks — no server, no business records.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { writeFile, unlink } from 'node:fs/promises';
import { readFileSync } from 'node:fs';

const stubs = {
  '@/components/files/CustomerFilesPanel': 'import React from "react"; export default function Panel() { return React.createElement("div", null, "files-panel-inner"); }',
  'lucide-react': 'import React from "react"; const I = () => React.createElement("i"); export const FolderOpen = I, ChevronDown = I, ChevronRight = I;',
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

const outPath = new URL('../node_modules/.x4-03-files-test.mjs', import.meta.url);
const output = await build({
  entryPoints: ['src/components/estimator/workspace/EstimateFilesPanel.jsx'],
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  plugins: [plugin],
});
await writeFile(outPath, output.outputFiles[0].text);
const mod = await import(outPath.href);
await unlink(outPath);
const Panel = mod.default;

test('no customer renders nothing', () => {
  const html = renderToStaticMarkup(React.createElement(Panel, { customerId: '', customerName: 'x' }));
  assert.equal(html, '');
});

test('collapsed drawer shows the header but never mounts the panel', () => {
  const html = renderToStaticMarkup(React.createElement(Panel, { customerId: 'c1', customerName: 'ZZ Co' }));
  assert.match(html, /Server files/);
  assert.doesNotMatch(html, /files-panel-inner/, 'inner panel must stay unmounted until expanded');
});

test('quote send files the archived PDF via queue_upload with provenance', () => {
  const src = readFileSync('src/components/estimator/CustomerQuotePanel.jsx', 'utf8');
  assert.match(src, /fbCall\("queue_upload", \{/, 'queue_upload called');
  assert.match(src, /file_url: deliveryResult\.archive\.fileUrl/, 'reuses the delivery archive file_url — no second upload');
  assert.match(src, /sha256: deliveryResult\.archive\.sha256/, 'carries the archive sha256');
  assert.match(src, /customer_id: estimate\.customer_id/, 'stamps customer provenance');
  assert.match(src, /if \(uploadPayload\?\.error\) throw new Error/, 'error payloads surface as warnings');
  assert.match(src, /fileSaveWarning/, 'failure degrades to a warning, never a send failure');
  assert.match(src, /get_customer_files/, 'destination resolved from the customer folder links');
});
