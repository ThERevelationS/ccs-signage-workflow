// Read-only paired replay. Live mode spends at most two model prompts.
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { scoreAnswers } from './lib/ai-extract-guard.mjs';
import { upgradeExtractUnit } from './lib/extract-unit.mjs';
import { strictRoleEvidence } from './permitting-authority-verifier.mjs';

const root = process.cwd();
const queue = join(root, '.audit-work/extract-queue');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const names = readdirSync(queue).filter((f) => /^loc-.*\.json$/.test(f)).sort();
const candidates = names.map((f) => read(join(queue, f))).filter((u) => upgradeExtractUnit(u) !== u);
if (!candidates.length) throw new Error('No legacy units with replayable page text');
const size = Math.min(5, candidates.length);
const old = Array.from({ length: size }, (_, i) => candidates[Math.floor((i + 0.5) * candidates.length / size)]);
const current = old.map(upgradeExtractUnit);
const live = process.argv.includes('--live');
async function pausedFleet() {
  const response = await fetch('http://127.0.0.1:4175/status', { signal: AbortSignal.timeout(5000) });
  const status = await response.json();
  if (!response.ok || status.state !== 'paused' || !status.ai_model) throw new Error('Pilot requires an explicitly paused fleet and configured model');
  return status;
}
const control = await pausedFleet();
const tmp = mkdtempSync(join(tmpdir(), 'permit-extraction-pilot-'));
process.chdir(tmp);
process.env.DEVIN_LLM_MODEL = control.ai_model;
process.env.CCS_FLEET_SESSIONS_DIR = join(tmp, 'sessions');
process.env.DEVIN_LLM_EVENTS_PATH = join(tmp, 'events.jsonl');
process.env.PERMIT_AUDIT_DIR = tmp;
process.env.DEVIN_LLM_QUEUE = 'paired-pilot-unused';
const { batchPrompt, promptOnce, probeAuth } = await import('./lib/devin-llm.mjs');
const report = { live, model: control.ai_model, cohort: old.map((u) => ({ id: u.id, name: u.meta.jurisdiction, state: u.meta.state })), arms: {} };
for (const [arm, units] of [['old', old], ['current', current]]) {
  const prompt = batchPrompt(units);
  report.arms[arm] = { prompt_chars: prompt.length };
}
console.log(JSON.stringify(report, null, 2));
if (!live) process.exit(0);

const mirror = (name) => read(join(root, `.audit-work/mirrors/${name}.json`)).rows;
const localities = new Map(mirror('localities').map((r) => [r.id, r]));
const profiles = new Map([...mirror('profiles-oh.slim'), ...mirror('profiles-ky.slim')].map((r) => [r.id, r]));
if (await probeAuth() !== 'ok') throw new Error('Devin ACP sign-in required');
const output = resolve(tmp, 'report.json');
console.log(`Pilot report: ${output}`);
for (const [arm, units] of [['old', old], ['current', current]]) {
  if ((await pausedFleet()).ai_model !== control.ai_model) throw new Error('Fleet model changed during the pilot');
  const start = Date.now();
  const result = await promptOnce(batchPrompt(units));
  const results = Array.isArray(result.parsed?.results) ? result.parsed.results : [];
  Object.assign(report.arms[arm], {
    elapsed_ms: Date.now() - start, model: result.model, ok: result.ok, error: result.error || null,
    usage: result.usage || null, stop_reason: result.stopReason || null,
    parsed_units: results.length, reply_chars: result.reply?.length || 0,
    results: units.map(({ id, meta }) => {
      const matched = results.find((r) => r.id === id);
      const answers = Array.isArray(matched?.output?.answers) ? matched.output.answers : [];
      const { accepted, rejected } = scoreAnswers(meta, answers);
      const profile = profiles.get(localities.get(meta.locality_id)?.jurisdiction_profile_id);
      const strict = profile ? accepted.filter((a) => (meta.offices || []).some((o) => o.roles_missing?.includes(a.role)
        && !strictRoleEvidence(a.role, { office_name: a.office_name, responsibility_quote: a.quote, official_source_url: a.source_url, applicability: 'potentially_applicable' }, o.name, meta.jurisdiction, profile).length)) : [];
      return { id, responded: !!matched, answers: answers.length, accepted: accepted.length, rejected, strict };
    }),
  });
  writeFileSync(output, JSON.stringify(report, null, 2));
  if (!result.ok || !results.length || result.model !== control.ai_model) break;
}
console.log(JSON.stringify(report, null, 2));
await pausedFleet();
process.exit(0);
