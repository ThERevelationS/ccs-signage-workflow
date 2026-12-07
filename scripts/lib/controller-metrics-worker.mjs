import { execFile as execFileCb } from 'node:child_process';
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { promisify } from 'node:util';
import { buildProcessSnapshot } from './process-snapshot.mjs';
import { countJsonlLines } from './bounded-files.mjs';
import { getMirror, mirrorGet } from './entity-mirror.mjs';
import { loadOfficeState } from './verify-office-state.mjs';
import { buildReviewQueue } from './review-queue.mjs';
import { createTail } from './event-tail.mjs';
import { createThroughputState, reduceThroughputEvent, pruneThroughputState, measureThroughput } from './throughput-probe.mjs';
import { collapseOutcomes } from './research-outcomes.mjs';
import { SCALE_TYPES } from './orchestrator.mjs';

const execFile = promisify(execFileCb);

export function computeLocalityMetrics(rows) {
  const counts = {};
  const verification = { total: 0, staff_verified: 0, needs_verification: 0, needs_review: 0, needs_recheck: 0, exists_unproven: 0, other: 0 };
  let auditTotal = 0;
  for (const row of rows || []) {
    if (row.duplicate_of || /paper — no permitting authority/.test(row.name || '')) continue;
    auditTotal++;
    for (const office of Array.isArray(row.offices) ? row.offices : []) {
      verification.total++;
      const status = office.authority_verification_status || 'needs_verification';
      if (Object.hasOwn(verification, status)) verification[status]++;
      else verification.other++;
    }
    const state = String(row.state || '').toUpperCase();
    if (state !== 'OH' && state !== 'KY') continue;
    const key = `US-${state}`;
    const countsForState = counts[key] ||= { jurisdictions: 0, offices: 0, verified: 0 };
    countsForState.jurisdictions++;
    for (const office of Array.isArray(row.offices) ? row.offices : []) {
      countsForState.offices++;
      if (office.authority_verification_status === 'staff_verified') countsForState.verified++;
    }
  }
  return { counts, auditTotal, verification };
}

function signature(file) {
  try {
    const stat = statSync(file);
    return `${stat.size}:${stat.mtimeMs}`;
  } catch { return ''; }
}

function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

function readTail(file, maxBytes = 1024 * 1024) {
  try {
    const fd = openSync(file, 'r');
    try {
      const stat = fstatSync(fd);
      const size = Math.min(stat.size, maxBytes);
      const buffer = Buffer.alloc(size);
      readSync(fd, buffer, 0, size, stat.size - size);
      let text = buffer.toString('utf8');
      if (stat.size > size) text = text.slice(text.indexOf('\n') + 1);
      return text;
    } finally { closeSync(fd); }
  } catch { return ''; }
}

function parseEventTail(file) {
  const events = new Map();
  for (const line of readTail(file, 256 * 1024).split('\n')) {
    try {
      const event = JSON.parse(line);
      if (event.worker) events.set(String(event.worker), event);
    } catch {}
  }
  return [...events.entries()];
}

// Queue-depth probes for the orchestrator. These are deliberately filesystem
// reads only — the controller must never add remote reads just to decide how
// much local work exists. Claimed files are reported separately; unclaimed
// depth is the scaling signal because claimed units already have a session.
function countUnitQueue(dir) {
  const lanes = {};
  let unclaimed = 0, claimed = 0;
  try {
    for (const file of readdirSync(dir)) {
      const isClaim = /\.json\.claim-\d+$/.test(file);
      const isUnit = file.endsWith('.json');
      if (!isClaim && !isUnit) continue;
      const base = file.replace(/\.json(?:\.claim-\d+)?$/, '');
      const lane = base.startsWith('judge-') ? 'judge' : base.startsWith('audit-') ? 'audit' : base.startsWith('adjudicate-') ? 'adjudicate' : 'other';
      if (isClaim) claimed++;
      else {
        unclaimed++;
        lanes[lane] = (lanes[lane] || 0) + 1;
      }
    }
  } catch {}
  return { depth: unclaimed, claimed, lanes };
}

