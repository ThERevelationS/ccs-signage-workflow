// Offline E2-04 replay: node scripts/replay-extraction-quality.mjs <baseline git ref> [comparison page-text cap]
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { extract, ROLE_RULES } from './lib/office-research.mjs';
import { keywordWindows } from './lib/ai-extract-guard.mjs';
import { EXTRACT_PAGE_TEXT_CAP } from './lib/extract-unit.mjs';
import { extractionQuoteRank, quoteEvidences } from './lib/evidence-shape.mjs';
import { isExtractionProvider } from './lib/office-name-clean.mjs';
import { strictRoleEvidence } from './permitting-authority-verifier.mjs';

const ref = process.argv[2];
if (!ref) throw new Error('Pass the baseline git ref (before the extraction changes).');
const comparisonCap = Number(process.argv[3] || EXTRACT_PAGE_TEXT_CAP);
if (!Number.isInteger(comparisonCap) || comparisonCap < 12 || comparisonCap > 12000) throw new Error('Comparison cap must be an integer in 12..12000.');
const read = (path) => JSON.parse(readFileSync(`.audit-work/${path}`, 'utf8'));
const loadBaseline = (name) => {
  const path = `scripts/lib/${name}.mjs`;
  const source = execFileSync('git', ['show', `${ref}:${path}`], { encoding: 'utf8' }).replace(
    /from '(\.\/[^']+)'/g, (_, spec) => `from '${new URL(spec, new URL(`./lib/${name}.mjs`, import.meta.url)).href}'`,
  );
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
};
const [{ extract: baseline }, { keywordWindows: baselineWindows }] = await Promise.all([
  loadBaseline('office-research'), loadBaseline('ai-extract-guard'),
]);
const diagnosis = read('e2-04-noquote-diagnosis.json');
const deepdive = read('e2-04-noquote-deepdive.json');
const expected = new Set(ROLE_RULES.map((r) => r.role));
const quality = (entry, name) => {
  const q = String(entry?.responsibility_quote || '').trim();
  if (!q || q.length < 20) return 'quote_empty';
  if (!quoteEvidences(q)) return 'quote_off_topic';
  if (!extractionQuoteRank(q, name)) return 'no_explicit_responsibility';
  if (!isExtractionProvider(entry.office_name, name)) return 'no_institutional_provider';
  return 'named_responsibility';
};
const tally = (map, key) => { map[key] = (map[key] || 0) + 1; };
const historicalClips = {};
for (const [kind, samples] of Object.entries({ ...diagnosis.samples, ...deepdive.samples })) {
  for (const sample of samples) {
    if (!expected.has(sample.role)) continue;
    const jurisdiction = sample.jurisdiction.split(',')[0];
    const pages = [{ url: sample.url || 'https://example.invalid/', text: sample.quote || '' }];
    const result = historicalClips[kind] ??= { samples: 0, before: 0, after: 0 };
    result.samples++;
    result.before += baseline(pages, new Set([sample.role])).length;
    result.after += extract(pages, new Set([sample.role]), { jurisdiction }).length;
  }
}

