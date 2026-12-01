#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] ?? fallback : fallback;
};
const minutes = Number(option('--minutes', '10'));
const outFile = option('--out');
const apiBase = option('--api', 'http://127.0.0.1:4175').replace(/\/+$/, '');
const intervalMs = 5000;

if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('--minutes must be a positive number');
if (!outFile) throw new Error('--out is required');

async function readJson(route) {
  const response = await fetch(`${apiBase}${route}`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`${route} returned HTTP ${response.status}`);
  return response.json();
}

function emptyMetrics() {
  return { process_count: 0, working_set_bytes: 0, private_bytes: 0, cpu_percent: 0 };
}

function addRow(target, row) {
  target.process_count += 1;
  target.working_set_bytes += Number(row.working_set_bytes) || 0;
  target.private_bytes += Number(row.private_bytes) || 0;
  target.cpu_percent += Number(row.cpu_percent) || 0;
}

function findOwner(row, processByPid, workerByPid) {
  let current = row;
  const seen = new Set();
  while (current && !seen.has(Number(current.pid))) {
    const pid = Number(current.pid);
    seen.add(pid);
    const worker = workerByPid.get(pid);
    if (worker) return worker;
    current = processByPid.get(Number(current.parent_pid));
  }
  return null;
}

function describeSnapshot(processResponse, status) {
  const rows = Array.isArray(processResponse.processes) ? processResponse.processes : [];
  const workers = Array.isArray(status.workers) ? status.workers : [];
  const workerByPid = new Map(workers.filter((worker) => worker.alive && worker.pid).map((worker) => [Number(worker.pid), worker]));
  const processByPid = new Map(rows.map((row) => [Number(row.pid), row]));
  const workerTotals = new Map();
  const groupTotals = new Map();
  for (const worker of workers) if (!groupTotals.has(worker.group || 'other')) groupTotals.set(worker.group || 'other', emptyMetrics());
  const infrastructure = emptyMetrics();
  const infrastructureImages = new Set();

  for (const row of rows) {
    const owner = findOwner(row, processByPid, workerByPid);
    if (owner) {
      const worker = workerTotals.get(owner.name) || { group: owner.group || 'other', metrics: emptyMetrics(), pids: new Set() };
      addRow(worker.metrics, row);
      worker.pids.add(Number(row.pid));
      workerTotals.set(owner.name, worker);
      const group = owner.group || 'other';
      if (!groupTotals.has(group)) groupTotals.set(group, emptyMetrics());
      addRow(groupTotals.get(group), row);
    } else {
      addRow(infrastructure, row);
      infrastructureImages.add(row.name || row.image || 'unknown');
      if (!groupTotals.has('infrastructure')) groupTotals.set('infrastructure', emptyMetrics());
      addRow(groupTotals.get('infrastructure'), row);
    }
  }

  return {
    workers: Object.fromEntries([...workerTotals].map(([name, value]) => [name, {
      group: value.group,
      pids: [...value.pids].sort((a, b) => a - b),
      ...value.metrics,
    }])),
    groups: Object.fromEntries(groupTotals),
    infrastructure: { ...infrastructure, images: [...infrastructureImages].sort() },
    fleet: {
      process_count: Number(processResponse.totals?.process_count) || rows.length,
      working_set_bytes: Number(processResponse.totals?.working_set_bytes) || 0,
      private_bytes: Number(processResponse.totals?.private_bytes) || 0,
      cpu_percent: Number(processResponse.totals?.cpu_percent) || 0,
    },
    processAgeMs: processResponse.processes_age_ms,
    promotionsPerHour: Number(status.verification_progress?.promotions?.last_hour) || 0,
    researcherAdmission: {
      memory_allows: Number(status.guard?.researchers?.memory_allows) || 0,
      allowed: Number(status.guard?.researchers?.allowed) || 0,
      active: workers.filter((worker) => worker.alive && /^local-res-\d+$/.test(worker.name)).length,
    },
  };
}

function stats(values) {
  if (!values.length) return { min: 0, avg: 0, max: 0, samples: 0 };
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    min: Math.min(...values),
    avg: total / values.length,
    max: Math.max(...values),
    samples: values.length,
  };
}

