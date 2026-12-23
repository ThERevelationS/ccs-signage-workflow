// Permit research data — static bundled intelligence, zero backend cost.
//
// The local research fleet exports .audit-work state into
// public/permitting-data/ at build time. This module fetches and decompresses
// it in the browser. No entities, no backend functions, no LLM calls —
// reading static assets never consumes integration credits.

let cache = null;

export async function loadResearchData() {
  if (cache) return cache;
  const index = await fetch('/permitting-data/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!index) return null; // data not yet deployed — honest empty state
  const res = await fetch('/permitting-data/coverage.json.gz');
  if (!res.ok) return null;
  let text;
  if (typeof DecompressionStream !== 'undefined') {
    text = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
  } else {
    // older browsers: no gzip support — data stays unavailable rather than guessing
    return null;
  }
  cache = { index, ...JSON.parse(text) };
  return cache;
}

// ---- sign evaluation (ported from scripts/lib/permit-sign-rules.mjs; the
// slimmed export rule shape is {rule,type,value,unit,detail,quote,url}) ----

export function evaluateSign(rules, proposal) {
  const applicable = (family) => rules.filter((r) => r.rule === family && (r.type === proposal.type || r.type === 'general'))
    .sort((a, b) => Number(b.type === proposal.type) - Number(a.type === proposal.type))[0];
  const verdicts = [];
  const prohibited = rules.filter((r) => r.rule === 'prohibited' && (r.type === proposal.type || r.type === 'general'));
  for (const p of prohibited) {
    const hitsElec = proposal.electronic && /electronic|digital|flashing|animated|led/.test(p.detail || '');
    const hitsType = p.detail === proposal.type || p.detail === 'sign';
    if (hitsElec || hitsType) verdicts.push({ check: 'prohibition', verdict: 'prohibited', ...p });
  }
  const compare = (rule, actual, label) => {
    const r = applicable(rule);
    if (!r || !Number.isFinite(actual)) return;
    verdicts.push({ check: label, verdict: actual <= r.value ? 'compliant' : 'exceeds', actual, limit: r.value, ...r });
  };
  if (Number.isFinite(proposal.area_sqft)) {
    compare('max_area', proposal.area_sqft, 'maximum area');
    const perFt = applicable('area_per_frontage');
    if (perFt && Number.isFinite(proposal.frontage_ft)) {
      const allowed = perFt.value * proposal.frontage_ft;
      verdicts.push({ check: 'frontage allowance', verdict: proposal.area_sqft <= allowed ? 'compliant' : 'exceeds', actual: proposal.area_sqft, limit: Math.round(allowed * 100) / 100, ...perFt });
    }
    const pct = applicable('wall_coverage_pct');
    if (pct && Number.isFinite(proposal.wall_area_sqft)) {
      const allowed = (pct.value / 100) * proposal.wall_area_sqft;
      verdicts.push({ check: 'wall coverage', verdict: proposal.area_sqft <= allowed ? 'compliant' : 'exceeds', actual: proposal.area_sqft, limit: Math.round(allowed * 100) / 100, ...pct });
    }
  }
  if (Number.isFinite(proposal.height_ft)) compare('max_height', proposal.height_ft, 'maximum height');
  if (Number.isFinite(proposal.setback_ft)) {
    const sb = applicable('setback');
    if (sb) verdicts.push({ check: 'setback', verdict: proposal.setback_ft >= sb.value ? 'compliant' : 'violates', actual: proposal.setback_ft, limit: sb.value, ...sb });
  }
  const illum = rules.find((r) => r.rule === 'illumination' && (r.type === proposal.type || r.type === 'general'));
  if (illum && proposal.illuminated) verdicts.push({ check: 'illumination', verdict: illum.value ? 'compliant' : 'prohibited', ...illum });
  if (Number.isFinite(proposal.count) && proposal.count > 1) {
    const mc = applicable('max_count');
    if (mc) verdicts.push({ check: 'sign count', verdict: proposal.count <= mc.value ? 'compliant' : 'exceeds', actual: proposal.count, limit: mc.value, ...mc });
  }
  const permitCands = rules.filter((r) => r.rule === 'permit_required' && (r.type === proposal.type || r.type === 'general'));
  const permit = permitCands.find((r) => r.type === proposal.type) || permitCands[0];
  if (permit) verdicts.push({ check: 'permit', verdict: permit.value ? 'permit required' : 'permit exempt', ...permit });
  if (!verdicts.length) return { verdict: 'unknown', verdicts };
  const worst = verdicts.some((v) => ['prohibited', 'exceeds', 'violates'].includes(v.verdict)) ? 'noncompliant'
    : verdicts.some((v) => v.verdict === 'permit required') || verdicts.some((v) => v.verdict === 'compliant') ? 'review' : 'unknown';
  return { verdict: worst, verdicts };
}

// ---- fee estimation (ported from scripts/lib/permit-readiness.mjs) ----

export function estimateFee(rule, inputs = {}) {
  const { unit, rate, min = 0, max = Infinity } = rule;
  const quantity = unit === 'flat' ? 1 : unit === 'area' ? inputs.area : unit === 'sign' ? inputs.signs : inputs.valuation;
  if (!Number.isFinite(rate) || !Number.isFinite(quantity) || quantity <= 0 || (unit === 'sign' && !Number.isInteger(quantity))) return null;
  const total = (rate * quantity) / (unit === 'percent' ? 100 : unit === 'thousand' ? 1000 : 1);
  return Math.round(Math.min(max ?? Infinity, Math.max(min ?? 0, total)) * 100) / 100;
}

// ---- shared display helpers ----

export const LAYER_LABELS = {
  verified: 'Verified authority', enforcement: 'Enforcement authority', role_lead: 'Role lead',
  office_contact: 'Office contact', office_name: 'Office identified', jurisdiction_contact: 'Jurisdiction contact',
  jurisdiction_only: 'Jurisdiction identified', archived_review: 'Historical review', recovered_lead: 'Recovered lead',
};

export const LAYER_COLORS = {
  verified: 'bg-emerald-100 text-emerald-800', enforcement: 'bg-teal-100 text-teal-800',
  role_lead: 'bg-blue-100 text-blue-800', office_contact: 'bg-sky-100 text-sky-800',
  office_name: 'bg-slate-100 text-slate-700', jurisdiction_contact: 'bg-slate-100 text-slate-700',
  jurisdiction_only: 'bg-slate-100 text-slate-600', archived_review: 'bg-amber-100 text-amber-800',
  recovered_lead: 'bg-violet-100 text-violet-800',
};

export const ROLE_LABELS = {
  sign_permit: 'Sign permit', zoning: 'Zoning', building: 'Building', electrical_permit: 'Electrical permit',
  electrical_inspection: 'Electrical inspection', historic_review: 'Historic review', right_of_way: 'Right-of-way', variance: 'Variance',
};

export function collectRules(rows) {
  // merge rules across all rows of a jurisdiction (deduped by quote)
  const seen = new Map();
  for (const row of rows) {
    for (const r of row.rd?.rules || []) {
      if (!seen.has(r.quote)) seen.set(r.quote, r);
    }
  }
  return [...seen.values()];
}
