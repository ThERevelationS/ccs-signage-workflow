// devin-llm.mjs — Devin headless extraction bridge via `devin.exe acp`.
//
// The bundled CLI's REPL path (-p/models/auth status) rejects its own stored
// windsurf credential — a build bug. The ACP path is what the IDE itself uses:
// credentials arrive from the ACP host via `authenticate` (methodId
// 'windsurf-api-key', meta {api_key, api_server_url}). This module is a
// minimal ACP host: one persistent `devin.exe acp` process per slot (local
// agent — never --cloud), session/new once, session/prompt per batch.
//
// File-queue protocol (unchanged for callers):
//   caller  → .audit-work/extract-queue/<unitId>.json  {id, prompt, schema}
//   wrapper → ACP prompt with ≤BATCH units inline (ask mode — text only)
//   wrapper → .audit-work/extract-out/<unitId>.json    (bare JSON object)
//
// Concurrency: ≤MAX_SESSIONS persistent ACP processes per process-pool.
// Per-batch watchdog kills the session (process stays) — units never lost.
import { EVENTS_PATH } from './events-path.mjs';
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { readControl, CONTROL_FILE } from './server-control.mjs';
import { modelVariant, resolveConfigModel } from './model-variant.mjs';
import { upgradeExtractUnit } from './extract-unit.mjs';

const DEVIN_EXE = process.env.DEVIN_EXE || 'C:/Users/BrettHeinlein/AppData/Local/Programs/Devin/resources/app/extensions/windsurf/devin/bin/devin.exe';
const CREDS = 'C:/Users/BrettHeinlein/AppData/Roaming/devin/credentials.toml';
const REPO = 'C:/Users/BrettHeinlein/Documents/DevinProjects/ccs-signage-workflow-clean';
const DIR = '.audit-work';
// Per-consumer queues — each worker owns its own <name>-queue/<name>-out so
// two drainers can never steal each other's units.
const QUEUE_NAME = process.env.DEVIN_LLM_QUEUE || 'extract';
const QUEUE = `${DIR}/${QUEUE_NAME}-queue`;
const OUT = `${DIR}/${QUEUE_NAME}-out`;
const DEFAULT_MODEL = 'swe-2-flash-medium';
const modelMismatchUntil = new Map();
const MAX_SESSIONS = Number(process.env.DEVIN_LLM_SESSIONS || 2);
const BATCH = Number(process.env.DEVIN_LLM_BATCH || 10);
const SESSION_MS = 15 * 60 * 1000;
const ARCHIVE = `${DIR}/devin-llm-archive`;
// Fleet sessions live in their own store so they never show in Devin Desktop's session list.
const FLEET_SESSIONS_DIR = process.env.CCS_FLEET_SESSIONS_DIR || 'D:/devin-tmp/fleet-acp/sessions';
for (const d of [QUEUE, OUT, ARCHIVE, FLEET_SESSIONS_DIR]) { try { mkdirSync(d, { recursive: true }); } catch {} }

// Session archive — every completed unit appends to a per-session jsonl so a
// finished/crashed session leaves a durable record of what it did, prompts
// and outputs intact. Files live at .audit-work/devin-llm-archive/<id>.jsonl.
function archiveUnit(sessionId, rec) {
  if (!sessionId) return;
  try { appendFileSync(join(ARCHIVE, `${String(sessionId).replace(/[^a-zA-Z0-9_-]/g, '_')}.jsonl`), JSON.stringify({ t: Date.now(), ...rec }) + '\n'); } catch {}
}

