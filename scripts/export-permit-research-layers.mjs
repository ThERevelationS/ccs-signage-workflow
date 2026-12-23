// Read-only with respect to the fleet and Base44. No worker restart needed.
import { readFileSync } from 'node:fs';
import { researchDirectory, writeResearchDirectory } from './lib/permit-research-layers.mjs';

function rows(name) {
  const mirror = JSON.parse(readFileSync(`.audit-work/mirrors/${name}.json`, 'utf8'));
  if (!Array.isArray(mirror.rows)) throw new Error(`Missing rows in ${name}`);
  return mirror.rows;
}

const profiles = new Map(['oh', 'ky'].flatMap((state) => rows(`profiles-${state}.slim`)).map((p) => [p.id, p]));
const directory = researchDirectory(rows('localities'), profiles);
writeResearchDirectory(directory);
console.log({ jurisdictions: new Set(directory.rows.map((r) => r.locality_id)).size, counts: directory.counts });
