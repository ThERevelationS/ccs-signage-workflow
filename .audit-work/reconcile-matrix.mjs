// Reconciliation: compare CURRENT entity rules vs the 2026-12-23 matrix snapshot.
import fs from 'node:fs';
import path from 'node:path';

const matrix = JSON.parse(fs.readFileSync('.audit-work/migration-matrix.json', 'utf8'));
const entries = matrix.entries;
const dir = 'base44/entities';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonc'));

function readEntity(file) {
  try {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const stripped = raw.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    return JSON.parse(stripped);
  } catch { return null; }
}
const current = {};
for (const f of files) {
  const e = readEntity(f);
  if (e) current[e.name] = e;
}

const matrixNames = new Set(entries.map(e => e.entity));
const report = { inScopeStillPresent: 0, removedFromTree: [], addedSinceMatrix: [], scopeSize: entries.length };
for (const ent of entries) {
  if (current[ent.entity]) report.inScopeStillPresent++;
  else report.removedFromTree.push(ent.entity);
}
for (const name of Object.keys(current)) {
  if (!matrixNames.has(name)) report.addedSinceMatrix.push(name);
}
console.log(JSON.stringify(report, null, 1).slice(0, 3000));
fs.writeFileSync('.audit-work/reconcile-added.json', JSON.stringify(report.addedSinceMatrix.sort(), null, 1));