const evFd = openSync(process.env.DEVIN_LLM_EVENTS_PATH || EVENTS_PATH, 'a');
const emit = (e) => { try { writeFileSync(evFd, JSON.stringify({ t: Date.now(), worker: 'devin-llm', ...e }) + '\n', { flag: 'a' }); } catch {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function requestedModel() {
  let configured = null;
  try { configured = JSON.parse(readFileSync(CONTROL_FILE, 'utf8')).ai_model; } catch {}
  return String(configured || process.env.DEVIN_LLM_MODEL || readControl(CONTROL_FILE).ai_model || DEFAULT_MODEL);
}

// Finished fleet sessions are deleted from the fleet store — they're scratch, the archive keeps the record.
function removeFleetSession(sessionId, env) {
  if (!sessionId) return;
  try {
    const rm = spawn(DEVIN_EXE, ['rm', '--force', '--process-model', 'in-process', String(sessionId)], { cwd: REPO, windowsHide: true, env, stdio: 'ignore' });
    rm.on('error', () => {});
    rm.on('close', (code) => emit({ stage: 'devin_session_removed', ok: code === 0, detail: `acp session ${sessionId} ${code === 0 ? 'deleted' : `delete exited ${code}`}` }));
  } catch {}
}

let authState = 'unknown';

function readCreds() {
  try {
    const t = readFileSync(CREDS, 'utf8');
    const key = (t.match(/windsurf_api_key\s*=\s*"([^"]+)"/) || [])[1];
    const url = (t.match(/api_server_url\s*=\s*"([^"]+)"/) || [])[1] || 'https://server.codeium.com';
    return key ? { api_key: key, api_server_url: url } : null;
  } catch { return null; }
}

// ── queue primitives ──────────────────────────────────────────────────────
export function enqueueUnit(unit) {
  const id = String(unit.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 90);
  if (!id) throw new Error('devin-llm unit needs an id');
  const path = join(QUEUE, `${id}.json`);
  if (existsSync(join(OUT, `${id}.json`))) return { id, already: true };
  writeFileSync(path, JSON.stringify({ id, prompt: unit.prompt, instructions: unit.instructions || null, data: unit.data ?? null, schema: unit.schema, kind: unit.kind || 'generic', meta: unit.meta || null }));
  return { id, queued: true };
}

export function outputFor(id) {
  const p = join(OUT, `${id}.json`);
  if (!existsSync(p)) return null;
  try {
    const raw = readFileSync(p, 'utf8').trim();
    const json = JSON.parse(raw.replace(/^```(?:json)?\s*|```\s*$/g, '').trim());
    // Wrapped files carry the consumed unit's meta alongside the output.
    if (json && typeof json === 'object' && 'output' in json && ('__meta' in json || '__model' in json)) {
      return { id, output: json.output, meta: json.__meta, model: json.__model || null, model_name: json.__model_name || null };
    }
    return { id, output: json };
  } catch { return { id, output: null, malformed: true }; }
}

export function clearUnit(id) {
  for (const p of [join(QUEUE, `${id}.json`), join(OUT, `${id}.json`)]) { try { unlinkSync(p); } catch {} }
}

export function queueDepth() {
  try { return readdirSync(QUEUE).filter((f) => f.endsWith('.json')).length; } catch { return 0; }
}

// ── persistent ACP session ────────────────────────────────────────────────
// One devin.exe acp process; MCP-server boot cost paid once. Each batch is a
// session/prompt call. On any transport failure the process is respawned.
// Session spawn pacing — the ACP host throttles bursts (eight simultaneous
// `devin.exe acp` launches get "agent is shutting down" on session/new).
// One fresh session every few seconds; the loser's units just re-queue.
let lastSpawnAt = 0;
// Selection-time reservation too: runBatch awaits its auth probe before it can
// reach ensure(), so lastSpawnAt alone still let a cold drain claim every pool
// slot in one microtask wave. The reservation spaces those claims; ensure()
// remains the authoritative actual-spawn gate.
let spawnReservedUntil = 0;
const SPAWN_GAP_MS = 8000;

class AcpWorker {
  constructor({ retainSession = false } = {}) { this.retainSession = retainSession; this.child = null; this.buf = ''; this.rpcId = 0; this.pending = new Map(); this.reply = ''; this.busy = false; this.model = null; this.resolvedModel = null; this.model_name = null; }

  async ensure() {
    const requested = requestedModel();
    if (this.child && !this.child.killed && this.model === requested) return true;
    if (this.child && !this.child.killed) {
      const previous = this.child;
      this.child = null;
      this.resolvedModel = null;
      this.model_name = null;
      try { previous.kill('SIGKILL'); } catch {}
    }
    const blockedUntil = modelMismatchUntil.get(requested) || 0;
    if (Date.now() < blockedUntil) { this.spawnPacedUntil = blockedUntil; return false; }
    if (Date.now() - lastSpawnAt < SPAWN_GAP_MS) { this.spawnPacedUntil = lastSpawnAt + SPAWN_GAP_MS; return false; }
    lastSpawnAt = Date.now();
    spawnReservedUntil = Math.max(spawnReservedUntil, lastSpawnAt + SPAWN_GAP_MS);
    this.model = requested;
    // The acp server treats WINDSURF_EXT_HOST_PID as the parent process it
    // must outlive — an inherited stale pid (an ext host that since exited)
    // makes it cancel every prompt and shut down ~2s in. Point it at the
    // worker's own pid: worker death still reaps the session, and a live
    // worker keeps it alive.
    const env = { ...process.env, CCS_FLEET_ACP: '1', DEVIN_SESSIONS_DIR: FLEET_SESSIONS_DIR, WINDSURF_EXT_HOST_PID: String(process.pid) };
    this.child = spawn(DEVIN_EXE, ['acp', '--model', this.model], { cwd: REPO, windowsHide: true, env });
    // A write to a dead child's stdin fails ASYNC (EPIPE/EOF 'error' event),
    // not as a throw — without a handler it crashes the whole worker.
    this.child.stdin.on('error', () => {});
    this.buf = ''; this.pending = new Map(); this.reply = '';
    const child = this.child;
    child.stdout.on('data', (d) => {
      this.buf += d.toString();
      let nl;
      while ((nl = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, nl).trim(); this.buf = this.buf.slice(nl + 1);
        if (!line.startsWith('{')) continue;
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id != null && this.pending.has(msg.id)) { this.pending.get(msg.id)(msg); this.pending.delete(msg.id); continue; }
        if (msg.method === 'session/update') {
          const u = msg.params?.update;
          this.reply += answerChunk(u);
          continue;
        }
        // host-side requests: auto-allow permission, empty-serve the rest
        if (msg.id != null && msg.method === 'session/request_permission') {
          this.sendRaw({ jsonrpc: '2.0', id: msg.id, result: { outcome: { outcome: 'selected', optionId: 'allow_once' } } });
        } else if (msg.id != null && typeof msg.method === 'string' && !msg.method.startsWith('_')) {
          this.sendRaw({ jsonrpc: '2.0', id: msg.id, result: {} });
        }
      }
    });
    child.stderr.on('data', () => {});
    child.on('error', () => { this.flushAll({ error: { message: 'spawn error' } }); this.child = null; });
    child.on('close', () => { this.flushAll({ error: { message: 'acp closed' } }); this.child = null; if (!this.retainSession) removeFleetSession(child.ccsSessionId, env); });
    try {
      const init = await this.send('initialize', { protocolVersion: 1, clientInfo: { name: 'ccs-extractor', version: '1.0' }, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
      if (init.error) throw new Error(init.error.message);
      const creds = readCreds();
      if (!creds) throw new Error('no_credentials');
      const meta = { api_key: creds.api_key, api_server_url: creds.api_server_url };
      const auth = await this.send('authenticate', { methodId: 'windsurf-api-key', meta, _meta: meta });
      if (auth.error) throw new Error(auth.error.message);
      const sn = await this.send('session/new', { cwd: REPO, mcpServers: [] });
      this.sessionId = sn?.result?.sessionId || sn?.result?.id;
      child.ccsSessionId = this.sessionId;
      if (!this.sessionId) throw new Error(JSON.stringify(sn?.error || 'no sessionId').slice(0, 150));
      const configOptions = Array.isArray(sn?.result?.configOptions) ? sn.result.configOptions : [];
      const modelOption = configOptions.find((option) => option?.id === 'model');
      const selectedModel = modelOption?.currentValue;
      const legacyModel = sn?.result?.model || sn?.result?.modelId || sn?.result?.currentModel
        || (typeof sn?.result?.configOptions?.model === 'string' ? sn.result.configOptions.model : null)
        || sn?.result?.configOptions?.modelId
        || (Array.isArray(sn?.result?.models) ? sn.result.models.find((m) => m.current || m.selected)?.modelId : null)
        || requested;
      const modelResolution = resolveConfigModel({ requested, configOptions, fallbackModel: legacyModel });
      const resolvedModel = modelResolution.resolvedModel || selectedModel || legacyModel;
      const thoughtLevel = modelResolution.thoughtLevel;
      const speed = modelResolution.speed;
      const modelChoices = modelOption?.options || modelOption?.values || [];
      const choiceName = modelChoices.find((option) => option?.value === resolvedModel || option?.id === resolvedModel)?.name
        || sn?.result?.modelName || sn?.result?.model_name || null;
      if (!modelResolution.matches) {
        this.resolvedModel = modelResolution.effectiveModel;
        this.model_name = choiceName;
        modelMismatchUntil.set(requested, Date.now() + 5 * 60 * 1000);
        emit({ stage: 'devin_model_mismatch', ok: false, detail: `requested '${requested}' but session resolved '${modelResolution.effectiveModel}' (thought_level ${thoughtLevel}, speed ${speed})${this.model_name ? ` — ${this.model_name}` : ''}; retrying after 5 minutes` });
        const mismatched = this.child;
        this.child = null;
        this.sessionId = null;
        try { mismatched?.kill('SIGKILL'); } catch {}
        return false;
      }
      this.resolvedModel = modelResolution.effectiveModel;
      const requestedEffort = modelVariant(requested).effort;
      this.model_name = choiceName && resolvedModel !== requested && requestedEffort
        ? (/(?:low|medium|high|xhigh|max)$/i.test(choiceName)
          ? choiceName.replace(/(?:low|medium|high|xhigh|max)$/i, requestedEffort[0].toUpperCase() + requestedEffort.slice(1))
          : `${choiceName} ${requestedEffort[0].toUpperCase()}${requestedEffort.slice(1)}`)
        : choiceName;
      emit({ stage: 'devin_session', ok: true, detail: `acp session ${this.sessionId} — model ${requested}${thoughtLevel ? ` (thought_level ${thoughtLevel})` : ''}` });
      // ask mode: text-only replies — no tool detours during extraction
      await this.send('session/set_mode', { sessionId: this.sessionId, modeId: 'ask' }).catch(() => {});
      return true;
    } catch (e) { try { child.kill('SIGKILL'); } catch {} this.child = null; throw e; }
  }

  flushAll(errMsg) { for (const [, res] of this.pending) res(errMsg); this.pending.clear(); }
  sendRaw(obj) { try { this.child.stdin.write(JSON.stringify(obj) + '\n'); } catch {} }
  send(method, params) {
    return new Promise((res) => {
      const id = ++this.rpcId;
      this.pending.set(id, res);
      this.sendRaw({ jsonrpc: '2.0', id, method, params });
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); res({ error: { message: 'rpc timeout' } }); } }, SESSION_MS);
    });
  }

  async prompt(text) {
    if (!(await this.ensure())) return { ok: false, error: 'no session' };
    this.reply = '';
    const pr = await this.send('session/prompt', { sessionId: this.sessionId, prompt: [{ type: 'text', text }] });
    if (pr.error) { const c = this.child; this.child = null; try { c?.kill('SIGKILL'); } catch {}; return { ok: false, error: pr.error.message, retryable: Boolean(pr.error?.data?.['cognition.ai/retryable']), reply: this.reply }; }
    return { ok: true, reply: this.reply, stopReason: pr?.result?.stopReason, usage: pr?.result?.usage || null };
  }
}

