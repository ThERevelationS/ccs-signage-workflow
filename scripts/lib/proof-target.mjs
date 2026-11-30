// Proof-targeted research terms. exists_unproven/judge boosts carry an exact
// proof expectation ("find the zoning resolution naming the electrical
// inspection authority"); this module turns that prose + the missing roles
// into deterministic crawl/search/link priorities. No model involvement.
const normText = (s) => String(s || '').toLowerCase().replace(/[‐-⁓]/g, '-').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();

export const ROLE_PHRASES = {
  sign_permit: ['sign permit', 'sign application', 'sign regulations', 'zoning permit'],
  zoning: ['zoning resolution', 'zoning ordinance', 'zoning inspector', 'zoning department', 'zoning commission', 'land use'],
  building: ['building permit', 'building department', 'building code', 'building inspection', 'building official'],
  electrical_permit: ['electrical permit', 'electric permit', 'electrical license', 'electrical work permit'],
  electrical_inspection: ['electrical inspection', 'electrical inspector', 'electric inspection', 'inspection authority'],
  right_of_way: ['right of way', 'right-of-way', 'driveway permit', 'road department', 'county engineer', 'street opening', 'excavation permit', 'encroachment permit'],
  historic_review: ['historic review', 'historic preservation', 'historic district', 'design review', 'landmark', 'certificate of appropriateness'],
  planning: ['planning commission', 'planning department', 'comprehensive plan'],
};

// Document types the adjudicator names when telling researchers what proof
// would settle an office. Multi-word phrases outrank the generic nouns.
const DOCUMENT_PHRASES = [
  'zoning resolution', 'zoning ordinance', 'codified ordinance', 'ordinance', 'resolution',
  'trustee minutes', 'meeting minutes', 'minutes', 'fee schedule', 'schedule of fees',
  'permit application', 'application form', 'permit form', 'zoning page', 'trustee page',
  'road policy', 'building code', 'historic preservation', 'planning document',
];

const addTerm = (map, term, weight) => {
  const t = normText(term);
  if (t.length < 3) return;
  map.set(t, Math.max(map.get(t) || 0, weight));
};

export function proofTargetFor({ finding = null, missing_roles = [] } = {}) {
  const proof = String(finding?.missing_proof || '').trim();
  const reason = String(finding?.reason || '').trim();
  const hay = normText(`${proof} ${reason}`);
  const weights = new Map();
  // Phrases explicitly present in the proof expectation are the strongest
  // signal; then role vocabulary keeps even generic recheck boosts aimed.
  for (const phrase of DOCUMENT_PHRASES) if (hay.includes(normText(phrase))) addTerm(weights, phrase, phrase.includes(' ') ? 8 : 3);
  for (const role of missing_roles || finding?.roles || []) for (const phrase of ROLE_PHRASES[role] || []) addTerm(weights, phrase, phrase.includes(' ') ? 7 : 4);
  // exists_unproven proof usually names both a document and a role. If neither
  // catalog hit (new wording), fall back to content words big enough to be a
  // useful link-text signal, but never particles/jurisdiction boilerplate.
  if (!weights.size && proof) {
    const stop = new Set(['find', 'official', 'page', 'pages', 'statement', 'explicit', 'explicitly', 'identifying', 'whether', 'naming', 'responsible', 'authority', 'office', 'permit', 'permits', 'within', 'including', 'contact', 'information', 'alternatively', 'another', 'performs', 'county', 'city', 'township', 'village', 'state', 'local']);
    for (const w of hay.split(' ')) if (w.length >= 6 && !stop.has(w)) addTerm(weights, w, 2);
  }
  const terms = [...weights.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 12).map(([term]) => term);
  const genericOnly = terms.every((t) => ['ordinance', 'resolution', 'minutes'].includes(t));
  const searchQueries = terms.filter((t) => t.includes(' ') || !genericOnly).slice(0, 4);
  if (!searchQueries.length && terms.length) searchQueries.push(...terms.slice(0, 2));
  return terms.length ? { terms, searchQueries, proof, finding_type: finding?.type || null } : null;
}

export function scoreProofTarget(target, text) {
  if (!target?.terms?.length) return 0;
  const hay = ` ${normText(text)} `;
  let score = 0;
  for (const term of target.terms) {
    if (!hay.includes(` ${term} `) && !hay.includes(term)) continue;
    score += term.includes(' ') ? Math.min(10, term.split(' ').length * 3) : 2;
  }
  return score;
}

export function proofTargetHit(target, text) {
  return scoreProofTarget(target, text) > 0;
}