function countFiles(dir) {
  try { return readdirSync(dir).filter((name) => name.endsWith('.json')).length; } catch { return 0; }
}

// Rate estimator for a bounded JSONL tail. If the tail covers only a few
// minutes, extrapolate over that observed span (clamped to at least one
// minute) instead of pretending sparse old data is a one-hour count.
function researchYieldForLastHour(text, now = Date.now()) {
  const rows = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    try { rows.push(JSON.parse(line)); } catch {}
  }
  const final = collapseOutcomes(rows).filter((row) => Number(row?.at || 0) >= now - 3600e3);
  return { hits: final.filter((row) => row?.evidence_found).length, total: final.length };
}

function jsonlRatePerHour(text, now = Date.now()) {
  const stamps = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    try {
      const row = JSON.parse(line);
      const stamp = typeof row.at === 'number' ? row.at : Date.parse(row.at || row.t || '');
      if (Number.isFinite(stamp) && stamp > 0) stamps.push(stamp);
    } catch {}
  }
  if (!stamps.length) return { per_hour: null, count: 0, window_ms: null, newest_at: null };
  stamps.sort((a, b) => a - b);
  const newest = stamps.at(-1);
  const oldest = stamps[0];
  const observedMs = Math.min(3600e3, Math.max(60e3, newest - oldest || 60e3));
  const cutoff = newest - observedMs;
  const count = stamps.filter((stamp) => stamp >= cutoff).length;
  return { per_hour: Math.round((count * 3600e3 / observedMs) * 100) / 100, count, window_ms: observedMs, newest_at: new Date(newest).toISOString(), age_ms: Math.max(0, now - newest) };
}


// One-hour, plain-language operational rollup. It is intentionally derived
// from bounded local event tails plus the verification ledger — no remote or
// database work belongs in the controller path.
export function computeActivitySummary(events, { verification = null, now = Date.now() } = {}) {
  const cutoff = now - 3600e3;
  const rows = [];
  for (const event of events || []) {
    const stamp = typeof event?.t === 'number' ? event.t : Date.parse(event?.t || event?.at || '');
    if (!Number.isFinite(stamp) || stamp < cutoff) continue;
    rows.push({ ...event, stamp });
  }
  const countStage = (...stages) => rows.filter((e) => stages.includes(e.stage)).length;
  // Input-token burn — the credit meter. batch_start details carry the exact
  // batch input size (in=Nk chars); summing them gives the true input spend
  // rate. ~4 chars per token is the standard rough conversion. Output tokens
  // scale with input for these batch workloads, so this tracks total credits
  // proportionally even though it only measures the input side.
  const batchInputChars = rows.filter((e) => e.stage === 'devin_batch_start')
    .reduce((n, e) => n + (Number(/in=(\d+)k/.exec(String(e.detail || ''))?.[1]) || 0) * 1000, 0);
  const batchCount = rows.filter((e) => e.stage === 'devin_batch_start').length;
  const evidenceHits = rows.filter((e) => e.stage === 'gap_target_done' || e.stage === 'office_res_done')
    .reduce((n, e) => n + (Number(/[+] (\d+) role evidence/.exec(String(e.detail || '').replace('+', '+ '))?.[1]) || (/[+] \d+ role evidence/.test(String(e.detail || '')) ? 1 : 0)), 0);
  const recycleEvents = rows.filter((e) => e.stage === 'review_recycle_pass');
  const recycledOffices = recycleEvents.reduce((n, e) => n + (Number(/queued \d+ boost\(s\)\/(\d+) office/.exec(String(e.detail || ''))?.[1]) || 0), 0);
  // Normal research misses are expected outcomes (ok:false simply means no
  // evidence), not operational errors. Count explicit error/crash stages and
  // unexpected worker exits instead of painting ordinary negative research
  // results as fleet failures.
  const errors = rows.filter((e) => /(?:^|_)(?:error|crash)(?:_|$)|crash_loop/i.test(String(e.stage || '')) || (e.stage === 'worker_exit' && e.ok === false)).length;
  const stageCounts = {};
  for (const e of rows) if (e.stage) stageCounts[e.stage] = (stageCounts[e.stage] || 0) + 1;
  return {
    at: new Date(now).toISOString(),
    window: 'last_hour',
    research_attempts: countStage('gap_target_done', 'office_res_done'),
    usable_evidence_found: evidenceHits,
    ai_extractions_accepted: countStage('ai_extract_accepted'),
    // Consumption-side yield — the 2026-12-03 incident proved batch success is
    // not outcome success: judge verdicts were produced and then discarded at
    // consumption for a day while batch metrics looked healthy. These counters
    // are the waste alarm: stale discards should ride at zero, and verdicts
    // answered should track verdicts fed.
    judge_verdicts_answered: countStage('ai_judge_answered'),
    judge_stale_discards: countStage('ai_judge_stale_output'),
    adjudications_done: countStage('ai_adjudicate_done'),
    adjudications_reconciled: countStage('ai_adjudicate_reconciled'),
    ai_input_chars_last_hour: batchInputChars,
    ai_input_tokens_est_last_hour: Math.round(batchInputChars / 4),
    ai_batches_last_hour: batchCount,
    offices_verified: Number(verification?.promotions?.last_hour) || 0,
    promotions_last_24h: Number(verification?.promotions?.last_24h) || 0,
    items_recycled: recycledOffices,
    items_recycling_now: Number(verification?.offices?.recycling) || 0,
    items_held_current: Number(verification?.offices?.needs_review) || 0,
    review_failed_current: Number(verification?.offices?.review_failed) || 0,
    worker_actions: countStage('orchestrator', 'worker_spawn', 'worker_exit', 'worker_rss_restart'),
    scheduler_actions: countStage('guard'),
    errors,
    event_count: rows.length,
    top_stages: Object.fromEntries(Object.entries(stageCounts).sort((a, b) => b[1] - a[1]).slice(0, 10)),
    explanations: {
      promotions: 'A promotion means an office advanced to VERIFIED after official-source evidence and quote checks passed — it was proven correct, not merely found.',
      recycling: 'Recycled items were sent back to research with the exact reasons prior verification failed.',
    },
  };
}