// One isolated prompt, no file-queue claims, retries, or shared session history.
export async function promptOnce(text) {
  const worker = new AcpWorker({ retainSession: true });
  try {
    const result = await worker.prompt(text);
    return { ...result, model: worker.resolvedModel, parsed: extractJson(result.reply) };
  } finally {
    worker.child?.kill();
  }
}

// Session pool grows on demand — the controller's guard scales the target
// (1–20) with memory/commit/CPU gates, exactly like researcher scaling.
// Culling is newest-first; a busy session finishes its batch, then drops.
const workers = [];
const unitOwner = new Map(); // unit id → session index that produced its out file
export const sessionFor = (uid) => unitOwner.get(String(uid));
let sessionTarget = MAX_SESSIONS;
export function setSessionTarget(n) { sessionTarget = Math.max(0, Math.floor(Number(n) || 0)); ensureWorkerPool(); }
export function sessionTargetNow() { return sessionTarget; }
function ensureWorkerPool() {
  while (workers.length < sessionTarget) workers.push(new AcpWorker());
  for (let i = workers.length - 1; i >= sessionTarget; i--) {
    if (workers[i].busy) continue; // let it finish; culled on the next pass
    try { workers[i].child?.kill('SIGKILL'); } catch {}
    workers.splice(i, 1);
  }
}
// Only the queue's sole consumer calls this at startup. A producer importing
// the transport cannot distinguish another process's live claims from orphans.
export function recoverQueueClaims() {
  try {
    for (const f of readdirSync(QUEUE)) {
      const m = f.match(/^(.*\.json)\.claim--?\d+$/);
      if (m) {
        try {
          // A crash/restart can happen after the out file is written but
          // before the claim is deleted. The answer already exists then —
          // discard the orphaned claim instead of re-running the same unit.
          if (existsSync(join(OUT, m[1]))) unlinkSync(join(QUEUE, f));
          else if (existsSync(join(QUEUE, m[1]))) unlinkSync(join(QUEUE, f));
          else renameSync(join(QUEUE, f), join(QUEUE, m[1]));
        } catch {}
      }
    }
  } catch {}
}

