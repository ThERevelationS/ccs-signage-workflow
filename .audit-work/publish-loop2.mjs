// Publish with generation-backoff: right after mirror ingestion the app is
// "still generating code" (409) — retry until the publish is accepted.
const { execSync } = await import('node:child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let attempt = 1; attempt <= 30; attempt++) {
  let out = '';
  try {
    out = execSync('npx base44@latest api fetch POST /api/apps/68dfcc5e57bbbc35387da97c/deploy --body \'{}\'', { env: { ...process.env, MSYS_NO_PATHCONV: '1' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
  if (/still generating/i.test(out)) {
    console.log(`attempt ${attempt}: generating — waiting 30s`);
    await sleep(30000);
    continue;
  }
  console.log(`attempt ${attempt} final:`, out.slice(0, 400));
  break;
}
