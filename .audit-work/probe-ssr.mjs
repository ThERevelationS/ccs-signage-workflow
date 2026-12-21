// One-shot render probe for SelectorSavedSourceReview — dumps the static HTML
// for the standard fixture document so pins can be audited offline.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const H = 'a'.repeat(64);
const profile = (documents = []) => ({ id: 'exact-oh-profile', name: 'Example Township', state: 'OH', type: 'township', documents });
const document = (patch = {}) => ({ id: 'doc-1', title: 'Electrical permit application', doc_type: 'permit_application',
  url: 'https://government.example/forms/electrical-permit.pdf', source: 'official_page_harvest',
  discovery_page_url: 'https://government.example/forms',
  file_url: 'https://archives.example/files/permit.pdf', source_sha256: H, stored_sha256: H,
  source_bytes: 110, stored_bytes: 110, ...patch });

const dir = resolve('node_modules/.cache/selector-ssr-probe');
await mkdir(dir, { recursive: true });
await build({ entryPoints: ['src/components/permitting/SelectorSavedSourceReview.jsx'],
  bundle: true, outfile: dir + '/panel.mjs', format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
  plugins: [{ name: 'mock-readonly-base44', setup(b) {
    b.onResolve({ filter: /base44Client|EmailGate|staffEntities|fleetInvoke/ }, args => ({ path: args.path, namespace: 'mockb' }));
    b.onLoad({ filter: /.*/, namespace: 'mockb' }, args => ({ contents: args.path.includes('EmailGate')
      ? 'export const useAuth=()=>({currentUser:null,isRegistered:false});export const getSessionToken=()=>null;export const getSessionUser=()=>null;'
      : args.path.includes('staffEntities')
        ? 'export const staffEntities=new Proxy({},{get:()=>({get:()=>Promise.resolve(null),filter:()=>Promise.resolve([])})});'
        : 'export const base44={entities:{}};export const isRetryableFunction=()=>false;' }));
  }}] });
const Component = (await import(pathToFileURL(dir + '/panel.mjs').href)).default;

const variants = {
  standard: renderToStaticMarkup(React.createElement(Component, { profile: profile([document()]) })),
  manual: renderToStaticMarkup(React.createElement(Component, { profile: profile([document({ title: 'Official online permit intake', source: 'manual', doc_type: 'other', url: 'https://city.example/portal', file_url: '', discovery_page_url: '', archive_pinned: true })]) })),
  badfp: renderToStaticMarkup(React.createElement(Component, { profile: profile([document({ stored_sha256: 'b'.repeat(64) })]) })),
  empty: renderToStaticMarkup(React.createElement(Component, { profile: profile([]) })),
};
for (const [k, html] of Object.entries(variants)) {
  await writeFile('.audit-work/ssr-' + k + '.html', html);
  console.log(k, html.length);
}
await rm(dir, { recursive: true, force: true });
