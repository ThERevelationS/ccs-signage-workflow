import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  installDeno, fakeRequest, responseOf, makeEntity, makeSessionToken,
  writeSdkStub, setStubEntities, setAuthMe, importBundled,
} from './lib/backendFunctionTestKit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const getHandler = installDeno();
const stubFile = resolve(here, '.tmp-sdk-stub-sendgmail.mjs');
const outFile = resolve(here, '.tmp-fn-sendgmail.mjs');
writeSdkStub(stubFile, {});
buildSync({
  entryPoints: [resolve(here, '../base44/functions/sendGmail/entry.ts')],
  platform: 'node', bundle: true, format: 'esm', outfile: outFile, logLevel: 'silent',
  alias: { 'npm:@base44/sdk@0.8.23': stubFile },
});
setAuthMe(null);
setStubEntities({
  AuthorizedEmail: makeEntity([{ id: 'u1', email: 'staff@example.com', role: 'staff', is_active: true }]),
  UserSession: makeEntity([]),
});
await importBundled(outFile);
const handler = getHandler();
assert.equal(typeof handler, 'function');

const missing = { subject: '', body: '' };
let result = await responseOf(await handler(fakeRequest(missing)));
assert.equal(result.status, 401, 'unauthenticated direct send remains rejected');

const token = makeSessionToken('staff@example.com');
result = await responseOf(await handler(fakeRequest({ ...missing, session_token: token })));
assert.equal(result.status, 400, 'staff session passes authentication before field validation');
assert.match(result.data.error, /Missing required fields/, 'validation rather than authentication error');

result = await responseOf(await handler(fakeRequest({ ...missing, session_token: token.slice(0, -1) + 'x' })));
assert.equal(result.status, 401, 'forged staff token remains rejected');

console.log('PASS sendGmail staff-session authentication (3 cases)');
