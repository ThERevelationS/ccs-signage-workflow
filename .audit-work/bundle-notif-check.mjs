import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
try {
  buildSync({
    entryPoints: [resolve('base44/functions/notificationAction/entry.ts')],
    bundle: true, format: 'esm', outfile: 'scripts/.tmp-notif-entry.mjs', logLevel: 'silent',
    external: ['npm:*', 'node:*'],
  });
  console.log('BUNDLE OK');
} catch (e) {
  console.log('BUNDLE FAIL', String(e.message || e).slice(0, 400));
}
