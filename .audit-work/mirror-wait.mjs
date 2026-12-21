// Poll the free app-info endpoint until the version mirror ingests the target commit.
const { execSync } = await import('node:child_process');
const TARGET = 'f8cb4f257a81531455e6cada5bd986741b088f21';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let attempt = 1; attempt <= 40; attempt++) {
  let hash = '';
  try {
    const out = execSync('npx base44@latest api fetch GET /api/apps/68dfcc5e57bbbc35387da97c', { env: { ...process.env, MSYS_NO_PATHCONV: '1' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 });
    const m = out.match(/"last_git_commit_hash"\s*:\s*"([0-9a-f]{40})"/);
    hash = m ? m[1] : '';
  } catch (e) { console.log(`attempt ${attempt}: probe error`); await sleep(60000); continue; }
  console.log(`attempt ${attempt}: mirror at ${hash.slice(0, 9)}`);
  if (hash === TARGET) { console.log('MIRROR-CURRENT'); process.exit(0); }
  await sleep(90000);
}
console.log('MIRROR-TIMEOUT');
process.exit(1);