const profiles = new Map(['oh', 'ky'].flatMap((s) => read(`mirrors/profiles-${s}.slim.json`).rows).map((p) => [p.id, p]));
const localities = new Map(read('mirrors/localities.json').rows.filter((l) => !l.duplicate_of).map((l) => [l.id, l]));
const counts = { units: 0, pages: 0, mirror_links: 0, roles: 0, mirror_entries: 0, mirror_unnamed: 0 };
for (const p of profiles.values()) for (const r of p.office_research?.roles || []) {
  counts.mirror_entries++;
  if (!r.office_name?.trim()) counts.mirror_unnamed++;
}
const before = {}, after = {}, mirrorCohorts = {};
const windows = { before_empty: 0, after_empty: 0, before_chars: 0, after_chars: 0, candidates: 0, before_exposed: 0, after_exposed: 0 };
const compact = { cap: comparisonCap, chars: 0, exposed: 0, lost_vs_ranked_12k: 0, gained_vs_ranked_12k: 0, empty_units: 0 };
for (const file of readdirSync('.audit-work/extract-queue').sort()) {
  if (!/^loc-.*\.json$/.test(file)) continue;
  const { meta } = read(`extract-queue/${file}`);
  const pages = meta.pages.filter((p) => p.full_text).map((p) => ({ url: p.url, text: p.full_text }));
  if (!pages.length) continue;
  counts.units++;
  counts.pages += pages.length;
  const loc = localities.get(meta.locality_id);
  const profile = profiles.get(loc?.jurisdiction_profile_id);
  if (profile) counts.mirror_links++;
  const roles = new Set(meta.offices.flatMap((o) => o.roles_missing || []).filter((role) => expected.has(role)));
  const opts = { countyScope: /county/i.test(meta.jurisdiction), jurisdiction: meta.jurisdiction };
  const old = baseline(pages, roles, opts), next = extract(pages, roles, opts);
  const saved = new Set();
  for (const role of roles) {
    counts.roles++;
    const prev = old.find((r) => r.role === role), curr = next.find((r) => r.role === role);
    tally(before, prev ? quality(prev, meta.jurisdiction) : 'no_pick');
    tally(after, curr ? quality(curr, meta.jurisdiction) : 'no_pick');
    if (!profile) continue;
    const entries = (profile.office_research?.roles || []).filter((r) => r.role === role);
    const categories = entries.map((r) => quality(r, meta.jurisdiction));
    const allBad = categories.every((c) => c === 'quote_off_topic' || c === 'quote_empty');
    const cohort = !entries.length ? 'no_saved_entry' : !allBad ? 'other_saved_entry' : categories.includes('quote_off_topic') ? 'quote_off_topic' : 'quote_empty';
    const record = mirrorCohorts[cohort] ??= { roles: 0, before_named: 0, after_named: 0, before_strict: 0, after_strict: 0 };
    record.roles++;
    const names = meta.offices.filter((o) => o.roles_missing?.includes(role)).map((o) => o.name);
    for (const [key, entry] of [['before', prev], ['after', curr]]) {
      if (quality(entry, meta.jurisdiction) === 'named_responsibility') record[`${key}_named`]++;
      if (entry && names.some((n) => !strictRoleEvidence(role, entry, n, meta.jurisdiction, profile).length)) {
        record[`${key}_strict`]++;
        if (quality(entry, meta.jurisdiction) === 'named_responsibility') saved.add(entry);
      }
    }
  }
  const budget = Math.floor(12000 / meta.pages.length);
  let compactChars = 0;
  for (const p of pages) {
    const a = baselineWindows(p.text, budget), b = keywordWindows(p.text, budget);
    const c = keywordWindows(p.text, Math.floor(comparisonCap / meta.pages.length));
    compactChars += c.length;
    windows.before_empty += Number(!a); windows.after_empty += Number(!b);
    windows.before_chars += a.length; windows.after_chars += b.length;
    for (const q of new Set([...saved].filter((r) => r.official_source_url === p.url).map((r) => r.responsibility_quote))) {
      const norm = (s) => s.replace(/\s+/g, ' ').trim();
      windows.candidates++;
      windows.before_exposed += Number(norm(a).includes(norm(q)));
      const ranked = norm(b).includes(norm(q)), reduced = norm(c).includes(norm(q));
      windows.after_exposed += Number(ranked);
      compact.exposed += Number(reduced);
      compact.lost_vs_ranked_12k += Number(ranked && !reduced);
      compact.gained_vs_ranked_12k += Number(reduced && !ranked);
    }
  }
  compact.chars += compactChars;
  compact.empty_units += Number(!compactChars);
}
console.log(JSON.stringify({ counts, historicalClips, crawler: { before, after }, mirrorCohorts, windows, compact }, null, 2));
