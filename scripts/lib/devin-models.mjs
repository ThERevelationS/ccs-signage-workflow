import { execFile as execFileCb } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const AUDIT = process.env.PERMIT_AUDIT_DIR || path.join(ROOT, '.audit-work');
const CACHE_FILE = path.join(AUDIT, 'devin-models.json');
const DEVIN_EXE = process.env.DEVIN_EXE || 'C:/Users/BrettHeinlein/AppData/Local/Programs/Devin/resources/app/extensions/windsurf/devin/bin/devin.exe';
let refreshPromise = null;

function parsePricing(text) {
  const input = (String(text).match(/\$([0-9]+(?:\.[0-9]+)?)\s*\/\s*1M\s+Input/i) || [])[1];
  const cached_input = (String(text).match(/\$([0-9]+(?:\.[0-9]+)?)\s*\/\s*1M\s+Cached input/i) || [])[1];
  const output = (String(text).match(/\$([0-9]+(?:\.[0-9]+)?)\s*\/\s*1M\s+Output/i) || [])[1];
  const parsedInput = input == null ? null : Number(input);
  const parsedCachedInput = cached_input == null ? null : Number(cached_input);
  const parsedOutput = output == null ? null : Number(output);
  return parsedInput == null && parsedCachedInput == null && parsedOutput == null
    ? null
    : { input: parsedInput, cached_input: parsedCachedInput, output: parsedOutput };
}

export function parseDevinModels(text) {
  const families = [];
  const unparsed = [];
  let current = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (/^Available models \(\d+ families\)$/.test(line.trim())) continue;

    const header = line.match(/^(.+?)\s+\(([a-zA-Z0-9][a-zA-Z0-9._-]*)\)$/);
    if (header) {
      current = { name: header[1].trim(), id: header[2].trim(), aliases: [], models: [] };
      families.push(current);
      continue;
    }
    if (!current) {
      unparsed.push(line);
      continue;
    }
    const aliases = line.match(/^\s+aliases:\s*(.*)$/i);
    if (aliases) {
      current.aliases = aliases[1].split(',').map((alias) => alias.trim()).filter(Boolean);
      continue;
    }
    const modelRow = line.match(/^\s{2}(\S+)\s{2,}(.+?)\s{2,}\[([^\]]*)\]\s*$/);
    if (!modelRow) {
      unparsed.push(line);
      continue;
    }
    const [, id, name, pricing_text] = modelRow;
    const context = (pricing_text.match(/([\d.]+[KMB]?)\s+context/i) || [])[1] || null;
    current.models.push({
      id,
      name: name.trim(),
      context,
      free: /\bFree\b/i.test(pricing_text),
      pricing: parsePricing(pricing_text),
      pricing_text: pricing_text.trim(),
    });
  }
  return { families, unparsed };
}

function readCache() {
  try {
    const cache = JSON.parse(readFileSync(CACHE_FILE, 'utf8'));
    if (Array.isArray(cache.families)) return cache;
  } catch {}
  return null;
}

export async function listDevinModels({ maxAgeMs = 6 * 3600e3, force = false } = {}) {
  const cache = readCache();
  if (!force && cache?.fetched_at && Date.now() - Date.parse(cache.fetched_at) < maxAgeMs) {
    return { ...cache, unparsed: [], stale: false };
  }
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const { stdout } = await execFile(DEVIN_EXE, ['models'], { windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 30000 });
      const parsed = parseDevinModels(stdout);
      const next = { fetched_at: new Date().toISOString(), families: parsed.families, unparsed_count: parsed.unparsed.length };
      try {
        mkdirSync(AUDIT, { recursive: true });
        const temp = `${CACHE_FILE}.tmp`;
        writeFileSync(temp, JSON.stringify(next, null, 2));
        renameSync(temp, CACHE_FILE);
      } catch {}
      return { ...next, unparsed: parsed.unparsed, stale: false };
    } catch (error) {
      if (cache) return { ...cache, unparsed: [], stale: true, error: String(error?.message || error) };
      return { fetched_at: null, families: [], unparsed_count: 0, unparsed: [], stale: true, error: String(error?.message || error) };
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export function findModelInFamilies(id, families) {
  const wanted = String(id || '');
  if (!wanted) return null;
  for (const family of families || []) {
    const model = (family.models || []).find((candidate) => candidate.id === wanted);
    if (model) return { ...model, family_id: family.id, family_name: family.name };
  }
  return null;
}

export async function findModel(id) {
  const catalog = await listDevinModels();
  return findModelInFamilies(id, catalog.families);
}

export function validateModelSelection(id, confirmPaid, families) {
  const model = findModelInFamilies(id, families);
  if (!model) return { status: 404, body: { error: 'unknown_model' } };
  if (!model.free && confirmPaid !== true) {
    return { status: 409, body: { error: 'paid_model_requires_confirmation', pricing: model.pricing } };
  }
  return { status: 200, model };
}
