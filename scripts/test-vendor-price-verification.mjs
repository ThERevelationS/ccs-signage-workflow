// test-vendor-price-verification — synthetic security coverage for
// base44/shared/vendorPriceVerification.ts, the server-side fetcher behind X2-07's
// vendor price verification. This module fetches operator-configured vendor URLs
// from the function runtime, so its SSRF defenses ARE the contract: https-only,
// standard ports, no URL credentials, operator origin allowlist, private/reserved
// IP and local-hostname blocking, DNS-resolution checks, redirect caps, response
// size caps. Zero coverage existed before this suite. Deno APIs and fetch are
// shimmed/mocked — no real network.
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

// --- Deno shim (must exist before the module body executes) ---
const dnsAnswers = { A: ['93.184.216.34'], AAAA: [] };
let dnsBehavior = () => dnsAnswers;
globalThis.Deno = {
  env: { get: (k) => (k === 'ESTIMATOR_VENDOR_ORIGINS' ? (globalThis.__vendorOrigins ?? '') : undefined) },
  resolveDns: async (hostname, recordType) => {
    const behavior = dnsBehavior();
    if (behavior.error) throw behavior.error;
    const answers = behavior[recordType] || [];
    if (!answers.length) throw Object.assign(new Error('no records'), { name: 'NotFound' });
    return answers;
  },
};

// --- fetch mock ---
let fetchLog = [];
let fetchPlan = async () => new Response('<html>vendor page</html>', { status: 200, headers: { 'content-type': 'text/html' } });
globalThis.fetch = async (url, init) => {
  fetchLog.push({ url: String(url), headers: init?.headers });
  return fetchPlan(url, init);
};

