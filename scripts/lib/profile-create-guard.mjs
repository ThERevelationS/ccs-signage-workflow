// Profile create guard — live-read-before-create for JurisdictionProfile.
// The 46×/42× duplicate clusters of 2026-11-03/07 were born when workers
// checked the MIRROR for existing profiles before creating: mirror lag plus
// buffered-create expiry let the same row be created dozens of times. This
// guard does a live staffDataRead query (45s cache worst-case — hours fresher
// than mirror lag) right before any create. If a match exists it is adopted
// instead of duplicated; tombstoned matches (verification_status 'duplicate')
// resolve through their notes "duplicate_of=<id>" marker to the canonical row.
//
// Usage:
//   const guard = makeProfileCreateGuard({ call });
//   const found = await guard.findExistingLive({ name, state, type, county });
//   if (found) → adopt found.profile (found.via tells how it matched); else create.

const normBase = (s) => String(s || '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ')
  .replace(/^(city|village|town|borough|municipality) of /, '')
  .replace(/ (city|village|township|borough|municipality)$/, '').trim();
const countyOf = (v) => String(v || '').toLowerCase().replace(/\s*county$/u, '').trim();
const normType = (t) => String(t || '').toLowerCase() === 'municipality' ? 'city' : String(t || '').toLowerCase();

function nameVariants(name, type) {
  const out = new Set();
  const raw = String(name || '').trim();
  if (!raw) return [];
  out.add(raw);
  const base = normBase(raw);
  if (!base) return [...out];
  const cap = base.replace(/\b\w/g, (c) => c.toUpperCase());
  if (normType(type) === 'township' && !/township$/i.test(raw)) out.add(`${cap} Township`);
  if (!/^(city|village) of /i.test(raw) && (normType(type) === 'city' || normType(type) === 'village')) out.add(`${normType(type) === 'city' ? 'City' : 'Village'} of ${cap}`);
  out.add(cap);
  return [...out];
}

function identityMatch(p, { name, state, type, county }) {
  if (!p) return false;
  if (String(p.state || '').toUpperCase() !== String(state || '').toUpperCase()) return false;
  const wantBase = normBase(name);
  if (normBase(p.name) !== wantBase) return false;
  const wantType = normType(type);
  const haveType = normType(p.type);
  // city/village/municipality are mutually compatible in the bridge's TYPE_MAP
  const compat = (a, b) => a === b || (['city', 'village'].includes(a) && ['city', 'village'].includes(b));
  if (!compat(wantType, haveType)) return false;
  // county: when both sides carry one they must agree; a missing county on the
  // profile is how the mass-created dupes looked, so it does not block a match.
  if (county && p.parent_county?.name && countyOf(p.parent_county.name) !== countyOf(county)) return false;
  return true;
}

const tombstoned = (p) => ['duplicate', 'superseded_duplicate', 'historical'].includes(String(p?.verification_status || '').toLowerCase());
const canonicalMarker = (p) => String(p?.notes || '').match(/duplicate_of=([0-9a-f]{24})/)?.[1] || null;

export function makeProfileCreateGuard({ call, readDelayMs = 120 }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function readOne(id) {
    const r = await call('staffDataRead', { entity: 'JurisdictionProfile', id, cursor: `guard${Date.now()}${Math.random().toString(36).slice(2, 6)}` }).catch(() => null);
    return r?.item || null;
  }
  // returns { profile, via: 'live-exact'|'live-variant'|'canonical' } or null
  async function findExistingLive({ name, state, type, county }) {
    const variants = nameVariants(name, type);
    const seen = new Map();
    for (const v of variants) {
      const res = await call('staffDataRead', { entity: 'JurisdictionProfile', query: { name: v, state: String(state || '').toUpperCase() }, limit: 50 }).catch(() => null);
      await sleep(readDelayMs);
      for (const row of (res?.items || [])) if (row?.id && !seen.has(row.id)) seen.set(row.id, row);
    }
    const matches = [...seen.values()].filter((p) => identityMatch(p, { name, state, type, county }));
    if (!matches.length) return null;
    // live rows win; tombstoned rows only match through canonical resolution
    const live = matches.filter((p) => !tombstoned(p));
    if (live.length) {
      live.sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')));
      return { profile: live[0], via: 'live' };
    }
    for (const tomb of matches) {
      const canonId = canonicalMarker(tomb) || (String(tomb.duplicate_of || '').trim() || null);
      if (!canonId) continue;
      const canon = await readOne(canonId);
      if (canon?.id && !tombstoned(canon)) return { profile: canon, via: 'canonical' };
    }
    return null;
  }
  return { findExistingLive };
}