function probeAuthState() {
  if (authState !== 'unknown') return authState;
  authState = readCreds() ? 'ok' : 'needed';
  if (authState === 'needed') emit({ stage: 'devin_auth_needed', ok: false, detail: 'credentials.toml missing windsurf key — run devin.exe auth login (browser)' });
  return authState;
}
export async function probeAuth() { return probeAuthState(); }

// When every unit in the batch carries the same hoisted instructions (the
// judge lane: one fixed rulebook, only the per-office data varies), the rules
// are sent ONCE and the units shrink to their data. A full 10-office judge
// batch drops from ~56k chars of mostly-repeated rule text to ~12k — same
// instructions, same per-office data, same output contract, a fraction of
// the input tokens. Mixed or legacy batches fall back to inline prompts.
export const batchPrompt = (units) => {
  const hoistable = units.length > 0
    && units.every((u) => typeof u.instructions === 'string' && u.instructions && u.data != null)
    && units.every((u) => u.instructions === units[0].instructions);
  if (hoistable) {
    const schemaKey = JSON.stringify(units[0].schema || null);
    const sharedSchema = units.every((u) => JSON.stringify(u.schema || null) === schemaKey);
    const slim = units.map((u) => sharedSchema ? { id: u.id, data: u.data } : { id: u.id, data: u.data, schema: u.schema });
    return [
      'You are a batch extraction worker. The SHARED INSTRUCTIONS below apply to EVERY unit in UNITS, each one independently of the others.',
      sharedSchema
        ? 'UNITS is a JSON array; each unit has {id, data}. Apply the SHARED INSTRUCTIONS to that unit\'s own data: where the instructions mention a jurisdiction, an office, or numbered roles, they mean THAT unit\'s data. Every unit\'s output matches the SHARED SCHEMA.'
        : 'UNITS is a JSON array; each unit has {id, data, schema}. Apply the SHARED INSTRUCTIONS to that unit\'s own data: where the instructions mention a jurisdiction, an office, or numbered roles, they mean THAT unit\'s data.',
      'For EACH unit, in order: produce an "output" object that matches its schema.',
      'Respond with ONLY this JSON — no markdown fences, no commentary:',
      '{"results":[{"id":"<unit id>","output":{...}}]}',
      'A unit is "impossible" ONLY when its input data is corrupt, unreadable, or self-contradictory — never because the correct answer is empty, negative, or "not found". An empty result belongs in the schema-shaped output, not the error escape. If a unit is impossible, set its output to {"error":"<reason>"}.',
      'SHARED INSTRUCTIONS:',
      units[0].instructions,
      ...(sharedSchema ? ['SHARED SCHEMA:', schemaKey] : []),
      'UNITS:',
      JSON.stringify(slim),
    ].join('\n');
  }
  // Legacy inline path — slim units to exactly what the wrapper describes.
  // The queue files carry meta for local output processing (extraction meta
  // alone holds full page copies averaging 46k chars per unit); inlining it
  // here multiplied every extraction batch prompt by ~7x for zero benefit —
  // the model only ever needed id/prompt/schema.
  const schemaKey = JSON.stringify(units[0]?.schema || null);
  const sharedSchema = units.length > 0 && units.every((u) => JSON.stringify(u.schema || null) === schemaKey);
  const slim = units.map((u) => ({
    id: u.id,
    prompt: u.prompt || [u.instructions || '', 'DATA:', JSON.stringify(u.data || {})].join('\n'),
    ...(sharedSchema ? {} : { schema: u.schema }),
  }));
  return [
    sharedSchema
      ? 'You are a batch extraction worker. UNITS is a JSON array; each unit has {id, prompt}. Every unit\'s output matches the SHARED SCHEMA below.'
      : 'You are a batch extraction worker. UNITS is a JSON array; each unit has {id, prompt, schema}.',
    'For EACH unit, in order: perform the task described by its "prompt", producing an "output" object that matches its schema.',
    'Respond with ONLY this JSON — no markdown fences, no commentary:',
    '{"results":[{"id":"<unit id>","output":{...}}]}',
    'A unit is "impossible" ONLY when its input data is corrupt, unreadable, or self-contradictory — never because the correct answer is empty, negative, or "not found". An empty result belongs in the schema-shaped output, not the error escape. If a unit is impossible, set its output to {"error":"<reason>"}.',
    ...(sharedSchema ? ['SHARED SCHEMA:', schemaKey] : []),
    'UNITS:',
    JSON.stringify(slim),
  ].join('\n');
};