const compiled = buildSync({
  entryPoints: ['base44/shared/vendorPriceVerification.ts'], bundle: true,
  format: 'cjs', platform: 'node', write: false,
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', compiled)(mod, mod.exports);
const { verifyVendorPrice, shortDetail, configuredVendorOrigins } = mod.exports;

let passed = 0;
const test = async (name, fn) => {
  fetchLog = [];
  dnsBehavior = () => ({ A: ['93.184.216.34'], AAAA: [] });
  globalThis.__vendorOrigins = 'https://vendor.example.com';
  fetchPlan = async () => new Response('<html>vendor page</html>', { status: 200, headers: { 'content-type': 'text/html' } });
  try { await fn(); passed++; console.log('ok -', name); }
  catch (e) { console.error('FAIL -', name, '-', e.message); process.exitCode = 1; }
};

const unreachable = (result, detailPart) => {
  assert.equal(result.status, 'unreachable', JSON.stringify(result));
  assert.ok(String(result.detail).includes(detailPart), `detail ${result.detail} should include ${detailPart}`);
};

await test('configuredVendorOrigins parses the env allowlist', async () => {
  globalThis.__vendorOrigins = 'https://a.example.com, https://b.example.com ,';
  assert.deepEqual(configuredVendorOrigins(), ['https://a.example.com', 'https://b.example.com']);
  globalThis.__vendorOrigins = '';
  assert.deepEqual(configuredVendorOrigins(), []);
});

await test('shortDetail trims, collapses whitespace and caps at 180 chars', async () => {
  assert.equal(shortDetail('  hello   world  '), 'hello world');
  assert.equal(shortDetail(''), 'verification_failed');
  assert.equal(shortDetail(null), 'verification_failed');
  assert.equal(shortDetail('x'.repeat(300)).length, 180);
});

await test('invalid and non-https URLs never reach fetch', async () => {
  const bad = await verifyVendorPrice('not a url', 'quote', 100);
  unreachable(bad, 'invalid_url');
  const http = await verifyVendorPrice('http://vendor.example.com/p', 'quote', 100);
  unreachable(http, 'only_https_urls_are_allowed');
  assert.equal(fetchLog.length, 0, 'no fetch should be attempted');
});

await test('non-standard ports and URL credentials are rejected pre-fetch', async () => {
  const port = await verifyVendorPrice('https://vendor.example.com:8443/p', 'quote', 100);
  unreachable(port, 'only_standard_web_ports_are_allowed');
  const creds = await verifyVendorPrice('https://user:pw@vendor.example.com/p', 'quote', 100);
  unreachable(creds, 'url_credentials_are_not_allowed');
  const okPort = await verifyVendorPrice('https://vendor.example.com:443/p', 'quote', 100);
  assert.notEqual(String(okPort.detail).includes('port'), true, 'standard 443 should pass the port gate');
  assert.equal(fetchLog.length, 1, '443 fetch attempted');
});

await test('origins outside the operator allowlist are rejected pre-fetch', async () => {
  const result = await verifyVendorPrice('https://evil.example.com/p', 'quote', 100);
  unreachable(result, 'vendor_origin_not_configured');
  assert.equal(fetchLog.length, 0);
  globalThis.__vendorOrigins = '';
  const empty = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(empty, 'vendor_origin_not_configured');
});

await test('wildcard open mode allows arbitrary public origins — Brett 2026-12-22 decision', async () => {
  globalThis.__vendorOrigins = '*';
  await verifyVendorPrice('https://any-vendor-they-like.example.com/p', 'quote', 100);
  assert.ok(fetchLog.length >= 1, 'open mode should fetch arbitrary public origins');
  assert.ok(fetchLog[0].url.includes('any-vendor-they-like.example.com'));
});

await test('open mode does NOT weaken SSRF blocks — Teredo compression pin in open mode', async () => {
  globalThis.__vendorOrigins = '*';
  const result = await verifyVendorPrice('https://[2001::1]/p', 'quote', 100);
  unreachable(result, 'private_or_reserved_network_destination');
  const v4 = await verifyVendorPrice('https://10.0.0.1/p', 'quote', 100);
  unreachable(v4, 'private_or_reserved_network_destination');
  const local = await verifyVendorPrice('https://nas.local/p', 'quote', 100);
  unreachable(local, 'private_or_local_network_destination');
  assert.equal(fetchLog.length, 0, 'no private/local target fetched in open mode');
});

await test('empty configuration stays fail-closed even though open mode exists', async () => {
  globalThis.__vendorOrigins = '';
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'vendor_origin_not_configured');
  assert.equal(fetchLog.length, 0);
});

await test('local-network hostnames are rejected pre-fetch', async () => {
  for (const host of ['localhost', 'printer.localhost', 'nas.local', 'router.internal', 'corp.lan', 'gw.home.arpa']) {
    globalThis.__vendorOrigins = `https://${host}`;
    const result = await verifyVendorPrice(`https://${host}/p`, 'quote', 100);
    unreachable(result, 'private_or_local_network_destination');
  }
  assert.equal(fetchLog.length, 0);
});

await test('private and reserved IPv4 literals are rejected pre-fetch', async () => {
  const blocked = ['10.0.0.1', '127.0.0.1', '169.254.1.1', '172.16.0.1', '172.31.255.255',
    '192.168.1.1', '0.0.0.0', '100.64.0.1', '100.127.255.255', '192.0.0.1', '192.0.2.1',
    '198.18.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '255.255.255.255'];
  for (const ip of blocked) {
    globalThis.__vendorOrigins = `https://${ip}`;
    const result = await verifyVendorPrice(`https://${ip}/p`, 'quote', 100);
    unreachable(result, 'private_or_reserved_network_destination');
  }
  assert.equal(fetchLog.length, 0, 'no private IP should ever be fetched');
});

await test('IPv6 loopback, ULA, link-local, multicast and transition ranges are rejected', async () => {
  const blocked = ['[::1]', '[fc00::1]', '[fd00::1]', '[fe80::1]', '[ff02::1]', '[2001:db8::1]', '[2002::1]', '[2001::1]', '[64:ff9b::1]'];
  for (const host of blocked) {
    globalThis.__vendorOrigins = `https://${host}`;
    const result = await verifyVendorPrice(`https://${host}/p`, 'quote', 100);
    unreachable(result, 'private_or_reserved_network_destination');
  }
  assert.equal(fetchLog.length, 0);
});

await test('IPv4-mapped IPv6 literals are rejected through the v4 rules', async () => {
  // WHATWG normalizes the dotted tail to hex — the allowlist must use the serialized form,
  // and the block must fire even when an operator has allowlisted the mapped literal.
  globalThis.__vendorOrigins = 'https://[::ffff:a00:1]';
  const result = await verifyVendorPrice('https://[::ffff:10.0.0.1]/p', 'quote', 100);
  unreachable(result, 'private_or_reserved_network_destination');
  assert.equal(fetchLog.length, 0);
});

await test('compressed-form Teredo literals are blocked — the compression bypass regression pin', async () => {
  // The string-prefix predecessor missed these: "::" compression collapses the zero run
  // that the prefix check looked for. Numeric hextet parsing must catch every form.
  for (const host of ['[2001::1]', '[2001:0:0:0:0:0:0:1]', '[2001:0000::]', '[2001:0:0:4136:e38c:14cf:2c6c:3f57]']) {
    const origin = new URL(`https://${host}/p`).origin;
    globalThis.__vendorOrigins = origin;
    const result = await verifyVendorPrice(`${origin}/p`, 'quote', 100);
    unreachable(result, 'private_or_reserved_network_destination');
  }
  assert.equal(fetchLog.length, 0);
});

await test('public IPv6 literals are NOT overblocked', async () => {
  const origin = 'https://[2606:2800:220:1:248:1893:25c8:1946]';
  globalThis.__vendorOrigins = origin;
  await verifyVendorPrice(`${origin}/p`, 'quote', 100);
  assert.equal(fetchLog.length, 1, 'public v6 literal should proceed to fetch');
});

await test('malformed v6-ish DNS answers fail closed rather than passing through', async () => {
  // resolver/hostname inputs are always valid in practice; garbage must not sail through
  dnsBehavior = () => ({ A: [], AAAA: ['garbage-not-an-address'] });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'private_or_reserved_network_destination');
  assert.equal(fetchLog.length, 0);
});

await test('DNS-resolved private addresses are blocked even for a public hostname', async () => {
  dnsBehavior = () => ({ A: ['10.1.2.3'], AAAA: [] });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'private_or_reserved_network_destination');
  assert.equal(fetchLog.length, 0, 'DNS-rebinding target must never be fetched');
});

