import { scanSignRules } from './permit-sign-rules.mjs';
// Shared by the local scanner and the dashboard. No historical price is
// substituted for a published rate, and separate lines are never auto-summed.
const roles = {
  sign_permit: /\bsign(?:age|s)?\s+(?:permits?|applications?|fees?|review)\b/i,
  zoning: /\bzoning\b/i,
  building: /\bbuilding\s+(?:permit|application|fee|department|inspection)s?\b/i,
  electrical_permit: /\belectrical\s+(?:permit|application|fee)s?\b/i,
  electrical_inspection: /\belectrical\s+inspection/i,
  right_of_way: /\bright of way|encroachment|street opening/i,
  historic_review: /\bhistoric (?:district|review|preservation)|certificate of appropriateness/i,
  variance: /\bvariance\b/i,
};
const clean = s => String(s || '').replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
const topics = s => Object.keys(roles).filter(k => roles[k].test(clean(s)));
const requirements = {
  'Signed application': /signed (?:permit )?application|completed application/i,
  'Owner authorization': /owner(?:'s)? (?:authorization|permission|consent|signature)/i,
  'Elevation drawing': /elevation(?:s| drawing)?\b/i,
  'Site plan': /site plan|plot plan/i,
  'Electrical specifications': /electrical (?:diagram|specification|drawing|plan)/i,
  'Structural engineering': /structural (?:engineering|drawing|calculation)|engineer(?:'s)? (?:stamp|seal)/i,
  'Contractor registration': /contractor (?:registration|licen[cs]e)/i,
  'Separate electrical permit': /electrical permit/i,
  'Historic approval': /historic (?:district )?approval|certificate of appropriateness/i,
  'Inspection': /\binspections?\b/i,
};

export function classifyDocument(link, role, pageTitle = '') {
  let u;
  try { u = new URL(link.url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const title = clean(link.text || link.name || u.pathname.split('/').pop()).slice(0, 160);
  const label = `${title} ${clean(u.pathname)}`;
  const explicit = topics(label);
  const duties = explicit.length ? explicit : topics(pageTitle);
  if (!explicit.length && duties.length !== 1) return null;
  const zoningForSign = role === 'sign_permit' && duties.includes('zoning');
  if (!duties.includes(role) && !zoningForSign && !(role === 'zoning' && duties.includes('variance'))) return null;
  const kind = ['sign_permit','zoning'].includes(role) && /zoning resolution|zoning ordinance|sign ordinance|sign regulation|codified ordinance|zoning code|land use (?:code|regulation)/i.test(label) ? 'Ordinance'
    : /fee schedule|schedule of fees|permit fees/i.test(label) ? 'Fee schedule'
    : /portal|apply online|online (?:permit|application)|epermit/i.test(label) ? 'Portal'
    : /application|permit form|apply for/i.test(label) ? 'Application'
    : /checklist|requirements|instructions/i.test(label) ? 'Instructions' : null;
  return kind && { kind, title, url: u.href, role: duties.includes('variance') ? 'variance' : role };
}

const amount = '\\$\\s*((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)';
const num = s => Number(s.replace(/,/g, ''));
export function parseFee(line) {
  const category = /renewal/i.test(line) ? 'Renewal' : /plan review/i.test(line) ? 'Plan review'
    : /inspection/i.test(line) ? 'Inspection' : /admin(?:istrative|istration)?\b/i.test(line) ? 'Administrative' : 'Permit';
  if (!/\b(?:fees?|cost|charge|permit|renewal|inspection|plan review)\b/i.test(line) || !/[$%]/.test(line)) return null;
  const manual = { category, unit: 'manual' };
  if (/\b(?:or|if|except|additional|over|first|each|plus|less than|exceed|fraction|up to|waived|exempt|not|deposit|greater|depending|from|to)\b|[+<>]|\d\s*[-–]\s*\$?\d/i.test(line)) return manual;
  let min, max;
  const body = line.replace(new RegExp(`\\b(minimum|maximum|min|max)\\b\\.?\\s*(?:fee)?\\s*[:=]?\\s*${amount}`, 'gi'), (_, k, v) => {
    if (/^min/i.test(k)) min = num(v); else max = num(v);
    return '';
  }).trim().replace(/[,;.\s]+$/, '');
  if (min > max || /minimum|maximum/i.test(body)) return manual;
  const percentage = body.match(/(\d+(?:\.\d+)?)\s*%\s+of\s+(?:(?:project|construction|declared)\s+)?(?:valuation|value|cost)$/i);
  if (percentage && !body.includes('$') && body.split('%').length === 2) {
    return { category, rate: Number(percentage[1]), unit: 'percent', min, max };
  }
  const m = body.match(new RegExp(`${amount}(?:\\s*(?:per|/)\\s*(square (?:foot|feet)|sq\\.?\\s*ft|sf|\\$1,?000 (?:of )?(?:valuation|value)|sign|permit))?$`, 'i'));
  if (!m || /[$%]|\bper\b|\/|[-–]\s*$/i.test(body.slice(0, m.index))) return manual;
  const unit = !m[2] || /^permit$/i.test(m[2]) ? 'flat' : /^sign$/i.test(m[2]) ? 'sign'
    : m[2].startsWith('$') ? 'thousand' : 'area';
  return { category, rate: num(m[1]), unit, min, max };
}

export function estimateFee(rule, inputs = {}) {
  const { unit, rate, min = 0, max = Infinity } = rule;
  const quantity = unit === 'flat' ? 1 : unit === 'area' ? inputs.area : unit === 'sign' ? inputs.signs : inputs.valuation;
  if (!Number.isFinite(rate) || !Number.isFinite(quantity) || quantity <= 0 || (unit === 'sign' && !Number.isInteger(quantity))) return null;
  const total = rate * quantity / (unit === 'percent' ? 100 : unit === 'thousand' ? 1000 : 1);
  return Math.round(Math.min(max, Math.max(min, total)) * 100) / 100;
}

export function analyzeReadiness(row, pages, documents = []) {
  const fees = [], checklist = [], seen = new Set();
  const add = (list, value) => {
    const k = JSON.stringify(value);
    if (!seen.has(k) && list.length < 24) { seen.add(k); list.push(value); }
  };
  for (const page of pages) {
    const context = topics(page.title || '');
    const scoped = page.documentRole === row.role || (context.length === 1 && context[0] === row.role);
    const year = page.revision?.match(/\b(19\d\d|20\d\d)\b/)?.[0];
    const stale = page.revision && (!year || Number(year) < new Date().getFullYear() - 1);
    for (const raw of String(page.text || '').split(/\n|(?<=[.!?])\s+(?=[A-Z])/)) {
      const quote = raw.replace(/\s+/g, ' ').trim();
      if (!quote || quote.length > 450) continue;
      const named = topics(quote);
      if (named.length ? !named.includes(row.role) : !scoped) continue;
      const evidence = { quote, url: page.url, at: page.at, title: page.title, revision: page.revision };
      const rule = parseFee(quote) || (page.kind === 'Fee schedule' && /\$\s*\d/.test(quote) ? { category: 'Schedule', unit: 'manual' } : null);
      if (rule) add(fees, { ...evidence, ...rule, unit: stale || named.length > 1 || (page.pdf && !named.length) ? 'manual' : rule.unit });
      for (const [name, pattern] of Object.entries(requirements)) {
        if (!pattern.test(quote)) continue;
        const status = stale ? 'Confirm' : /\b(?:if|unless|when|may|where|depending|conditional)\b/i.test(quote) ? 'Conditional'
          : /\b(?:not|no|optional|exempt|waived|or)\b/i.test(quote) || named.length > 1 ? 'Confirm'
          : /\b(?:must|required|shall|attach|submit|provide|include)\b/i.test(quote) ? 'Required by source' : 'Confirm';
        add(checklist, { name, status, ...evidence });
      }
    }
  }
  return { documents, fees, checklist, rules: scanSignRules(pages) };
}