export function answerChunk(update) {
  // ACP also streams thinking and tool progress. Braces in those updates can
  // hide the final JSON if the streams are concatenated.
  if (update?.sessionUpdate !== 'agent_message_chunk') return '';
  const content = update.content;
  return (Array.isArray(content) ? content : [content]).map((c) => c?.text || c?.content?.text || '').filter(Boolean).join('');
}

function extractJson(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0, str = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (esc) { esc = false; continue; }
    if (c === '\\' && str) { esc = true; continue; }
    if (c === '"') str = !str;
    if (str) continue;
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) { try { return JSON.parse(s.slice(start, i + 1)); } catch { return null; } }
  }
  return null;
}

// Lane priority ordering, exported for ordering tests.
export const queueLaneRank = (f) => f.startsWith('judge-') ? 0 : f.startsWith('audit-') ? 1 : f.startsWith('adjudicate-') ? 2 : 3;
// Lane LABELS. Extraction units are loc-*.json in the extract queue — they
// share rank 3 with miscellaneous work (ordering unchanged) but must emit
// under their own label: the throughput probe attributes extract outcomes by
// the literal lane word in devin_batch_done details, and before this mapping
// every extraction completion read as 'other', starving the extract lane of
// measured throughput. loc- files exist only in the extraction queue.
export const queueLaneName = (f) => f.startsWith('loc-') ? 'extract' : (({ 0: 'judge', 1: 'audit', 2: 'adjudicate' })[queueLaneRank(f)] || 'other');