async function readProcessTable() {
  const command = "$ErrorActionPreference='Stop'; Get-WmiObject Win32_Process | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine,@{Name='CreationDate';Expression={if($_.CreationDate){[System.Management.ManagementDateTimeConverter]::ToDateTime($_.CreationDate).ToUniversalTime().ToString('o')}else{$null}}},WorkingSetSize,PrivatePageCount,KernelModeTime,UserModeTime | ConvertTo-Json -Compress -Depth 2";
  const { stdout } = await execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const value = JSON.parse(stdout);
  const rows = Array.isArray(value) ? value : [value];
  return rows.map((row) => {
    const match = String(row.CreationDate || '').match(/^\/Date\((\d+)(?:[+-]\d+)?\)\/$/);
    return match ? { ...row, CreationDate: new Date(Number(match[1])).toISOString() } : row;
  });
}

if (parentPort) {
  const { auditDir, eventsFile, heartbeatDir, workerNames, controllerPid } = workerData;
  const mirrorFile = path.join(auditDir, 'mirrors', 'localities.json');
  const cacheFiles = {
    verificationProgress: path.join(auditDir, 'verification-ledger.json'),
    liveVerifiedCount: path.join(auditDir, 'live-verified-count.json'),
    extractStats: path.join(auditDir, 'ai-extract-stats.json'),
    auditStats: path.join(auditDir, 'ai-audit-stats.json'),
    modelCache: path.join(auditDir, 'devin-models.json'),
    targets: path.join(auditDir, 'research-targets.json'),
  };
  const state = { signatures: {}, refreshAt: 0, localityRows: [], reviewQueueAt: 0, profileLookup: { signature: '', byId: new Map() }, metrics: { at: 0, coverageCounts: {}, auditCoverage: { done: 0, total: 0 }, heartbeats: {}, sessionHeartbeats: [], rssByPid: [], processes: [], processTotals: {}, processesAt: 0, tailEvents: [], aiAuditReverts: [], pendingResearchBoost: 0, pipelineDemand: null, reviewQueue: null } };
  let previousProcessCpu = new Map();
  let researchRateCache = { at: 0, signature: '', value: null };
  // E2-05 measured-throughput probe: incremental events consumer, per-unit
  // by construction. State persists so a worker restart keeps the window.
  const readThroughputTail = createTail(eventsFile, path.join(auditDir, 'throughput-tail-cursor.json'));
  const throughputStateFile = path.join(auditDir, 'throughput-probe-state.json');
  let throughputState = readJson(throughputStateFile, null) || createThroughputState();
  let throughputSavedAt = 0;
  let running = false;

  async function refresh() {
    if (running) return;
    running = true;
    try {
      const metrics = { ...state.metrics, at: Date.now() };
      const mirrorSignature = signature(mirrorFile);
      if (mirrorSignature !== state.signatures.localities) {
        state.signatures.localities = mirrorSignature;
        const raw = readFileSync(mirrorFile, 'utf8');
        const rows = JSON.parse(raw).rows || [];
        // Retain only the fields the review read-model needs. The full mirror
        // object graph is large; caching this slim shape avoids re-parsing it
        // every second without keeping the heavyweight entity rows alive.
        state.localityRows = rows.map((loc) => ({
          id: loc.id, name: loc.name, state: loc.state, county_name: loc.county_name, parent_county_name: loc.parent_county_name,
          jurisdiction_type: loc.jurisdiction_type, duplicate_of: loc.duplicate_of, jurisdiction_profile_id: loc.jurisdiction_profile_id,
          offices: (Array.isArray(loc.offices) ? loc.offices : []).map((o) => ({
            id: o.id, name: o.name, authority_roles: o.authority_roles, authority_verification_status: o.authority_verification_status,
            contact_phone: o.contact_phone, contact_email: o.contact_email, address: o.address, website_url: o.website_url,
            permitting_url: o.permitting_url, unproven_roles: o.unproven_roles, auto_verification_gaps: o.auto_verification_gaps,
          })),
        }));
        const counts = computeLocalityMetrics(rows);
        metrics.coverageCounts = counts.counts;
        metrics.mirrorVerification = counts.verification;
        metrics.auditCoverage = { ...metrics.auditCoverage, total: counts.auditTotal };
      }
      const auditStateDir = path.join(auditDir, 'audit-state');
      const auditStateSignature = signature(auditStateDir);
      if (auditStateSignature !== state.signatures.auditState) {
        state.signatures.auditState = auditStateSignature;
        metrics.auditCoverage = { ...metrics.auditCoverage, done: (() => { try { return readdirSync(auditStateDir).length; } catch { return 0; } })(), at: Date.now() };
      }
      for (const [key, file] of Object.entries(cacheFiles)) {
        const fileSignature = signature(file);
        if (fileSignature !== state.signatures[key]) {
          state.signatures[key] = fileSignature;
          const fallback = key === 'modelCache' ? { families: [] } : null;
          metrics[key] = readJson(file, fallback);
        }
      }
      // Jurisdiction-completion rate: snapshot the all-verified count so the
      // dashboard can show completions per hour, not just a static total.
      // Positive steps only — the count also drops when seeding adds offices
      // to a previously-complete jurisdiction, which is not lost work.
      if (metrics.verificationProgress?.jurisdictions) {
        try {
          const histFile = path.join(auditDir, 'jurisdiction-verified-history.json');
          const hist = readJson(histFile, { snapshots: [] }) || { snapshots: [] };
          const count = Number(metrics.verificationProgress.jurisdictions.all_verified) || 0;
          const nowMs = Date.now();
          const snaps = Array.isArray(hist.snapshots) ? hist.snapshots : [];
          if (!snaps.length || nowMs - snaps[snaps.length - 1].at >= 60000) {
            snaps.push({ at: nowMs, count });
            writeFileSync(histFile, JSON.stringify({ snapshots: snaps.slice(-200) }));
          }
          const inWindow = snaps.filter((s) => nowMs - s.at <= 3600000);
          let gained = 0;
          for (let i = 1; i < inWindow.length; i++) gained += Math.max(0, inWindow[i].count - inWindow[i - 1].count);
          const spanMs = inWindow.length > 1 ? inWindow[inWindow.length - 1].at - inWindow[0].at : 0;
          const perHour = spanMs > 5 * 60000 ? gained / (spanMs / 3600000) : 0;
          metrics.verificationProgress.jurisdiction_completions = { per_hour: Math.round(perHour * 10) / 10, gained_last_hour: gained, at: new Date(nowMs).toISOString() };
        } catch {}
      }
      const heartbeatFiles = new Set([...workerNames, ...readdirSync(heartbeatDir).filter((name) => /^(?:ai-(?:auditor|extractor)-s\d+|authority-verifier-\d+|local-res-\d+)\.json$/.test(name)).map((name) => name.slice(0, -5))]);
      const heartbeats = {};
      const sessionHeartbeats = [];
      for (const name of heartbeatFiles) {
        const file = path.join(heartbeatDir, `${name}.json`);
        const fileSignature = signature(file);
        const key = `heartbeat:${name}`;
        if (fileSignature !== state.signatures[key]) {
          state.signatures[key] = fileSignature;
          state.metrics[key] = readJson(file, null);
        }
        const value = state.metrics[key] || null;
        if (name.startsWith('ai-auditor-s')) sessionHeartbeats.push({ type: 'audit', value });
        else if (name.startsWith('ai-extractor-s')) sessionHeartbeats.push({ type: 'extract', value });
        else heartbeats[name] = value;
      }
      metrics.heartbeats = heartbeats;
      metrics.sessionHeartbeats = sessionHeartbeats.map(({ type, value }) => ({ ...value, session_type: type })).filter((value) => value && value.session_type);
      metrics.tailEvents = parseEventTail(eventsFile);
      const modelMismatches = readTail(eventsFile, 1024 * 1024).split('\n').flatMap((line) => {
        try { const event = JSON.parse(line); return event.stage === 'devin_model_mismatch' ? [event] : []; } catch { return []; }
      });
      metrics.modelMismatch = modelMismatches.at(-1) || null;

      const revertsFile = path.join(auditDir, 'ai-audit-reverts.jsonl');
      const revertSignature = signature(revertsFile);
      if (revertSignature !== state.signatures.reverts) {
        state.signatures.reverts = revertSignature;
        metrics.aiAuditReverts = readTail(revertsFile, 1024 * 1024).split('\n').filter(Boolean).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } }).slice(-50);
      }
      const doneFile = path.join(auditDir, 'research-boost-done.jsonl');
      const boostFile = path.join(auditDir, 'research-boost.jsonl');
      const boostSignature = `${signature(doneFile)}:${signature(boostFile)}`;
      if (boostSignature !== state.signatures.boost) {
        state.signatures.boost = boostSignature;
        const done = new Set(readTail(doneFile, 4 * 1024 * 1024).split('\n').filter(Boolean).flatMap((line) => { try { return [JSON.parse(line).bid]; } catch { return []; } }));
        metrics.pendingResearchBoost = readTail(boostFile, 8 * 1024 * 1024).split('\n').filter(Boolean).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } }).filter((item) => item.bid && !done.has(item.bid)).length;
      }


      // Cached user-facing review queue. Assembly happens in this worker
      // thread (never the HTTP event loop) and at most every 15 seconds. The
      // office-state reader itself incrementally scans shard mtimes, so the
      // common case is cheap even with thousands of per-office state files.
      if (!metrics.reviewQueue || Date.now() - state.reviewQueueAt >= 15000) {
        try {
          // Build the profile point lookup once per mirror revision. The JSON
          // fallback in mirrorGet intentionally reads the whole mirror when
          // SQLite is locked; doing that once per failed-review row can mean
          // reparsing tens of gigabytes and starving every other metric.
          const profileFiles = ['profiles-oh.slim', 'profiles-ky.slim'].map((name) => path.join(auditDir, 'mirrors', `${name}.json`));
          const signature = profileFiles.map((file) => {
            try { const stat = statSync(file); return `${Math.round(stat.mtimeMs)}:${stat.size}`; }
            catch { return 'missing'; }
          }).join('|');
          if (signature !== state.profileLookup.signature) {
            const byId = new Map();
            for (const name of ['profiles-oh.slim', 'profiles-ky.slim']) {
              for (const row of getMirror(name)?.rows || []) if (row?.id) byId.set(String(row.id), row);
            }
            state.profileLookup = { signature, byId };
          }
          const profileForLocality = (loc) => {
            const id = loc?.jurisdiction_profile_id;
            if (!id) return null;
            const key = String(id);
            const stateName = String(loc.state || '').toUpperCase() === 'KY' ? 'profiles-ky.slim' : 'profiles-oh.slim';
            return state.profileLookup.byId.get(key) || mirrorGet(stateName, id) || mirrorGet(String(loc.state || '').toUpperCase() === 'KY' ? 'profiles-oh.slim' : 'profiles-ky.slim', id);
          };
          metrics.reviewQueue = buildReviewQueue({
            localities: state.localityRows,
            officeState: loadOfficeState().offices || {},
            profileForLocality,
            adjudication: readJson(path.join(auditDir, 'adjudication-state.json'), { offices: {} })?.offices || {},
            limit: 500,
          });
          const eventRows = readTail(eventsFile, 2 * 1024 * 1024).split('\n').filter(Boolean).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
          metrics.activitySummary = computeActivitySummary(eventRows, { verification: metrics.verificationProgress });
          state.reviewQueueAt = Date.now();
        } catch (error) {
          metrics.reviewQueue = { ...(metrics.reviewQueue || {}), at: new Date().toISOString(), error: String(error?.message || error), items: metrics.reviewQueue?.items || [], total: metrics.reviewQueue?.total || 0 };
        }
      }

      // Local-only demand probes. The controller uses these as scaling signals;
      // they are advisory depths, never correctness inputs. Outbox counting is
      // forced into the bounded sampled path so even a multi-GB FIFO costs two
      // small reads rather than a full scan every second.
      const extractQueue = countUnitQueue(path.join(auditDir, 'extract-queue'));
      const auditQueue = countUnitQueue(path.join(auditDir, 'audit-queue'));
      const targets = metrics.targets || {};
      const researchClaimable = Math.max(0, (Number(targets.gap) || 0) + (Number(targets.queue) || 0) + Math.min(Number(targets.fulfill) || 0, 4) + (Number(targets.audit_boost) || 0));
      const verification = metrics.verificationProgress || null;
      const mirrorVerification = metrics.mirrorVerification || null;
      // Raw locality statuses include adjudicated and exhausted offices. The
      // verifier ledger classifies those; use the mirror only for bootstrap.
      const ledgerAge = Date.now() - Date.parse(verification?.at);
      const useLedger = verification?.offices && ledgerAge >= 0 && ledgerAge < 30 * 60e3;
      const offices = (useLedger ? verification.offices : mirrorVerification) || verification?.offices || {};
      const outbox = countJsonlLines(path.join(auditDir, 'outbox.jsonl'), { exactBytes: 0 });
      const outcomesFile = path.join(auditDir, 'research-outcomes.jsonl');
      const outcomesSignature = signature(outcomesFile);
      if (!researchRateCache.value || (outcomesSignature !== researchRateCache.signature && Date.now() - researchRateCache.at >= 30000)) {
        const outcomesText = readTail(outcomesFile, 4 * 1024 * 1024);
        researchRateCache = { at: Date.now(), signature: outcomesSignature, value: { ...jsonlRatePerHour(outcomesText), yield_last_hour: researchYieldForLastHour(outcomesText) } };
      }
      metrics.pipelineDemand = {
        at: new Date().toISOString(),
        research_claimable: researchClaimable,
        research_targets_at: targets.at ? new Date(targets.at).toISOString() : null,
        research_detail: {
          gap: Number(targets.gap) || 0,
          queue: Number(targets.queue) || 0,
          fulfill: Number(targets.fulfill) || 0,
          audit_boost: Number(targets.audit_boost) || 0,
          cooling: Number(targets.cooling) || 0,
          exhausted: Number(targets.exhausted) || 0,
        },
        research_outcomes_per_hour: researchRateCache.value?.per_hour ?? null,
        research_outcomes_window_ms: researchRateCache.value?.window_ms ?? null,
        research_evidence_last_hour: Number(researchRateCache.value?.yield_last_hour?.hits) || 0,
        research_outcomes_last_hour: Number(researchRateCache.value?.yield_last_hour?.total) || 0,
        verify_backlog: (Number(offices.needs_verification) || 0) + (Number(offices.needs_recheck) || 0),
        verify_needs_verification: Number(offices.needs_verification) || 0,
        verify_needs_recheck: Number(offices.needs_recheck) || 0,
        verify_needs_review: Number(offices.needs_review) || 0,
        verification_ledger_at: verification?.at || null,
        verification_probe_source: !useLedger && mirrorVerification ? 'mirror' : 'ledger',
        verification_promotions_per_hour: Number(verification?.promotions?.last_hour) || 0,
        extract_queue: extractQueue.depth,
        extract_claimed: extractQueue.claimed,
        audit_queue: auditQueue.depth,
        audit_claimed: auditQueue.claimed,
        audit_lane_queue: auditQueue.lanes.audit || 0,
        judge_queue: auditQueue.lanes.judge || 0,
        adjudicate_queue: auditQueue.lanes.adjudicate || 0,
        other_audit_queue: auditQueue.lanes.other || 0,
        audit_unaudited: Math.max(0, (Number(metrics.auditCoverage?.total) || 0) - (Number(metrics.auditCoverage?.done) || 0)),
        audit_coverage: metrics.auditCoverage || { done: 0, total: 0 },
        outbox_depth: outbox.count,
        outbox_depth_estimated: Boolean(outbox.estimated),
        outbox_bytes: outbox.bytes,
        seed_trigger_backlog: countFiles(path.join(auditDir, 'triggers', 'seed')),
        verify_trigger_backlog: countFiles(path.join(auditDir, 'triggers', 'verify')),
        pending_research_boost: metrics.pendingResearchBoost || 0,
      };
      if (workerData.sampleRss !== false) {
        try {
          const processTable = await readProcessTable();
          const processSnapshot = buildProcessSnapshot(processTable, {
            controllerPid: controllerPid || process.pid,
            heartbeats,
            previousCpu: previousProcessCpu,
            now: Date.now(),
            cpuCount: os.cpus().length,
          });
          previousProcessCpu = processSnapshot.nextCpu;
          metrics.processes = processSnapshot.rows;
          metrics.processTotals = processSnapshot.totals;
          metrics.processesAt = Date.now();
          metrics.rssByPid = processTable.flatMap((row) => {
            const pid = Number(row.ProcessId);
            const name = String(row.Name || '').toLowerCase();
            const bytes = Number(row.WorkingSetSize) || 0;
            if (name === 'devin.exe') return [[-pid, bytes]];
            if (name === 'node.exe' || name === 'ccs permit worker.exe') return [[pid, bytes]];
            return [];
          });
        } catch (error) {
          metrics.processError = String(error?.message || error);
        }
      }
      metrics.at = Date.now();
      state.metrics = metrics;
      try {
        for (const e of readThroughputTail()) reduceThroughputEvent(throughputState, e);
        const nowMs = Date.now();
        pruneThroughputState(throughputState, nowMs);
        metrics.throughputMeasured = measureThroughput(throughputState, {
          now: nowMs,
          defaults: Object.fromEntries(Object.entries(SCALE_TYPES).map(([k, v]) => [k, v.throughputPerHour])),
        });
        if (nowMs - throughputSavedAt > 30000) {
          throughputSavedAt = nowMs;
          writeFileSync(throughputStateFile, JSON.stringify(throughputState));
        }
      } catch {}
      parentPort.postMessage(metrics);
    } catch (error) {
      parentPort.postMessage({ ...state.metrics, at: Date.now(), error: String(error?.message || error) });
    } finally {
      running = false;
    }
  }

  void refresh();
  setInterval(refresh, 1000);
}
