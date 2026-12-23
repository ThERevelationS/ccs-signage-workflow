// Phase 13 — jurisdiction-specific sign regulations. Same evidence doctrine as
// everything else: every rule carries a verbatim quote + source; ambiguous or
// contradictory text is surfaced for review, never silently resolved.
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const num = (s) => Number(String(s).replace(/,/g, ''));

// Each matcher returns {rule, value, unit} or null. Wall/freestanding/monument/
// temporary/EMC breakdowns matter most for sign-shop work.
const SIGN_TYPE = {
  wall: /\bwall\s*sign/i,
  freestanding: /\b(freestanding|pole|pylon)\s*sign/i,
  monument: /\bmonument\s*sign/i,
  temporary: /\b(temporary|banner|portable)\s*sign/i,
  projection: /\b(projecting|blade)\s*sign/i,
  awning: /\bawning\s*sign/i,
  window: /\bwindow\s*sign/i,
  message_center: /\b(electronic\s+message|EMC|LED|digital)\b.{0,25}\bsign/i,
};

export function parseSignRule(line) {
  line = String(line).replace(/\((\d[\d,]*(?:\.\d+)?)\)/g, ' $1');
  if (!/\b(?:signs?|billboards?)\b/i.test(line)) return null;
  const type = Object.keys(SIGN_TYPE).find((t) => SIGN_TYPE[t].test(line)) || 'general';
  const restricted = (re) => line.match(re);
  // Prohibitions first — a "no electronic message signs" line outranks area math.
  if (/\b(?:not permitted|prohibited|shall not be|no\s+\w+\s+signs?\s+(?:are|is)\s+(?:permitted|allowed))\b/i.test(line) && !/\b(?:except|unless)\b/i.test(line) && !/shall not be (?:considered|excluded|deemed|construed)/i.test(line)) {
    if (/(?:electronic|digital|flashing|animated|LED)/i.test(line) || /sign|billboard/i.test(line)) {
      return { rule: 'prohibited', type, detail: /(electronic|digital|flashing|animated|led|monument|freestanding|pole|billboard|off[- ]premise)/i.exec(line)?.[1]?.toLowerCase() || 'sign' };
    }
  }
  let m;
  if ((m = restricted(/(?:maximum|max(?:imum)?)\s+(?:area|size)\s+of\s+(?:a\s+)?(?:\w+\s+){0,3}?signs?\s+is\s+(\d[\d,]*(?:\.\d+)?)\s*(?:square\s*(?:feet|foot)|sq\.?\s*ft\.?)/i)))
    return { rule: 'max_area', type, value: num(m[1]), unit: 'sqft' };
  if ((m = restricted(/(\d[\d,]*(?:\.\d+)?)\s*(?:square\s*(?:feet|foot)|sq\.?\s*ft\.?)\s*(?:per\s+(?:linear\s+)?foot|\/\s*ft\.?)\s*(?:of\s+(?:building\s+)?(?:frontage|wall|facade))/i)))
    return { rule: 'area_per_frontage', type, value: num(m[1]), unit: 'sqft_per_ft' };
  if ((m = restricted(/(?:maximum|max(?:imum)?|shall not exceed|not to exceed|limited to|no more than|no\s+\w+\s+sign\s+shall\s+exceed)\s*(?:a(?:n)?\s*(?:total\s+)?(?:area|size)\s*(?:of)?\s*)?(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\s+){0,3}(\d[\d,]*(?:\.\d+)?)\s*(?:square\s*(?:feet|foot)|sq\.?\s*ft\.?)/i)))
    return { rule: 'max_area', type, value: num(m[1]), unit: 'sqft' };
  if ((m = restricted(/(?:maximum|max(?:imum)?|shall not exceed|not to exceed|no\s+\w+\s+sign\s+shall\s+exceed)\s*(?:a\s+)?(?:height\s+of\s*)?(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\s+){0,3}(\d[\d,]*(?:\.\d+)?)\s*(?:feet|ft\.?)\s*(?:in height)?/i)))
    return { rule: 'max_height', type, value: num(m[1]), unit: 'ft' };
  if ((m = restricted(/(\d[\d,]*(?:\.\d+)?)\s*%\s*of\s+(?:the\s+)?(?:wall|facade|building\s+(?:face|wall))\s*(?:area)?/i)))
    return { rule: 'wall_coverage_pct', type, value: num(m[1]), unit: 'percent' };
  if ((m = restricted(/(?:setback|set back)\s*(?:of|at least|minimum\s+of)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:feet|ft\.?)/i)))
    return { rule: 'setback', type, value: num(m[1]), unit: 'ft' };
  if (/\billuminat/i.test(line)) {
    if (/\b(?:not permitted|prohibited|shall not be illuminated|no illumination|no\s+(?:\w+\s+)?signs?\s+shall\s+be\s+illuminated)/i.test(line)) return { rule: 'illumination', type, value: false };
    if (/\b(?:permitted|allowed|may be illuminated)/i.test(line)) return { rule: 'illumination', type, value: true };
  }
  if (/\b(?:one|1)\s+(?:freestanding|monument|pole|pylon)\s+sign\s+per\s+(?:lot|parcel|property)/i.test(line)) return { rule: 'max_count', type, value: 1, unit: 'per_lot' };
  if ((m = restricted(/(?:no more than|maximum of|up to|limited to)\s+(\w+)\s+signs?\s+per\s+(?:lot|parcel|building|establishment)/i))) {
    const words = { one: 1, two: 2, three: 3, four: 4 };
    return { rule: 'max_count', type, value: words[m[1].toLowerCase()] ?? (num(m[1]) || null), unit: 'per_lot' };
  }
  if (/\bpermit\s+(?:is\s+)?required/i.test(line)) return { rule: 'permit_required', type, value: true };
  if (/\bexempt(?:ed)?\s+from\s+(?:the\s+)?permit/i.test(line)) return { rule: 'permit_required', type, value: false };
  return null;
}

