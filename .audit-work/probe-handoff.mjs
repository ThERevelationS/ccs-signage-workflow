// Render probe for the electrical office handoff variants.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const profile = () => ({ id: 'oh-profile', name: 'Pilot Township', state: 'OH', documents: [{ title: 'Electrical permit application', url: 'https://gov.example/permit.pdf' }] });
const locality = (offices = []) => ({ id: 'loc', name: 'Pilot Township', state: 'OH', jurisdiction_profile_id: 'oh-profile', offices });
const office = (id, roles, status = 'needs_verification', extra = {}) => ({ id, name: 'Office ' + id, government_office_id: 'canonical-' + id, authority_roles: roles,
  authority_verification_status: status, authority_verification_notes: 'Notes retained', authority_verified_by: 'Reviewer', authority_verified_at: '2026-10-10',
  contact_website: 'https://gov.example/offices/' + id, ...extra });

const dir = resolve('node_modules/.cache/handoff-probe');
await mkdir(dir, { recursive: true });
await build({ entryPoints: ['src/components/permitting/SelectorSavedSourceReview.jsx'], bundle: true,
  outfile: dir + '/panel.mjs', format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
  plugins: [{ name: 'mockb', setup(b) {
    b.onResolve({ filter: /base44Client|EmailGate|staffEntities|fleetInvoke/ }, args => ({ path: args.path, namespace: 'mockb' }));
    b.onLoad({ filter: /.*/, namespace: 'mockb' }, args => ({ contents: args.path.includes('EmailGate')
      ? 'export const useAuth=()=>({currentUser:null,isRegistered:false});export const getSessionToken=()=>null;export const getSessionUser=()=>null;'
      : args.path.includes('staffEntities')
        ? 'export const staffEntities=new Proxy({},{get:()=>({get:()=>Promise.resolve(null),filter:()=>Promise.resolve([])})});'
        : 'export const base44={entities:{}};export const isRetryableFunction=()=>false;' }));
  }}] });
const Component = (await import(pathToFileURL(dir + '/panel.mjs').href)).default;
const render = l => renderToStaticMarkup(React.createElement(Component, { profile: profile(), locality: l }));

const variants = {
  unlinked: render({ ...locality([office('a', ['electrical_permit'], 'staff_verified')]), jurisdiction_profile_id: '' }),
  linked: render(locality([office('issuer', ['electrical_permit'], 'staff_verified'), office('inspector', ['electrical_inspection'])])),
  verifiedboth: render(locality([office('issuer', ['electrical_permit'], 'staff_verified'), office('inspector', ['electrical_inspection'], 'staff_verified')])),
};
for (const [k, html] of Object.entries(variants)) {
  await writeFile('.audit-work/ho-' + k + '.html', html);
  console.log(k, html.length);
}
await rm(dir, { recursive: true, force: true });