// Judge/audit capacity is a hard reservation, not merely a sort order. The
// adjudication backlog is effectively infinite; without headroom every SWE
// session can be inside a multi-minute adjudication batch when a promotion
// candidate arrives. Keep one lane free on small pools and two on pools of
// 4+. A one-session pool may still adjudicate (otherwise that lane never
// drains), but larger pools never let adjudication occupy every session.
export function adjudicationReservedSessions(target = sessionTarget) {
  const n = Math.max(0, Math.floor(Number(target) || 0));
  return n >= 4 ? 2 : n >= 2 ? 1 : 0;
}
export function adjudicationSessionCap(target = sessionTarget) {
  const n = Math.max(0, Math.floor(Number(target) || 0));
  return n <= 1 ? n : Math.max(1, n - adjudicationReservedSessions(n));
}
export function busyLaneSessions(lane) {
  return workers.filter((x) => x.busy && x.claimedLane === lane).length;
}
export function adjudicationClaimAllowed(target = sessionTarget) {
  return busyLaneSessions('adjudicate') < adjudicationSessionCap(target);
}

// ── the batch call — one prompt on a persistent session ───────────────────
// Units are claimed by renaming queue files first, so two parallel sessions
// can never read the same unit (per-session claim files). Batches are
// lane-isolated: judge units never wait behind lower-priority unit text in
// the same model response, and multiple judge offices still share one SWE
// round-trip when the lane has depth.
//
// Rate-limit backoff — the single biggest credit lever in the fleet. Live
// measurement showed 77% of batches failing with "Reached free model rate
// limit": every failure burns the full batch input for zero outputs, the
// units re-queue, and dozens of sessions immediately retry — keeping the
// limiter saturated forever. Backing off lets the limiter drain so the next
// attempt succeeds: less credit burned AND more real throughput.
let rateLimitedUntil = 0;
let rateLimitDelay = 30000;
export function rateLimitState() { return { limited_until: rateLimitedUntil || null, delay_ms: rateLimitDelay }; }
function noteRateLimit() {
  const now = Date.now();
  if (now < rateLimitedUntil) rateLimitDelay = Math.min(rateLimitDelay * 2, 10 * 60e3);
  rateLimitedUntil = now + rateLimitDelay;
  emit({ stage: 'devin_rate_limited', ok: false, detail: `rate limit hit — backing off ${Math.round((rateLimitedUntil - now) / 1000)}s before the next batch` });
}
function noteBatchSuccess() { if (rateLimitDelay !== 30000 || rateLimitedUntil) { rateLimitDelay = 30000; rateLimitedUntil = 0; } }
export async function runBatch(w) {
  if (!w) { w = workers.find((x) => !x.busy); if (!w) return { lane: 'busy', spawned: false }; }
  // Mark synchronously, before any async work. Without this the drain loop
  // could select the same worker again and interleave concurrent prompts on
  // one ACP session.
  if (w.busy) return { lane: 'busy', spawned: false };
  w.busy = true;
  try { return await runBatchClaimed(w); }
  finally { w.busy = false; w.currentUnits = null; w.claimedLane = null; }
}

