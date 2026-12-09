#!/usr/bin/env node
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { EVENTS_PATH } from './lib/events-path.mjs';
import { mirrorIter, mirrorApply } from './lib/entity-mirror.mjs';
import { permitCreds } from './lib/permit-creds.mjs';
import { paceCall, reportCallCost } from './lib/read-ledger.mjs';
import { readControl, waitWhilePaused, heartbeat } from './lib/server-control.mjs';
import { readPendingWritesFor } from './lib/outbox.mjs';
import { claim, releaseClaim, readCooldown, writeCooldown } from './lib/research-claims.mjs';
import { researchManualLocality } from './permitting-local-researcher.mjs';

const WORKER = 'manual-locality-research';
const API = 'https://base44.app/api/apps/68dfcc5e57bbbc35387da97c/functions';
const POLL_MS = 60_000;
const RETRY_MS = 10 * 60_000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const geography = new URL('../src/components/permitting/officialGeographicInventory.json', import.meta.url);

function emit(stage, locality, detail, ok = true) {
  appendFileSync(EVENTS_PATH, JSON.stringify({
    t: Date.now(), worker: WORKER, stage, ok,
    address: locality ? `${locality.name}, ${locality.state}` : WORKER,
    detail,
  }) + '\n');
}

const cleanName = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
  .replace(/^(city|village|township|county|municipality) of /, '')
  .replace(/ (city|village|township|county|municipality)$/, '');

export function censusIdentityProof(locality, catalog) {
  const { state, name, jurisdiction_type: type } = locality;
  const county = cleanName(locality.county_name);
  const candidates = catalog.rows.filter(row => row.category === 'candidate' && row.state === state
    && row.type === type && cleanName(row.name) === cleanName(name)
    && (type === 'county' ? cleanName(row.name) === county : row.county_name && cleanName(row.county_name) === county));
  if (candidates.length !== 1) return null;
  const row = candidates[0];
  const url = catalog.sources.find(source => source.file === row.source_file)?.url;
  return url ? { state, name: row.name, type, county_name: row.county_name, url, geoid: row.key.split(':').at(-1) } : null;
}

export function isPendingManualLocality(row) {
  return row?.id && !row.duplicate_of && ['OH', 'KY'].includes(row.state)
    && row.research_request_reason === 'manual_search' && Number.isFinite(Date.parse(row.research_requested_at));
}

export async function processManualRequest(row, saved, { call, crawl, remember, proof }) {
  const request = { locality_id: row.id, requested_at: row.research_requested_at };
  let outcome = saved?.requested_at === request.requested_at ? saved.outcome : null;
  if (!outcome) {
    const prepared = await call('prepare', { ...request, proof });
    if (prepared.status === 'stale') return prepared;
    if (prepared.status === 'identity_review') outcome = 'identity_review';
    else if (prepared.status === 'ready') {
      outcome = await crawl(prepared.locality, prepared.profile);
      if (!outcome) return { status: 'paused' };
    } else throw new Error(`Prepare returned ${prepared.status || 'no status'}`);
    remember({ requested_at: request.requested_at, outcome });
  }
  const result = await call('complete', { ...request, outcome });
  if (!['completed', 'stale'].includes(result.status)) throw new Error(`Complete returned ${result.status || 'no status'}`);
  return result;
}

let token = '';
async function invoke(name, payload) {
  await paceCall(name);
  const response = await fetch(`${API}/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(30_000),
  });
  const data = await response.json().catch(() => null);
  reportCallCost(data?.entity_calls || (name === 'manualLocalityResearch' ? 4 : 1));
  return { response, data };
}

async function callFleet(action, data) {
  for (let i = 0; i < 2; i++) {
    if (!token) {
      const { user, pass } = permitCreds();
      if (!user || !pass) throw new Error('Fleet credentials unavailable');
      const result = await invoke('verifyLogin', { username: user, password: pass });
      token = result.data?.token || '';
      if (!token) throw new Error('Fleet sign-in failed');
    }
    const result = await invoke('manualLocalityResearch', { action, session_token: token, ...data });
    if (result.response.status === 401) { token = ''; continue; }
    if (!result.response.ok || !result.data) throw new Error(`${action} returned HTTP ${result.response.status}`);
    return result.data;
  }
  throw new Error('Fleet session expired');
}

async function main() {
  const catalog = JSON.parse(readFileSync(geography, 'utf8'));
  do {
    await waitWhilePaused(WORKER, { item: 'Checking the locality mirror' });
    for (const row of mirrorIter('localities')) {
      if (!isPendingManualLocality(row)) continue;
      const control = await waitWhilePaused(WORKER, { item: `${row.name}, ${row.state}` });
      if (!control.verification) break;
      const key = `manual-locality-${row.id}`;
      const claimKey = `gap-${row.id}`;
      if (!claim(claimKey, WORKER)) continue;
      try {
        const saved = readCooldown(key);
        if (saved?.requested_at === row.research_requested_at &&
            (saved.finished || (saved.retry_at && saved.retry_at > Date.now()))) continue;
        const result = await processManualRequest(row, saved, {
          call: callFleet,
          proof: censusIdentityProof(row, catalog),
          remember: receipt => writeCooldown(key, receipt),
          crawl: async (locality, profile) => {
            const table = locality.state === 'KY' ? 'profiles-ky' : 'profiles-oh';
            const pending = readPendingWritesFor('JurisdictionProfile', profile.id);
            const currentProfile = Object.assign({}, profile, ...pending.map(write => write.data || {}));
            mirrorApply(table, currentProfile);
            mirrorApply('localities', { id: locality.id, jurisdiction_profile_id: profile.id, research_identity_pending: false });
            return researchManualLocality(locality, currentProfile, async tier => {
              const c = readControl();
              if (c.state !== 'running' || !c.verification || c.guard_paused?.includes(WORKER)) return false;
              heartbeat(WORKER, 'busy', `T${tier}: ${locality.name}, ${locality.state}`);
              return true;
            });
          },
        });
        if (result.status === 'paused') break;
        writeCooldown(key, { requested_at: row.research_requested_at, finished: true });
        if (result.status === 'completed') {
          const loc = result.locality;
          mirrorApply('localities', {
            id: loc.id, research_requested_at: loc.research_requested_at, research_request_reason: loc.research_request_reason,
            research_completed_at: loc.research_completed_at, research_request_outcome: loc.research_request_outcome,
          });
          emit('manual_locality_processed', row, loc.research_request_outcome);
        }
      } catch (error) {
        const receipt = readCooldown(key);
        writeCooldown(key, {
          requested_at: row.research_requested_at, retry_at: Date.now() + RETRY_MS,
          outcome: receipt?.requested_at === row.research_requested_at ? receipt.outcome : null,
        });
        emit('manual_locality_error', row, String(error?.message || error).slice(0, 160), false);
      } finally {
        releaseClaim(claimKey);
      }
    }
    heartbeat(WORKER, 'idle', 'Waiting for manual locality requests');
    if (process.argv.includes('--once')) break;
    await sleep(POLL_MS);
  } while (true);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
