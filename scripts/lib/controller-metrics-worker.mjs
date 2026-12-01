import { execFile as execFileCb } from 'node:child_process';
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { promisify } from 'node:util';
import { buildProcessSnapshot } from './process-snapshot.mjs';

const execFile = promisify(execFileCb);

export function computeLocalityMetrics(rows) {
  const counts = {};
  let auditTotal = 0;
  for (const row of rows || []) {
    if (row.duplicate_of || /paper — no permitting authority/.test(row.name || '')) continue;
    auditTotal++;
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
  return { counts, auditTotal };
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
  const state = { signatures: {}, refreshAt: 0, metrics: { at: 0, coverageCounts: {}, auditCoverage: { done: 0, total: 0 }, heartbeats: {}, sessionHeartbeats: [], rssByPid: [], processes: [], processTotals: {}, processesAt: 0, tailEvents: [], aiAuditReverts: [], pendingResearchBoost: 0 } };
  let previousProcessCpu = new Map();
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
        const counts = computeLocalityMetrics(rows);
        metrics.coverageCounts = counts.counts;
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
      const heartbeatFiles = new Set([...workerNames, ...readdirSync(heartbeatDir).filter((name) => /^ai-(?:auditor|extractor)-s\d+\.json$/.test(name)).map((name) => name.slice(0, -5))]);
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