function metricStats(snapshots, selector, { activeOnly = false } = {}) {
  const keys = ['process_count', 'working_set_bytes', 'private_bytes', 'cpu_percent'];
  const out = {};
  for (const key of keys) {
    const values = snapshots.map((snapshot) => selector(snapshot)).filter((value) => value && (!activeOnly || value.process_count > 0)).map((value) => Number(value[key]) || 0);
    out[key] = stats(values);
  }
  out.working_set_mb = mapStats(out.working_set_bytes, (value) => value / 1048576);
  out.private_mb = mapStats(out.private_bytes, (value) => value / 1048576);
  return out;
}

function mapStats(value, transform) {
  return { min: transform(value.min), avg: transform(value.avg), max: transform(value.max), samples: value.samples };
}

const startedAt = Date.now();
const durationMs = minutes * 60 * 1000;
const sampleCountExpected = Math.floor(durationMs / intervalMs) + 1;
const samples = [];
const errors = [];
const workerNames = new Set();
const groupNames = new Set();

for (let index = 0; index < sampleCountExpected; index++) {
  const scheduledAt = startedAt + index * intervalMs;
  const delay = scheduledAt - Date.now();
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  const sampledAt = Date.now();
  try {
    const [processResponse, status] = await Promise.all([readJson('/processes'), readJson('/status')]);
    const snapshot = describeSnapshot(processResponse, status);
    for (const name of Object.keys(snapshot.workers)) workerNames.add(name);
    for (const name of Object.keys(snapshot.groups)) groupNames.add(name);
    samples.push({
      at: new Date(sampledAt).toISOString(),
      processes_age_ms: snapshot.processAgeMs,
      fleet: snapshot.fleet,
      groups: snapshot.groups,
      infrastructure: snapshot.infrastructure,
      promotions_per_hour: snapshot.promotionsPerHour,
      researcher_admission: snapshot.researcherAdmission,
      worker_sample: snapshot.workers,
    });
    if ((index + 1) % 12 === 0 || index + 1 === sampleCountExpected) {
      console.log(`[fleet-profile] ${index + 1}/${sampleCountExpected} samples`);
    }
  } catch (error) {
    const entry = { at: new Date(sampledAt).toISOString(), error: String(error?.message || error) };
    errors.push(entry);
    samples.push({ ...entry, missing: true });
    console.warn(`[fleet-profile] sample ${index + 1} failed: ${entry.error}`);
  }
}

const finishedAt = Date.now();
if (!samples.some((sample) => !sample.missing)) throw new Error('No profile samples were collected');

const successful = samples.filter((sample) => !sample.missing);
const report = {
  schema_version: 1,
  source: `${apiBase}/processes and ${apiBase}/status`,
  interval_ms: intervalMs,
  requested_minutes: minutes,
  started_at: new Date(startedAt).toISOString(),
  finished_at: new Date(finishedAt).toISOString(),
  duration_ms: finishedAt - startedAt,
  sample_count: successful.length,
  expected_sample_count: sampleCountExpected,
  errors,
  workers: Object.fromEntries([...workerNames].sort().map((name) => [name, {
    group: successful.map((sample) => sample.worker_sample?.[name]?.group).find(Boolean) || 'other',
    pids: [...new Set(successful.flatMap((sample) => sample.worker_sample?.[name]?.pids || []))].sort((a, b) => a - b),
    ...metricStats(successful, (sample) => sample.worker_sample?.[name], { activeOnly: true }),
  }])),
  groups: Object.fromEntries([...groupNames].sort().map((name) => [name, metricStats(successful, (sample) => sample.groups?.[name])])),
  infrastructure: {
    ...metricStats(successful, (sample) => sample.infrastructure),
    images: [...new Set(successful.flatMap((sample) => sample.infrastructure?.images || []))].sort(),
  },
  fleet: metricStats(successful, (sample) => sample.fleet),
  processes_cache_age_ms: stats(successful.map((sample) => Number(sample.processes_age_ms) || 0)),
  promotions_per_hour: stats(successful.map((sample) => sample.promotions_per_hour)),
  researcher_admission: {
    memory_allows: stats(successful.map((sample) => sample.researcher_admission?.memory_allows || 0)),
    allowed: stats(successful.map((sample) => sample.researcher_admission?.allowed || 0)),
    active: stats(successful.map((sample) => sample.researcher_admission?.active || 0)),
  },
  samples,
};

const output = path.resolve(outFile);
mkdirSync(path.dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(`[fleet-profile] wrote ${successful.length}/${sampleCountExpected} samples to ${output}`);