async function runBatchClaimed(w) {
  // Deliberately synchronous: lane choice, file claims, busyLaneSessions() and
  // the adjudication reservation must all be visible before the first await,
  // or the parallel drain loop can over-claim the slow lane in one wave.
  const auth = probeAuthState();
  if (auth !== 'ok') return { lane: 'auth', spawned: false };
  if (Date.now() < rateLimitedUntil) return { lane: 'rate-limited', spawned: false };
  if (!w) { w = workers.find((x) => !x.busy); if (!w) return { lane: 'busy', spawned: false }; }
  const widx = workers.indexOf(w);
  const claimed = [];
  let qfiles = [];
  try { qfiles = readdirSync(QUEUE).filter((f) => f.endsWith('.json')); } catch { return { lane: 'empty', spawned: false }; }
  // Lane priority: promotion judges first (they unblock authority writes),
  // record audits second, needs-review adjudication last. Within a lane the
  // lexical order is stable FIFO enough for these hash-keyed unit names.
  qfiles.sort((a, z) => queueLaneRank(a) - queueLaneRank(z) || a.localeCompare(z));
  const laneRanks = [...new Set(qfiles.map(queueLaneRank))].sort((a, z) => a - z);
  let laneRank = null;
  for (const r of laneRanks) {
    if (r === 2 && !adjudicationClaimAllowed()) continue;
    laneRank = r;
    break;
  }
  if (laneRank == null) { w.spawnPacedUntil = Date.now() + 1000; return { lane: 'adjudicate-capped', capped: true, spawned: false }; }
  // Label from the rank's real representative file so extraction units (loc-,
  // rank 3) emit as 'extract' while judge/audit/adjudicate keep their labels.
  const laneFile = qfiles.find((f) => queueLaneRank(f) === laneRank) || 'other-x';
  const lane = queueLaneName(laneFile);
  // Lane-specific batch sizes: the hoisted instructions/schema amortize across
  // every unit in a batch, so bigger batches cost fewer input tokens per unit.
  // Judge and adjudication verdicts are tiny outputs (~200 chars each) — safe
  // at 20/16 per batch. Extraction outputs are large (multiple roles carrying
  // verbatim quotes each), so that lane keeps the smaller size: a truncated
  // response fails the whole batch and re-queues every unit in it.
  const laneBatch = laneRank === 0
    ? Number(process.env.DEVIN_LLM_BATCH_JUDGE || 20)
    : laneRank === 2
      ? Number(process.env.DEVIN_LLM_BATCH_ADJUDICATE || 16)
      : BATCH;
  for (const f of qfiles) {
    if (claimed.length >= laneBatch) break;
    if (queueLaneRank(f) !== laneRank) continue; // never dilute a fast lane with slower work
    try { renameSync(join(QUEUE, f), join(QUEUE, `${f}.claim-${widx}`)); claimed.push(f); } catch {}
  }
  if (!claimed.length) return { lane: 'empty', spawned: false };
  const unclaim = () => { for (const f of claimed) { try { renameSync(join(QUEUE, `${f}.claim-${widx}`), join(QUEUE, f)); } catch {} } };
  w.busy = true;
  w.claimedLane = lane;
  try {
    const units = [];
    for (const f of claimed) {
      try {
        const queued = JSON.parse(readFileSync(join(QUEUE, `${f}.claim-${widx}`), 'utf8'));
        // Rebuild only the in-memory prompt; failed batches can still retry
        // from the untouched claim, and the answer carries the actual meta.
        const unit = lane === 'extract' ? upgradeExtractUnit(queued) : queued;
        units.push(unit);
        unitOwner.set(String(unit.id), widx);
      } catch {}
    }
    if (!units.length) { unclaim(); return { lane: 'empty', spawned: false }; }
    w.currentUnits = units.map((u) => u.meta?.jurisdiction || u.id);
    w.since = Date.now(); w.reply = '';
    const batchText = batchPrompt(units);
    emit({ stage: 'devin_batch_start', detail: `${units.length} ${lane} units → acp session ${widx} in=${Math.round(batchText.length / 1000)}k` });
    // A session-level failure (auth handshake, retryable server_stopping,
    // transport death) must not kill the worker — the claimed units go back
    // to the queue and a respawned session retries them next batch.
    let r;
    try { r = await w.prompt(batchText); }
    catch (e) { r = { ok: false, error: String(e?.message || e).slice(0, 150), reply: '' }; }
    if (/rate.?limit/i.test(String(r.error || ''))) noteRateLimit();
    else if (r.ok) noteBatchSuccess();
    const parsed = extractJson(r.reply);
    let produced = 0;
    const seenIds = new Set();
    if (Array.isArray(parsed?.results)) {
      for (const res of parsed.results) {
        const uid = String(res?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 90);
        if (!uid || seenIds.has(uid) || res?.output == null) continue;
        // The queue file is consumed at claim time, so the unit's meta rides
        // inside the out file — consumers read it back via outputFor().meta.
        const unit = units.find((u) => String(u.id) === uid);
        if (!unit) continue; // lane-isolated batches must never materialize outputs for unclaimed work
        const file = { __meta: unit?.meta || null, __model: w.resolvedModel, __model_name: w.model_name, output: res.output };
        try { writeFileSync(join(OUT, `${uid}.json`), JSON.stringify(file)); produced += 1; seenIds.add(uid); } catch {}
        archiveUnit(w.sessionId, { unit: uid, kind: 'output', output: res.output });
      }
    }
    // Archive the units that produced nothing — a session that failed or
    // short-circuited still leaves a record of what it attempted and why.
    for (const u of units) if (!seenIds.has(u.id)) archiveUnit(w.sessionId, { unit: u.id, kind: 'missed', error: r.error ? String(r.error).slice(0, 120) : 'no output in batch' });
    archiveUnit(w.sessionId, { kind: 'batch_done', units: units.length, produced, ok: r.ok, error: r.error ? String(r.error).slice(0, 120) : null });
    // Produced units leave the queue (their out file is the answer); misses
    // are unclaimed back so a later batch retries them.
    for (const u of units) {
      const f = `${String(u.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 90)}.json`;
      if (seenIds.has(f.slice(0, -5))) { try { unlinkSync(join(QUEUE, `${f}.claim-${widx}`)); } catch {} }
      else { try { renameSync(join(QUEUE, `${f}.claim-${widx}`), join(QUEUE, f)); } catch {} }
    }
    emit({ stage: 'devin_batch_done', ok: r.ok && produced > 0, detail: `s${widx} ${lane} sid=${String(w.sessionId || '?').slice(-8)} in=${Math.round(batchText.length / 1000)}k ${r.error ? `err:${String(r.error).slice(0, 70)}` : r.stopReason || 'done'} — ${produced}/${units.length} outputs` });
    return { lane: 'devin', claimedLane: lane, spawned: true, ok: r.ok, sent: units.length, produced, error: r.error, session: widx };
  } finally { w.busy = false; w.currentUnits = null; w.claimedLane = null; }
}

