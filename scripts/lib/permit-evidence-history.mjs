import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { scoreAnswers } from './ai-extract-guard.mjs';

export const coverageDir = '.audit-work/permit-coverage';
export const fingerprint = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex');

export function saveAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
}

// Preserve the actual input, not just a URL or a hash. A deferred write may
// retry the same output; the stable outcome key makes that retry idempotent.
export function archiveExtraction(meta, answers, scored, model, error, root = coverageDir) {
  const id = fingerprint([meta.outcome_id, meta.locality_id, meta.prompt_version, meta.pages, answers, model, error]);
  const dir = `${root}/extractions/${id.slice(0, 2)}`;
  const file = `${dir}/${id}.json.gz`;
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    const record = { recorded_at: new Date().toISOString(), guard: 'url-punctuation-v1', model, meta,
      answers, error, ...scored };
    saveAtomic(file, gzipSync(JSON.stringify(record)));
  }
  return file;
}

export function replayExtraction(file) {
  const record = JSON.parse(gunzipSync(readFileSync(file)));
  return { record, rescored: scoreAnswers(record.meta, record.answers) };
}
