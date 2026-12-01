import { mirrorDbApply, mirrorDbPut, mirrorCount, mirrorGet } from './lib/mirror-db.mjs';

const [mode, writer = 'writer'] = process.argv.slice(2);

if (mode === 'init') {
  mirrorDbPut('concurrent', [{ id: 'shared', initial: true }]);
} else if (mode === 'write') {
  const field = writer.replace(/[^a-z0-9_]/gi, '_');
  for (let i = 0; i < 100; i++) {
    mirrorDbApply('concurrent', { id: 'shared', [field]: i });
    mirrorDbApply('concurrent', { id: `${field}-${i}`, writer: field, sequence: i });
  }
} else if (mode === 'verify') {
  console.log(JSON.stringify({
    count: mirrorCount('concurrent'),
    shared: mirrorGet('concurrent', 'shared'),
  }));
} else throw new Error(`unknown mode: ${mode}`);