export function acpInfo() {
  const w = workers.find((x) => x.resolvedModel) || workers[0];
  return {
    queue: QUEUE_NAME, sessions: workers.length, target: sessionTarget, model: w?.resolvedModel || null, model_name: w?.model_name || null,
    busy: workers.filter((x) => x.busy).length, alive: workers.filter((x) => x.child && !x.child.killed).length,
    // Per-session rows for the dashboard's live panel.
    detail: workers.map((x, i) => ({
      i, busy: x.busy, alive: Boolean(x.child && !x.child.killed),
      units: x.currentUnits || [], since: x.since || null,
      partial: x.busy ? String(x.reply || '').slice(-300) : null,
      model: x.resolvedModel || null, model_name: x.model_name || null,
    })),
  };
}

// Parallel drain — every free session works its own claimed batch at once.
// refreshTarget re-reads the controller's session-target file each loop pass:
// with a deep queue a drain can run for most of an hour, and without this both
// demand-driven growth AND memory-pressure culls would wait for the whole
// drain before actuating — the cull path especially cannot tolerate that lag.
export async function drainQueue({ maxBatches = 8, sleepMs = 3000, refreshTarget = null } = {}) {
  ensureWorkerPool();
  let batches = 0, produced = 0, sent = 0;
  let stopLaunching = false, lane = 'devin';
  const running = new Set();
  const launch = async () => {
    const now = Date.now();
    // Never claim a batch for a worker whose process is not even allowed to
    // spawn yet. The old selector only looked at the worker's own paced stamp;
    // on a cold pool every worker was selected at once, seven workers claimed
    // batches, six immediately failed "no session", and the transient empty
    // queue then stalled the drain behind the first long batch.
    const hasSession = (x) => x.child && !x.child.killed;
    const spawnGate = Math.max(lastSpawnAt + SPAWN_GAP_MS, spawnReservedUntil);
    const ready = (x) => !x.busy && (hasSession(x) || (!(x.spawnPacedUntil > now) && now >= spawnGate));
    const w = workers.find(ready);
    if (!w) { // all free workers are spawn-paced — wait out the gap
      const waits = workers.filter((x) => !x.busy && !x.child)
        .map((x) => Math.max(x.spawnPacedUntil || 0, spawnGate) - now)
        .filter((ms) => ms > 0);
      const wait = waits.length ? Math.min(...waits) : NaN;
      if (Number.isFinite(wait)) { await sleep(Math.min(wait + 200, SPAWN_GAP_MS + 200)); return launch(); }
      return false;
    }
    if (!hasSession(w)) spawnReservedUntil = Math.max(spawnReservedUntil, now + SPAWN_GAP_MS);
    const p = runBatch(w).then((r) => {
      if (r.lane === 'devin') { batches += 1; produced += r.produced || 0; sent += r.sent || 0; }
      else stopLaunching = true; // no claimable work for this slot; finish the current wave
      return r;
    }).catch((e) => { stopLaunching = true; return { lane: 'devin', ok: false, error: String(e?.message || e) }; })
      .finally(() => running.delete(p));
    running.add(p);
    return true;
  };
  while (batches < maxBatches) {
    if (refreshTarget) { try { refreshTarget(); } catch {} }
    if (stopLaunching || Date.now() < rateLimitedUntil) break;
    if (batches + running.size >= maxBatches) { await Promise.race(running); continue; }
    if (queueDepth() === 0) {
      // A parallel wave can transiently claim every visible unit. Failed
      // spawn-paced workers unclaim theirs almost immediately, so treating
      // that moment as an empty queue ends the drain after the first long
      // batch and serialises the whole pool. Wait for any in-flight claim to
      // resolve, then re-check; only a truly empty idle queue ends the loop.
      if (running.size) { await Promise.race(running); continue; }
      break;
    }
    const auth = await probeAuth();
    if (auth !== 'ok') { lane = 'auth'; break; }
    if (await launch()) continue;
    if (running.size) { await Promise.race(running); continue; }
    break;
  }
  if (running.size) await Promise.all([...running]);
  return { lane, batches, produced, sent };
}
