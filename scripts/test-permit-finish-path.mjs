import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!process.argv.includes('--fixture')) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permit-finish-'));
  try {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--fixture'], { cwd: root, stdio: 'inherit', timeout: 30000 });
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
} else {
  const root = process.cwd();
  const write = (name, value) => fs.writeFileSync(`.audit-work/${name}`, JSON.stringify(value));
  const read = (name) => JSON.parse(fs.readFileSync(`.audit-work/${name}`, 'utf8'));
  process.env.PERMIT_EVENTS_PATH = path.join(root, 'events.jsonl');
  process.env.PERMIT_AUDIT_DIR = path.join(root, '.audit-work');
  process.env.CCS_FLEET_SESSIONS_DIR = path.join(root, 'sessions');
  process.env.DEVIN_LLM_QUEUE = 'extract';
  process.env.DEVIN_EXE = path.join(root, 'no-model-process');
  fs.mkdirSync('.audit-work/mirrors', { recursive: true });
  fs.mkdirSync('.audit-work/extract-out');
  process.argv.push('--instance', '1');
  globalThis.fetch = async () => { throw new Error('unexpected fetch in offline replay'); };
  const { pass, liveQuoteVerdict } = await import('./permitting-authority-verifier.mjs');
  const url = 'https://example.gov/zoning';
  const quote = 'The Zoning Inspector reviews applications and issues zoning permits in Example.';
  const html = { status: 'html', text: quote.toLowerCase() };
  assert.equal(liveQuoteVerdict(html, quote), 'live');
  assert.equal(liveQuoteVerdict(html, quote.slice(0, 62) + ' permits in another town.'), 'dead');

  const office = { id: 'a', name: 'Zoning Inspector', authority_roles: ['zoning'], authority_verification_status: 'needs_verification' };
  const loc = { id: 'example', name: 'Example', state: 'OH', jurisdiction_profile_id: 'p',
    offices: [office, { ...office, id: 'retired', name: 'Retired Department', authority_roles: ['building'] }],
    archived_offices: [{ id: 'retired', name: 'Retired Department' }] };
  const profile = { id: 'p', name: 'Example', state: 'OH', website_url: url,
    office_research: { roles: [{ role: 'zoning', office_name: office.name, applicability: 'potentially_applicable' }] } };
  const mirror = (name, rows) => write(`mirrors/${name}.json`, { rows, at: Date.now() });
  mirror('profiles-oh', [profile]);
  mirror('profiles-oh.slim', [profile]);
  mirror('localities', [loc]);
  await pass();
  const gap = read('verify-office-state/example%3Aa.json');
  assert.ok(gap.verification_gaps.length && gap.missing_roles.includes('zoning'));
  assert.ok(!fs.existsSync('.audit-work/verify-office-state/example%3Aretired.json'));
  assert.ok(!fs.existsSync('.audit-work/outbox.jsonl'), 'failed scan persists work for research without a locality write');

  const answer = { role: 'zoning', office_name: office.name, quote, source_url: url };
  const meta = { locality_id: 'example', jurisdiction: 'Example', state: 'OH', pages: [{ url, text: quote }], offices: [{ roles_missing: ['zoning'] }] };
  write('extract-out/loc-example.json', { __meta: meta, __model: 'fixture', output: { answers: [answer] } });
  write('extract-out/loc-unlinked.json', { __meta: { ...meta, locality_id: 'unlinked' }, __model: 'fixture', output: { answers: [answer] } });
  execFileSync(process.execPath, [fileURLToPath(new URL('./permitting-ai-extractor.mjs', import.meta.url)), '--once'], { timeout: 15000 });
  assert.equal(read('ai-extract-stats.json').sent, 0);
  assert.equal(read('ai-extract-stats.json').accepted, 1);
  assert.equal(read('ai-extract-stats.json').deferred_outputs, 1);
  assert.ok(fs.existsSync('.audit-work/extract-out/loc-unlinked.json'));
  assert.ok(!fs.existsSync('.audit-work/extract-out/loc-example.json'));
  assert.equal(read('outbox.jsonl').data.office_research.roles.at(-1).responsibility_quote, quote);
  globalThis.fetch = async (address) => {
    assert.equal(address, url);
    return new Response(`<p>${quote}</p>`, { headers: { 'content-type': 'text/html' } });
  };
  write('server-control.json', { promote_hold: false });
  await pass();
  const candidate = read('promote-candidates.jsonl');
  assert.equal(candidate.office_id, office.id);
  assert.ok(!fs.existsSync('.audit-work/verify-promotions.jsonl'), 'candidate alone is not a finish');
  const { appendVerdict } = await import('./lib/promote-judge.mjs');
  appendVerdict(office.id, loc.id, office.name, answer.role,
    { verdict: 'yes', same_jurisdiction: true, provider: office.name }, candidate);
  await pass();
  assert.equal(read('verify-promotions.jsonl').office_id, office.id);
  const updates = fs.readFileSync('.audit-work/outbox.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(updates.length, 2);
  assert.equal(updates[1].data.offices.find((o) => o.id === office.id).authority_verification_status, 'staff_verified');
  await pass();
  assert.equal(read('verify-promotions.jsonl').office_id, office.id, 'second pass cannot repeat the promotion');
  console.log('PASS permit finish path: gap ledger, archive exclusion, output recovery, judge gate, queued promotion, no repeat');
}
