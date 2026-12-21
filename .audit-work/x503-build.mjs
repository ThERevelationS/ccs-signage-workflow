import { build } from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';

const root = process.cwd();
const appId = '68dfcc5e57bbbc35387da97c';
const mockClient = `
import fs from 'node:fs';
const APP_ID = ${JSON.stringify(appId)};
const TOKEN = () => fs.readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.audit-work/session-token.txt', 'utf8').trim();
export const getSessionToken = TOKEN;
export const getSessionUser = () => ({ email: 'brettheinlein1@gmail.com', full_name: 'Brett Heinlein', role: 'admin' });
export const isRetryableFunction = () => false;
export const base44 = { functions: { invoke: async (name, payload = {}) => {
  const response = await fetch('https://ccshub.app/api/apps/' + APP_ID + '/functions/' + name, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: TOKEN(), ...(payload || {}) }),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!response.ok) {
    const message = data?.error || text || ('HTTP ' + response.status);
    const error = new Error(message);
    error.status = response.status;
    error.response = { status: response.status, data };
    throw error;
  }
  return { status: response.status, data };
} } };
`;
const result = await build({
  entryPoints: ['.audit-work/x503-entry.mjs'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
  alias: { '@': path.resolve(root, 'src') },
  plugins: [{
    name: 'live-harness-mocks',
    setup(api) {
      api.onResolve({ filter: /^@\/api\/base44Client$/ }, () => ({ path: 'base44Client', namespace: 'mock' }));
      api.onResolve({ filter: /^@\/components\/auth\/EmailGate$/ }, () => ({ path: 'EmailGate', namespace: 'mock' }));
      api.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: mockClient, loader: 'js' }));
    },
  }],
});
fs.writeFileSync('.audit-work/live-x3-harness/x503-harness.mjs', result.outputFiles[0].text);
console.log('harness bytes', result.outputFiles[0].text.length);