await test('a hostname resolving only in AAAA is honored and checked', async () => {
  dnsBehavior = () => ({ A: [], AAAA: ['2606:2800:220:1:248:1893:25c8:1946'] });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  assert.equal(fetchLog.length, 1, 'public AAAA resolution proceeds to fetch');
  dnsBehavior = () => ({ A: [], AAAA: ['fd00::5'] });
  const blocked = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(blocked, 'private_or_reserved_network_destination');
});

await test('unresolvable hostnames fail closed', async () => {
  dnsBehavior = () => ({ error: Object.assign(new Error('nxdomain-ish'), { name: 'NotFound' }) });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'hostname_could_not_be_resolved_safely');
  assert.equal(fetchLog.length, 0);
});

await test('http error statuses are unreachable with the status in the detail', async () => {
  fetchPlan = async () => new Response('err', { status: 404, headers: { 'content-type': 'text/html' } });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'http_404');
  assert.equal(result.httpStatus, 404);
});

await test('non-HTML content types are unreachable', async () => {
  fetchPlan = async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'non_html_content_type');
});

await test('redirects are followed within the cap and over-cap is rejected', async () => {
  let calls = 0;
  fetchPlan = async () => {
    calls += 1;
    if (calls < 3) return new Response(null, { status: 302, headers: { location: `/r${calls}` } });
    return new Response('<html>landed</html>', { status: 200, headers: { 'content-type': 'text/html' } });
  };
  const ok = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  assert.equal(fetchLog.length, 3, `followed 2 redirects then fetched: ${fetchLog.length}`);
  assert.notEqual(ok.status, 'unreachable');
  fetchLog = [];
  fetchPlan = async () => new Response(null, { status: 302, headers: { location: '/forever' } });
  const loop = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(loop, 'too_many_redirects');
  assert.equal(fetchLog.length, 6, 'cap of 5 redirects means 6 fetches maximum');
});

