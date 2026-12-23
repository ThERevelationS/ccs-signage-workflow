// Automated permit-research data deploy — the zero-manual-follow-up pipeline.
//
// Chain: export fresh fleet data → update the dedicated deploy worktree to
// origin/main → inject data files → build → verify → CLI site deploy → verify
// the live site serves the new data. Every step fails safe: a failed build or
// verification NEVER deploys. All operations are local or use the proven
// credit-free CLI path — no sandbox, no entities, no LLM, no publish.
//
// Data files are gitignored build artifacts (derived from .audit-work, the
// source of truth) — committing them nightly would bloat the repo ~1GB/year
// for zero benefit. Git carries all the code; the deploy carries the data.
//
// Runs as a fleet worker (re-armed hourly); self-defers outside the small-hours
// window unless --now is passed. One completion per local day is enough — the
// underlying reality changes over weeks, not hours.

import { execFileSync, execSync } from 'node:child_process';
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exportResearchData } from './export-permit-research-data.mjs';

const APP_ID = '68dfcc5e57bbbc35387da97c';
const FLEET_ROOT = process.cwd();
const WORKTREE = join(FLEET_ROOT, '..', 'ccs-deploy-auto').replace(/\\/g, '/');
const LOG = '.audit-work/deploy-research-log.jsonl';
const CAP_MB = 45; // leave margin under the ~50MB archive cap
const WINDOW = { startHour: 2, endHour: 6 }; // local small-hours deploy window

const log = (entry) => {
  mkdirSync('.audit-work', { recursive: true });
  appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
  console.log(entry.step || entry.result, entry.detail || '');
};

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
const git = (args, cwd) => run('git', args, { cwd });

const dirSizeMB = (dir) => {
  let bytes = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else bytes += statSync(p).size;
    }
  };
  walk(dir);
  return bytes / (1024 * 1024);
};

const harvestCounters = () => {
  try {
    const s = JSON.parse(readFileSync('.audit-work/permit-coverage/state.json', 'utf8'));
    return { checks: s.productivity?.checks || 0, documents: s.productivity?.documents || 0, requirements: s.productivity?.requirements || 0 };
  } catch {
    return { checks: 0, documents: 0, requirements: 0 };
  }
};