// Scan evidence pages for sign regulation lines. Zoning-context scoping: a
// line counts when it's in a sign passage or on a sign/zoning-titled page.
export function scanSignRules(pages) {
  const out = [], seen = new Set();
  for (const page of pages) {
    const zoningPage = /sign|zon/i.test(page.title || '') || /sign/i.test(page.url || '');
    for (const raw of String(page.text || '').split(/\n|(?<=[.!?])\s+(?=[A-Z])/)) {
      const line = clean(raw);
      if (line.length < 20 || line.length > 500 || /\.{4,}/.test(raw) || /^(?:section\s+)?\d+(?:\.\d+)+\s*[-–:]?[^.]*(?:pg\.?|page)\s*\d+\s*$/i.test(line)) continue;
      const rule = parseSignRule(line);
      if (!rule || (!zoningPage && !/\bsigns?\b/i.test(line))) continue;
      const key = `${rule.rule}|${rule.type}|${rule.value}|${line.slice(0, 120)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...rule, quote: line, url: page.url, at: page.at, title: page.title });
    }
  }
  return out;
}

// Evaluate a proposed sign against discovered rules. Returns one verdict per
// rule family with the strongest applicable type-specific rule winning over
// 'general'. Missing data is reported as unknown — never assumed compliant.
export function evaluateSign(rules, proposal) {
  // proposal: {type, area_sqft, height_ft, illuminated, electronic, frontage_ft, wall_area_sqft, setback_ft, count}
  const applicable = (family) => rules.filter((r) => r.rule === family && (r.type === proposal.type || r.type === 'general'))
    .sort((a, b) => Number(b.type === proposal.type) - Number(a.type === proposal.type))[0];
  const verdicts = [];
  const prohibited = rules.filter((r) => r.rule === 'prohibited' && (r.type === proposal.type || r.type === 'general'));
  for (const p of prohibited) {
    const hitsElec = proposal.electronic && /electronic|digital|flashing|animated|led/.test(p.detail);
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