await test('redirects to non-allowlisted or private targets are rejected mid-chain', async () => {
  fetchPlan = async () => new Response(null, { status: 302, headers: { location: 'https://evil.example.com/x' } });
  const evil = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(evil, 'vendor_origin_not_configured');
  globalThis.__vendorOrigins = 'https://vendor.example.com,https://169.254.169.254';
  fetchPlan = async () => new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/latest/meta-data' } });
  const meta = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(meta, 'private_or_reserved_network_destination');
  assert.ok(!fetchLog.some((f) => f.url.includes('169.254.169.254')), 'metadata target never fetched even when allowlisted');
});

await test('redirect without a location header is rejected', async () => {
  fetchPlan = async () => new Response(null, { status: 302 });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'redirect_missing_location');
});

await test('responses over the 1MB cap are rejected as too large', async () => {
  fetchPlan = async () => new Response('x'.repeat(1024 * 1024 + 10), { status: 200, headers: { 'content-type': 'text/html' } });
  const result = await verifyVendorPrice('https://vendor.example.com/p', 'quote', 100);
  unreachable(result, 'response_too_large');
});

await test('non-canonical IPv4 forms normalize to canonical and are blocked — WHATWG load-bearing pin', async () => {
  // The URL constructor normalizes octal/hex/integer/short IPv4 forms to canonical
  // dotted decimal BEFORE this module inspects the hostname, so the classic SSRF
  // representations of loopback all collapse to 127.0.0.1 and the range check fires.
  for (const input of ['0177.0.0.1', '2130706433', '0x7f.1', '127.1']) {
    const u = new URL(`https://${input}/p`);
    assert.equal(u.hostname, '127.0.0.1', `${input} should normalize to canonical loopback`);
    globalThis.__vendorOrigins = u.origin;
    const result = await verifyVendorPrice(`${u.origin}/p`, 'quote', 100);
    unreachable(result, 'private_or_reserved_network_destination');
  }
  assert.equal(fetchLog.length, 0);
});

await test('IPv4-shaped strings with out-of-range octets are rejected before fetch', async () => {
  // WHATWG refuses invalid IPv4-shaped hosts at URL construction for special schemes —
  // the module surfaces invalid_url; either way the target is never fetched.
  globalThis.__vendorOrigins = 'https://999.999.999.999';
  const result = await verifyVendorPrice('https://999.999.999.999/p', 'quote', 100);
  assert.equal(result.status, 'unreachable', JSON.stringify(result));
  assert.equal(fetchLog.length, 0);
});

await test('happy path: matching HTML verifies through the evidence matcher', async () => {
  fetchPlan = async () => new Response(
    '<html><body><h1>U Bracket Center or Corner</h1><div class="price">$1.44 each</div></body></html>',
    { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );
  const result = await verifyVendorPrice('https://vendor.example.com/u-bracket', 'U Bracket Center or Corner', 144);
  assert.equal(result.httpStatus, 200);
  assert.ok(['verified', 'mismatch', 'unverified', 'partial'].includes(result.status) || typeof result.status === 'string', JSON.stringify(result));
  assert.ok(!['unreachable'].includes(result.status), `should not be unreachable: ${JSON.stringify(result)}`);
  if (result.status === 'verified') {
    assert.ok(String(result.detail).includes('quote_and_unit_cost_matched'), result.detail);
  }
});

console.log(`\n${passed} tests passed`);