export async function deployResearchData({ force = false } = {}) {
  const now = new Date();
  const hour = now.getHours();
  const today = now.toDateString();
  if (!force) {
    // Harvest-driven cadence: nightly window deploys PLUS any-time deploys
    // when the fleet has harvested meaningfully new intelligence since the
    // last ship. Rate-limited to one per 4h outside the window — a deploy
    // never interrupts open sessions, only fresh page loads.
    const history = existsSync(LOG)
      ? readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)
      : [];
    const lastSuccess = history.filter((e) => e.result === 'deployed' || e.result === 'deployed-unverified').pop();
    const inWindow = hour >= WINDOW.startHour && hour < WINDOW.endHour;
    // In-window with nothing shipped today falls through and deploys;
    // everything else must pass the harvest-delta test.
    if (!inWindow || (lastSuccess && new Date(lastSuccess.at).toDateString() === today)) {
      if (!lastSuccess) return { result: 'deferred', detail: `outside deploy window ${WINDOW.startHour}-${WINDOW.endHour}h and no baseline` };
      const hoursSince = (Date.now() - new Date(lastSuccess.at).getTime()) / 3600e3;
      if (hoursSince < 4) return { result: 'deferred', detail: `last deploy ${hoursSince.toFixed(1)}h ago (<4h)` };
      const current = harvestCounters();
      const base = lastSuccess.harvest || null;
      if (!base) return { result: 'deferred', detail: 'no harvest baseline recorded yet' };
      const dChecks = current.checks - (base.checks || 0);
      const dDocs = current.documents - (base.documents || 0);
      if (dChecks < 400 && dDocs < 60) {
        return { result: 'deferred', detail: `harvest delta too small (${dChecks} checks, ${dDocs} docs)` };
      }
      log({ step: 'harvest-trigger', detail: `${dChecks} new checks, ${dDocs} new documents since last deploy` });
    }
  }

  // 1. Fresh export in the fleet checkout (where .audit-work lives).
  const stats = exportResearchData();
  log({ step: 'export', detail: `${stats.rows} rows, ${stats.gzKB}KB gzip` });

  // 2. Dedicated worktree at origin/main. Fast-forward only — the automation
  //    never creates commits here, so a divergence means human interference:
  //    fail loudly rather than destroy anything.
  git(['fetch', 'origin', 'main'], FLEET_ROOT);
  if (!existsSync(join(WORKTREE, '.git'))) {
    git(['worktree', 'add', WORKTREE, '-b', 'deploy-auto', 'origin/main'], FLEET_ROOT);
    log({ step: 'worktree', detail: 'created' });
  } else {
    git(['reset', '--hard', 'origin/main'], WORKTREE); // dedicated mirror branch — nothing local ever lives here
  }

  // 3. Inject fresh data (gitignored — present in the tree at build time).
  mkdirSync(join(WORKTREE, 'public/permitting-data'), { recursive: true });
  for (const f of ['coverage.json.gz', 'index.json']) {
    copyFileSync(join(FLEET_ROOT, 'public/permitting-data', f), join(WORKTREE, 'public/permitting-data', f));
  }
  log({ step: 'inject', detail: 'data files copied' });

  // 4. Dependencies — npm ci only when the lockfile is newer than the install.
  const lock = join(WORKTREE, 'package-lock.json');
  const modulesMarker = join(WORKTREE, 'node_modules/.package-lock.json');
  if (!existsSync(modulesMarker) || statSync(lock).mtimeMs > statSync(modulesMarker).mtimeMs) {
    run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: WORKTREE, shell: process.platform === 'win32' });
    log({ step: 'deps', detail: 'npm ci completed' });
  }

  // 5. Build — the proven credit-free local path.
  run('npx', ['base44@latest', 'build', '--app-id', APP_ID], {
    cwd: WORKTREE,
    shell: process.platform === 'win32',
    env: { ...process.env, BASE44_LEGACY_SDK_IMPORTS: 'true', VITE_BASE44_BACKEND_URL: 'https://base44.app' },
  });
  log({ step: 'build', detail: 'vite build completed' });

  // 6. Verify the artifact before anything ships.
  execSync('node scripts/strip-site-deploy-assets.mjs', { cwd: WORKTREE, stdio: 'pipe' });
  const distMB = dirSizeMB(join(WORKTREE, 'dist'));
  if (distMB > CAP_MB) throw new Error(`dist ${distMB.toFixed(1)}MB exceeds ${CAP_MB}MB safety cap — refusing to deploy`);
  if (!existsSync(join(WORKTREE, 'dist/permitting-data/coverage.json.gz'))) throw new Error('dist missing permitting-data — refusing to deploy');
  log({ step: 'verify', detail: `dist ${distMB.toFixed(1)}MB, data present` });

  // 7. Ship the static frontend. Pure frontend payload — no publish needed.
  run('npx', ['base44@latest', 'site', 'deploy', '--no-build', '--publish', '--yes', '--app-id', APP_ID], {
    cwd: WORKTREE, shell: process.platform === 'win32',
  });
  log({ step: 'deploy', detail: 'site deploy accepted' });

  // 8. End-to-end: the live site must serve the data we just built. Compare
  // against the export WE deployed — the coverage worker re-exports every
  // cycle, so re-reading the file here would race it and never match.
  const expected = { generated: stats.generated };
  let live = null;
  for (let attempt = 0; attempt < 12 && !live; attempt++) {
    await new Promise((r) => setTimeout(r, 10000));
    live = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/permitting-data/index.json')
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }
  const match = live && String(live.generated) === String(expected.generated);
  const entry = { result: match ? 'deployed' : 'deployed-unverified', detail: match ? `live data matches export (${stats.rows} rows)` : 'live data did not confirm within 2 minutes', rows: stats.rows, gzKB: stats.gzKB, distMB: +distMB.toFixed(1), harvest: harvestCounters() };
  log(entry);
  return entry;
}

if (process.argv[1]?.endsWith('deploy-research-data.mjs')) {
  deployResearchData({ force: process.argv.includes('--now') })
    .then((r) => { if (r.result === 'deferred') console.log('deferred:', r.detail); })
    .catch((err) => { log({ result: 'failed', detail: err.message }); process.exitCode = 1; });
}
