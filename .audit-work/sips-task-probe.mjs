// Wrap the real suite's handler invocation to surface the 500 body.
import { readFileSync } from 'node:fs';
const suite = readFileSync('scripts/validate-sips-task-configuration-save.mjs', 'utf8');
// Patch: capture error body before assertion by monkey-patching assert? Easier:
// extract backend block + deps construction by importing the file text and tweaking.
let patched = suite.replace(
  'let result = await handler(request());',
  `let result = await handler(request());
  if (result.status === 500) { console.log('500-BODY:', JSON.stringify(await result.clone?.().json?.() ?? await result.json()).slice(0, 400)); process.exit(7); }`
);
const { writeFileSync } = await import('node:fs');
writeFileSync('.audit-work/sips-task-500probe.mjs', patched);
console.log('written');
