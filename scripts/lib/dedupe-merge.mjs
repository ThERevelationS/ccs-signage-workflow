// Shared dedupe merge semantics — used by permitting-dedupe-plan.mjs (preview)
// and permitting-dedupe-run.mjs (live recompute at write time). Keeping one
// implementation guarantees the reviewed plan matches the executed writes.

export const norm = (s) => String(s || '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ')
  .replace(/^(city|village|town|borough|municipality) of /, '')
  .replace(/ (city|village|township|borough|municipality)$/, '').trim();
export const countyKey = (s) => String(s || '').toLowerCase().replace(/ county$/, '').trim();
export const nonEmpty = (v) => v != null && String(v).trim() !== '';
export const scalarRichness = (r, skip = new Set()) => Object.entries(r || {}).filter(([k, v]) => !skip.has(k) && nonEmpty(v) && !Array.isArray(v) && typeof v !== 'object').length;

export const NO_FILL = new Set(['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample', 'verification_status', 'verified_at', 'verified_by', 'verification_notes', 'activity_log', 'duplicate_of', 'last_updated', 'discovery_scan_state', '_mirror']);
const FILLABLE_OBJECT_MERGE = new Set(['contact_info', 'permit_requirements']);

// union-fill: loser values into EMPTY canonical fields only. Never overwrites
// a non-empty canonical value; staff_verified research is never touched
// (canonical research always wins when present).
export function unionFill(canonical, losers) {
  const fill = {};
  const sources = {};
  for (const loser of losers) {
    for (const [k, v] of Object.entries(loser)) {
      if (NO_FILL.has(k) || v == null) continue;
      if (k === 'office_research') {
        if (!canonical.office_research && !fill.office_research) { fill.office_research = v; sources.office_research = loser.id; }
        continue;
      }
      if (k === 'notes') continue;
      if (Array.isArray(v)) {
        if (!v.length) continue;
        const cur = fill[k] !== undefined ? fill[k] : canonical[k];
        if (!Array.isArray(cur) || !cur.length) { fill[k] = v; sources[k] = loser.id; }
        else {
          const keyOf = (x) => (x && typeof x === 'object') ? (x.id || x.url || x.file_url || JSON.stringify(x)) : String(x);
          const seen = new Set(cur.map(keyOf));
          const add = v.filter((x) => !seen.has(keyOf(x)));
          if (add.length) { fill[k] = [...cur, ...add]; sources[k] = (sources[k] ? sources[k] + ',' : '') + loser.id; }
        }
        continue;
      }
      if (typeof v === 'object') {
        if (FILLABLE_OBJECT_MERGE.has(k)) {
          const cur = fill[k] !== undefined ? fill[k] : canonical[k];
          if (!cur || typeof cur !== 'object') { fill[k] = v; sources[k] = loser.id; }
          else {
            const addKeys = Object.entries(v).filter(([kk, vv]) => nonEmpty(vv) && !nonEmpty(cur[kk]));
            if (addKeys.length) { fill[k] = { ...cur, ...Object.fromEntries(addKeys) }; sources[k] = (sources[k] ? sources[k] + ',' : '') + loser.id; }
          }
        } else if (canonical[k] == null && fill[k] == null) {
          fill[k] = v; sources[k] = loser.id;
        }
        continue;
      }
      if (!nonEmpty(canonical[k]) && !nonEmpty(fill[k])) { fill[k] = v; sources[k] = loser.id; }
    }
  }
  const extraNotes = losers.map((l) => (l.notes || '').trim()).filter((n) => n && !(canonical.notes || '').includes(n.slice(0, 60)));
  if (extraNotes.length) {
    const joined = [canonical.notes || '', ...extraNotes.map((n) => `[merged from dup] ${n}`)].filter(Boolean).join('\n').trim();
    if (nonEmpty(joined) && joined !== (canonical.notes || '').trim()) {
      fill.notes = joined;
      sources.notes = losers.map((l) => l.id).join(',');
    }
  }
  return { fill, sources };
}

// ── locality office union across member rows ──
export const normOffice = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const officeRichness = (o) => (o?.authority_verification_status === 'staff_verified' ? 1000 : 0)
  + (o?.authority_roles?.length || 0) * 10 + (o?.contacts?.length || o?.contact_info ? 3 : 0)
  + Object.values(o || {}).filter((v) => v != null && String(v).trim() !== '').length;
const uniq = (a) => [...new Set(a.filter(Boolean))];

export function mergeOfficesUnion(memberRows) {
  const allOffices = memberRows.flatMap((l) => (l.offices || []).map((o) => ({ ...o, _loc: l.id })));
  const officeGroups = new Map();
  for (const o of allOffices) {
    const kk = normOffice(o?.name);
    if (!officeGroups.has(kk)) officeGroups.set(kk, []);
    officeGroups.get(kk).push(o);
  }
  const mergedOffices = [];
  for (const grp of officeGroups.values()) {
    const base = [...grp].sort((a, b) => officeRichness(b) - officeRichness(a))[0];
    const out = { ...base };
    delete out._loc;
    out.authority_roles = uniq(grp.flatMap((o) => o.authority_roles || []));
    const held = new Set(out.authority_roles);
    out.auto_verification_gaps = uniq(grp.flatMap((o) => o.auto_verification_gaps || [])).filter((x) => !held.has(String(x).split(':')[0]));
    out.unproven_roles = uniq(grp.flatMap((o) => o.unproven_roles || [])).filter((x) => !held.has(x));
    if (!out.auto_verification_gaps?.length) delete out.auto_verification_gaps;
    if (!out.unproven_roles?.length) delete out.unproven_roles;
    if (grp.some((o) => o.authority_verification_status === 'staff_verified')) out.authority_verification_status = 'staff_verified';
    for (const o of grp) for (const [kk2, vv] of Object.entries(o)) {
      if (kk2 === '_loc') continue;
      if (out[kk2] == null || String(out[kk2]).trim() === '') out[kk2] = vv;
    }
    mergedOffices.push(out);
  }
  return mergedOffices;
}

export const LOC_NO_FILL = new Set(['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'is_sample', 'duplicate_of', 'offices', 'office_change_log', 'change_log', 'pending_applies', 'archived_offices']);
export function unionFillLocality(canonical, losers) {
  const locFill = {};
  for (const loser of losers) {
    for (const [kk, vv] of Object.entries(loser)) {
      if (LOC_NO_FILL.has(kk) || vv == null) continue;
      if (Array.isArray(vv)) {
        if (!vv.length) continue;
        const cur = locFill[kk] !== undefined ? locFill[kk] : canonical[kk];
        if (!Array.isArray(cur) || !cur.length) locFill[kk] = vv;
        else {
          const add = vv.filter((x) => !cur.some((y) => JSON.stringify(y) === JSON.stringify(x)));
          if (add.length) locFill[kk] = [...cur, ...add];
        }
        continue;
      }
      if (typeof vv === 'object') { if (canonical[kk] == null && locFill[kk] == null) locFill[kk] = vv; continue; }
      if (!nonEmpty(canonical[kk]) && !nonEmpty(locFill[kk])) locFill[kk] = vv;
    }
  }
  return locFill;
}
