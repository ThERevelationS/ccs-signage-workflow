import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  installDeno, fakeRequest, responseOf, makeEntity, makeSessionToken,
  writeSdkStub, setStubEntities, bundleFunction, importBundled,
} from './lib/backendFunctionTestKit.mjs';

// notificationAction record — cross-recipient guard must survive the 5-minute
// staff-directory cache predating a just-created staff account (live finding
// 2026-12-21: a brand-new user's rejection notice was dropped because the
// warm isolate's cached directory did not include them).

const here = dirname(fileURLToPath(import.meta.url));
const getHandler = installDeno();
const stubFile = resolve(here, '.tmp-sdk-stub-notifrec.mjs');
writeSdkStub(stubFile, {});
const outFile = resolve(here, '.tmp-fn-notificationAction.mjs');
bundleFunction({ here, entry: '../base44/functions/notificationAction/entry.ts', stubFile, outFile });
await importBundled(outFile);
const handler = getHandler();

const ADMIN = 'admin@example.com';
const STAFF1 = 'staff1@example.com';
const NEWUSER = 'newuser@example.com';
const token = makeSessionToken(ADMIN);

const directoryRows = [
  { id: 'u-admin', email: ADMIN, role: 'admin', full_name: 'Admin' },
  { id: 'u-staff1', email: STAFF1, role: 'user', full_name: 'Staff One' },
];
const AuthorizedEmail = makeEntity(directoryRows);
const Notification = makeEntity([]);
const UserSession = makeEntity([]);
setStubEntities({ AuthorizedEmail, Notification, UserSession });

const record = (recipient_email, dedupe_key) => handler(fakeRequest({
  action: 'record', session_token: token, recipient_email,
  category: 'system', severity: 'info', title: 'probe', body: 'probe', dedupe_key,
})).then(responseOf);

// 1. warm the directory cache with a cross-recipient record to an existing user
{
  const { status, data } = await record(STAFF1, 'warm-1');
  assert.equal(status, 200, `warm record status: ${status} ${data?.error || ''}`);
  assert.equal(data.success, true);
}

// 2. the new user is created AFTER the cache warmed — the stale scan cannot see them
AuthorizedEmail.rows.push({ id: 'u-new', email: NEWUSER, role: 'user', full_name: 'New User' });

// 3. recording to the brand-new user must succeed via the fresh-scan fallback
{
  const { status, data } = await record(NEWUSER, 'fresh-user-1');
  assert.equal(status, 200, `new-user record must succeed despite the stale cache: ${data?.error || ''}`);
  assert.equal(data.success, true);
  assert.equal(data.notification?.recipient_email, NEWUSER);
}

// 4. a genuinely unknown recipient still fails closed after both scans
{
  const { status, data } = await record('ghost@example.com', 'ghost-1');
  assert.equal(status, 400, `ghost recipient must 400, got ${status}`);
  assert.match(data.error, /not an active staff account/i);
}

// 5. a deactivated recipient fails closed even when present in the directory
AuthorizedEmail.rows.push({ id: 'u-off', email: 'offboard@example.com', role: 'user', is_deactivated: true });
{
  // force one more cache refresh cycle by recording to the new user again first
  await record(NEWUSER, 'fresh-user-2');
  const { status, data } = await record('offboard@example.com', 'offboard-1');
  assert.equal(status, 400, `deactivated recipient must 400, got ${status}`);
}

console.log('PASS notification record recipient guard — stale-cache fallback verified');
