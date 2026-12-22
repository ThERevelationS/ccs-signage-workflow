// needs-review-adjudication.mjs — SWE-2.1 adjudication lane helpers.
//
// The researcher/verifier tiers prove positive evidence. They intentionally do
// NOT prove negatives: after every tier fails, an office lands in the person's
// "Needs you" ledger even when the office is a placeholder for a role that does
// not exist locally. This module builds one low-priority adjudication unit per
// office, validates the model's verdict with deterministic guards, and builds
// the exact patch that may be written. Nothing in here performs network or
// entity writes itself — the ai-auditor owns IO and read-back verification.
import { officeMatchesArchivedOffice } from './office-archive.mjs';
import { createHash } from 'node:crypto';
import { ohioCertifiedDept, kyElectricalRoster } from './rosters/certified-depts.mjs';
import { regionalProvidersFor } from '../../base44/shared/regionalProviders.mjs';

export const ADJUDICATION_PROMPT_VERSION = 'needs-review-adjudication-v5';
export const VERDICTS = ['not_applicable', 'covered_elsewhere', 'exists_unproven', 'phantom'];
export const MIN_CONFIDENCE = 0.8;
// A count-0 needs_recheck office that has gone un-judged this long is cold:
// its demote-boost re-research finished (in-flight research completes in
// hours), so remaining unexamined means the evidence path ran dry.
export const RECHECK_COLD_MS = 2 * 86400e3;

const sha1 = (v) => createHash('sha1').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');
const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const uniq = (a) => [...new Set((a || []).filter(Boolean))];
const nowIso = () => new Date().toISOString();

/** Roles not tombstoned as not-applicable/covered elsewhere. */
export const activeAuthorityRoles = (o) => (o?.authority_roles || []).filter((r) => !o?.not_applicable_roles?.[r]);

/** Resolve the office-state row for a ledger row (ledger rows carry names, not ids). */
export function officeStateForLedger(row, officeState) {
  const rows = Object.values(officeState?.offices || {});
  const exact = rows.filter((r) => r.locality_id === row.locality_id && norm(r.office_name) === norm(row.office));
  if (exact.length === 1) return exact[0];
  // Degenerate duplicate names are unsafe to adjudicate by name alone.
  return null;
}

/** Find the live office for a needs_review row; missing/archived rows are skipped. */
export function liveOfficeForLedger(row, loc, officeState) {
  const st = officeStateForLedger(row, officeState);
  const offices = loc?.offices || [];
  let office = st?.office_id ? offices.find((o) => (o.id || o.name) === st.office_id) : null;
  if (!office) {
    const matches = offices.filter((o) => norm(o.name) === norm(row.office));
    if (matches.length === 1) office = matches[0];
  }
  return office || null;
}

/** Structural facts the model may cite. Facts are deterministic inputs, not model invention. */
export function structuralFactsFor(loc, profile, countyProfile = null) {
  const facts = [];
  const county = loc?.county_name || loc?.parent_county_name || profile?.parent_county?.name || profile?.county_name || countyProfile?.name || null;
  const state = loc?.state || profile?.state || null;
  const jname = loc?.name || profile?.name || '';
  if (state === 'OH') {
    facts.push({
      key: 'ohio_bbs_certification',
      applies_to_roles: ['building', 'electrical_permit', 'electrical_inspection'],
      certified: ohioCertifiedDept(jname),
      fact: ohioCertifiedDept(jname)
        ? `${jname} is on the Ohio Board of Building Standards certified-jurisdiction roster, so building/electrical permitting is locally administered.`
        : `${jname} is not on the Ohio Board of Building Standards certified-jurisdiction roster; non-certified areas ordinarily fall to the county or state for building/electrical enforcement.`,
      source: 'Ohio Board of Building Standards certified jurisdiction roster',
    });
  }
  if (state === 'KY') {
    const ky = kyElectricalRoster();
    facts.push({ key: 'ky_dhbc_electrical', applies_to_roles: ['electrical_permit', 'electrical_inspection'], fact: ky.fact, provider: 'DHBC-certified electrical inspectors', source: ky.source, url: ky.roster_url });
  }
  for (const rp of regionalProvidersFor(county, state)) {
    facts.push({ key: `regional_provider:${rp.name}`, applies_to_roles: ['planning', 'zoning', 'sign_permit', 'historic_review'], fact: `${rp.name} is a regional provider serving ${county} County, ${state}.`, provider: rp.name, url: rp.evidence_url, source: 'regional provider registry' });
  }
  if (countyProfile) {
    facts.push({ key: 'county_profile', applies_to_roles: ['building', 'electrical_permit', 'electrical_inspection', 'planning', 'zoning', 'sign_permit', 'right_of_way', 'historic_review'], fact: `${countyProfile.name || county} County has a county jurisdiction profile${countyProfile.website_url ? ` at ${countyProfile.website_url}` : ''}.`, provider: countyProfile.name, url: countyProfile.website_url || countyProfile.permitting_url || null, source: 'county jurisdiction profile' });
  }
  return facts;
}

function slimOffice(o) {
  // contact and verified_at were dropped: nothing in the instructions, verdict
  // schema, or resolution logic reads them — they were context noise billed on
  // every adjudication. The hash is computed from raw office inputs, not this
  // serialization, so slimming never re-opens adjudication states.
  return {
    office_id: o.id || o.name,
    name: o.name,
    roles: o.authority_roles || [],
    status: o.authority_verification_status || null,
    evidence: (o.authority_evidence || []).slice(0, 5).map((e) => ({
      role: e.role || null,
      quote: e.quote || e.responsibility_quote || null,
      url: e.source_url || e.official_source_url || null,
    })).filter((e) => e.quote || e.url),
  };
}

/** Evidence context hash — a changed sibling/evidence set reopens adjudication. */
export function adjudicationHash(row, loc, office, facts) {
  return sha1({
    v: ADJUDICATION_PROMPT_VERSION,
    locality: loc?.id,
    office: office?.id || office?.name,
    roles: office?.authority_roles || [],
    missing: row?.missing_roles || [],
    evidence: (office?.authority_evidence || []).map((e) => [e.role, e.quote || e.responsibility_quote, e.source_url || e.official_source_url]),
    siblings: (loc?.offices || []).filter((o) => o !== office).map((o) => [o.id || o.name, o.name, o.authority_roles, o.authority_verification_status, (o.authority_evidence || []).length]),
    facts: facts.map((f) => [f.key, f.certified, f.provider, f.url]),
  });
}

/** Build one unit per office. The prompt gives positive evidence AND structural facts; absence of evidence must never be treated as proof of absence. */
export function buildAdjudicationUnit(row, loc, office, officeState, profile = null, countyProfile = null) {
  const facts = structuralFactsFor(loc, profile, countyProfile);
  const siblings = (loc.offices || []).filter((o) => o !== office).map(slimOffice);
  const st = officeStateForLedger(row, officeState) || {};
  const target = slimOffice(office);
  const hash = adjudicationHash(row, loc, office, facts);
  const id = `adjudicate-${sha1(`${loc.id}:${office.id || office.name}:${hash}`).slice(0, 28)}`;
  const context = {
    jurisdiction: { name: loc.name, state: loc.state, type: loc.jurisdiction_type, county: loc.county_name || loc.parent_county_name || profile?.parent_county?.name || profile?.county_name || null },
    target_office: { ...target, missing_roles: uniq(row.missing_roles), verification_attempts: row.attempts ?? st.attempts ?? null, failure_reasons: uniq(row.reasons), tiers_tried: row.tiers_tried || [] },
    sibling_offices_same_locality_record: siblings,
    structural_facts: facts,
  };
  const prompt = [
    `Classify whether this needs_review permit office is real for ${loc.name}, ${loc.state}.`,
    'You are adjudicating an office after repeated official-source research failed. This is a legal/structural classification task, not a guessing task.',
    'Choose exactly one verdict:',
    '1. not_applicable — the missing role structurally does not exist as a separate local responsibility for this jurisdiction. Use only when a provided structural fact or quoted official evidence proves the negative (examples: no local historic/design-review district or ordinance; building/electrical enforcement is not local because the jurisdiction is not certified). Never use not_applicable merely because research failed.',
    '2. covered_elsewhere — the duty exists for this jurisdiction, but a sibling office or an identified county/regional/state provider already covers it. The covering office/provider must be named and must plausibly cover at least one missing role. Never invent a provider. IMPORTANT duplicate-resolution pattern: when the record already contains a staff_verified sibling carrying exactly these roles, the target row is an unverifiable duplicate or mis-seeded variant of an office that is already proven — covering it to that verified sibling is the correct resolution, not a guess. Say so in the reason, report your honest confidence, and do not park such rows as exists_unproven: the duty is already proven covered.',
    '3. exists_unproven — the office/role may exist locally, but available evidence is insufficient. Use this whenever evidence is ambiguous or silent. This verdict causes targeted research; it does not write entity data.',
    '4. phantom — the office itself does not exist. Two distinct evidence profiles, judged differently: (a) STRUCTURAL-ARTIFACT phantom — the row itself disproves the office: a garbled scrape concatenation (person names mashed with job titles, duplicated words like "Meeting Board", page-fragment names mixing unrelated entries), a mis-seed naming a different county or jurisdiction than this record, a role assignment that is structurally incoherent (a road department issuing electrical permits, a human rights commission issuing right-of-way permits, a court-security office handling building permits), or a plain duplicate of a sibling row in the same record. For artifact rows the row is the proof — phantom is the correct verdict even though no negative can ever be certain; report your honest confidence (0.6-0.75 is normal) and say exactly what is structurally wrong with the row in the reason. (b) ABSENCE-EVIDENCE phantom — a plausible office name that repeated official-source research simply cannot find. That profile still requires high confidence, because thin research is not proof of absence; when in doubt choose exists_unproven instead. Never use phantom merely because research was thin.',
    'Hard rules: absence of evidence is not evidence of absence; do not infer from town size; do not mark right-of-way/street duties not applicable unless evidence says the jurisdiction has no such local permitting authority; do not mark historic review not applicable unless evidence proves there is no local historic district/design-review/landmark ordinance or authority; do not mark building/electrical not applicable in an Ohio BBS-certified jurisdiction; Kentucky electrical may be structurally covered by DHBC-certified inspectors rather than a city office. Ohio jurisdictions NOT on the BBS certified roster fall under county or state building/electrical enforcement by law — naming the county or state provider for those roles is structural coverage, not a guess.',
    'Evidence quotes must be copied verbatim from supplied office evidence or structural facts. If you rely on a structural fact, its key MUST appear in structural_fact_keys — a covered_elsewhere or not_applicable verdict that relies on a structural fact but omits the key is automatically rejected. In particular: an Ohio jurisdiction whose structural facts include ohio_bbs_certification with certified=false is legally covered by the county or state for building/electrical roles; when you use that cascade you MUST cite the ohio_bbs_certification key, and the covering provider must be the county or state entity.',
    'roles_resolved must contain only roles from missing_roles that this verdict classifies. PARTIAL RESOLUTION IS EXPECTED AND CORRECT: resolve only the roles your verdict genuinely covers and leave the rest out — e.g. in a non-certified Ohio jurisdiction, covered_elsewhere may resolve building+electrical_permit+electrical_inspection via the cascade while sign_permit/zoning stay unresolved (they are not part of the building cascade). Never stretch one verdict across roles it cannot prove. The covering office/provider must be a specific real entity (a county department, a state division, a named office) — never a generic description like "zoning commission" or "historic review authority"; if you cannot name the specific entity, the verdict cannot be covered_elsewhere. For exists_unproven, list the roles researchers should keep pursuing. If no role can be classified with confidence, verdict must be exists_unproven with every ambiguous missing role listed — except structural-artifact phantom rows, which should be resolved phantom at honest confidence rather than parked forever.',
    'Return JSON matching the schema exactly.',
    `CONTEXT: ${JSON.stringify(context)}`,
  ].join('\n');
  // Batch-hoistable form: the fixed rule lines are the middle of the prompt —
  // everything between the jurisdiction-specific first line and the CONTEXT
  // trailer — so they are derived from the prompt's own bytes and can never
  // drift. Adjudication is the fleet's highest-volume AI lane; a 10-unit batch
  // was paying the full rulebook ten times over.
  const promptLines = prompt.split('\n');
  const fixedRules = promptLines.slice(1, -1);
  const instructions = [
    'Classify whether each needs_review permit office is real for the jurisdiction named in that unit\'s CONTEXT. Adjudge every unit entirely independently of any other unit in the batch.',
    ...fixedRules,
    'The CONTEXT for each unit is in its data — jurisdiction, target office, sibling offices, and structural facts.',
  ].join('\n');
  return {
    id,
    prompt,
    instructions,
    data: { context },
    schema: {
      verdict: 'not_applicable|covered_elsewhere|exists_unproven|phantom',
      confidence: 'number 0..1',
      roles_resolved: ['subset of missing_roles'],
      reason: 'specific evidence-based explanation',
      evidence_quotes: ['verbatim quote or structural fact text'],
      structural_fact_keys: ['keys from structural_facts, if relied on'],
      covering_office_id: 'office_id from sibling_offices_same_locality_record or null',
      covering_office_name: 'office/provider name or null',
      covering_source_url: 'source url or null',
      proof_expectation: 'for exists_unproven: exactly what official proof researchers should find',
    },
    kind: 'needs-review-adjudication',
    meta: {
      prompt_version: ADJUDICATION_PROMPT_VERSION,
      locality_id: loc.id,
      jurisdiction: loc.name,
      state: loc.state,
      office_id: office.id || office.name,
      office_name: office.name,
      missing_roles: uniq(row.missing_roles),
      hash,
      facts,
      context,
    },
  };
}

const badEvidence = (q) => !q || String(q).trim().length < 20 || /\b(unknown|unclear|probably|likely|seems|no evidence found)\b/i.test(String(q));
const subset = (xs, ys) => (xs || []).every((x) => (ys || []).includes(x));

function siblingByIdOrName(loc, id, name) {
  const offices = loc?.offices || [];
  if (id) return offices.find((o) => (o.id || o.name) === id) || null;
  if (name) {
    const matches = offices.filter((o) => norm(o.name) === norm(name));
    if (matches.length === 1) return matches[0];
  }
  return null;
}

function structuralFactApplies(fact, roles) {
  return !fact.applies_to_roles?.length || roles.some((r) => fact.applies_to_roles.includes(r));
}

// A lead ("there is a county profile/regional provider") is not itself proof
// of coverage. Only certification/delegation facts are proof-bearing on their
// own; leads require a coverage sentence in the quoted evidence.
function proofBearingStructuralNegative(fact) {
  if (!fact) return false;
  if (fact.key === 'ky_dhbc_electrical') return true;
  if (fact.key === 'ohio_bbs_certification' && fact.certified === false) return true;
  return false;
}
function evidenceImpliesCoverage(text) {
  return /(\bissues?\b|\badministers?\b|\benforces?\b|\bperforms?\b|\bprovides?\b|\bhandles?\b|is responsible for|\binspects?\b|\breviews?\b|\bpermits?\b|\bzoning\b|building inspection|electrical inspection)/i.test(String(text || ''));
}

/**
 * Deterministic acceptance guards. Returns {ok, errors[]} — no verdict that
 * fails a guard may write or boost. The guards deliberately reject common
 * hallucination/shortcut shapes even when the prose sounds confident.
 */
export function validateAdjudicationVerdict(verdict, meta, loc) {
  const errors = [];
  const missing = uniq(meta?.missing_roles);
  const roles = uniq(verdict?.roles_resolved);
  const facts = meta?.facts || [];
  const factKeys = new Set(facts.map((f) => f.key));
  if (!verdict || typeof verdict !== 'object') errors.push('missing verdict object');
  if (!VERDICTS.includes(verdict?.verdict)) errors.push('invalid verdict');
  if (!roles.length) errors.push('roles_resolved empty');
  if (!subset(roles, missing)) errors.push('roles_resolved outside missing_roles');
  if (String(verdict?.reason || '').trim().length < 35) errors.push('reason too short or missing');
  const quotes = Array.isArray(verdict?.evidence_quotes) ? verdict.evidence_quotes.filter(Boolean) : [];
  // Ohio legal cascade (ORC 3781): a jurisdiction absent from the BBS
  // certified roster has no local building/electrical enforcement — it falls
  // to the county or the state by law. When the verdict relies on that
  // structural fact (citing its key) and names the county/state provider, the
  // fact itself is the evidence; no quotable web sentence exists because the
  // coverage is legal rather than advertised.
  const cascadeRoleSet = ['building', 'electrical_permit', 'electrical_inspection'];
  const ohCertFact0 = facts.find((f) => f.key === 'ohio_bbs_certification');
  const ohioCascade = Boolean(
    verdict?.verdict === 'covered_elsewhere'
    && ohCertFact0 && ohCertFact0.certified === false
    && roles.length && roles.every((r) => cascadeRoleSet.includes(r))
    && uniq(verdict?.structural_fact_keys).includes('ohio_bbs_certification')
    && /county|state|industrial compliance|dept\.? of commerce|division of/i.test(String(verdict?.covering_office_name || ''))
  );
  // The Ohio cascade is structural: non-certification is a roster fact and
  // the coverage is legal reality, so the model's self-reported confidence is
  // noise about the office rather than evidence about the law. Deterministic
  // guards (role set, fact citation, county/state-shaped provider) carry the
  // real weight; a 0.5 sanity floor only requires the model to lean yes.
  // Every other verdict shape keeps the full evidentiary floor.
  // Hoisted sibling resolution: a coverage verdict pointed at a staff_verified
  // sibling carrying the resolved role is proven by the verification lane's
  // own work — the quote requirement below would double-charge the proof
  // burden and becomes impossible when slim rows carry no quote text.
  const coveringSiblingEarly = verdict?.verdict === 'covered_elsewhere' ? siblingByIdOrName(loc, verdict?.covering_office_id, verdict?.covering_office_name) : null;
  const verifiedCoveringSiblingEarly = Boolean(coveringSiblingEarly && coveringSiblingEarly.authority_verification_status === 'staff_verified' && roles.some((r) => (coveringSiblingEarly.authority_roles || []).includes(r)));
  const confidence = Number(verdict?.confidence);
  // Coverage proven by a staff_verified sibling carrying the role is the
  // same kind of structural fact as the Ohio cascade: the verification lane
  // already did the evidentiary work, so the model's self-reported confidence
  // is noise about dedup semantics, not evidence about coverage. Measured
  // 2026-12-16: 92% of all v4-era rejections were strictly confidence-only,
  // and they cluster at 0.7-0.78 — honest uncertainty about a judgment the
  // deterministic record already proves. The floor there is the 0.5 sanity
  // check; quote-only coverage keeps the full evidentiary floor because
  // semantic mismatch is a real failure mode the guards cannot see.
  const structuralCoverage = ohioCascade || verifiedCoveringSiblingEarly;
  const floor = verdict?.verdict === 'exists_unproven' || structuralCoverage ? 0.5 : MIN_CONFIDENCE;
  if (verdict?.verdict !== 'phantom' && (!Number.isFinite(confidence) || confidence < floor)) errors.push(`confidence below ${floor}`);
  if (verdict?.verdict !== 'exists_unproven' && verdict?.verdict !== 'phantom' && !quotes.length && !ohioCascade && !verifiedCoveringSiblingEarly) errors.push('positive resolution requires evidence');
  for (const q of quotes) if (badEvidence(q)) errors.push('weak or non-verbatim evidence quote');
  const citedFacts = uniq(verdict?.structural_fact_keys).map((k) => facts.find((f) => f.key === k)).filter(Boolean);
  for (const k of uniq(verdict?.structural_fact_keys)) if (!factKeys.has(k)) errors.push(`unknown structural fact key ${k}`);
  if (verdict?.verdict === 'not_applicable') {
    if (!citedFacts.length && quotes.length < 1) errors.push('not_applicable requires a structural fact or verbatim official evidence');
    if (citedFacts.length && !citedFacts.some((f) => structuralFactApplies(f, roles))) errors.push('cited structural facts do not apply to resolved roles');
    const structuralNegative = citedFacts.some((f) => structuralFactApplies(f, roles) && proofBearingStructuralNegative(f));
    const quoteNegative = quotes.some((q) => evidenceImpliesCoverage(q) || /no (local )?(historic|landmark|design review|right[- ]of[- ]way|road|street)|not responsible for|does not (issue|administer|enforce|review)/i.test(String(q)));
    if (!structuralNegative && !quoteNegative) errors.push('not_applicable relies on a lead rather than proof-bearing structural evidence');
    const ohFact = facts.find((f) => f.key === 'ohio_bbs_certification');
    if (ohFact?.certified && roles.some((r) => ['building', 'electrical_permit', 'electrical_inspection'].includes(r))) {
      errors.push('Ohio certified jurisdiction cannot be not_applicable for building/electrical');
    }
    if (roles.includes('historic_review')) {
      const negativeProof = [verdict?.reason, ...quotes].join(' ');
      if (!/no (local )?(historic|landmark|design review)|no (historic|landmark|design-review) (district|ordinance|authority)|not subject to (historic|design) review/i.test(negativeProof)) {
        errors.push('historic_review not_applicable requires explicit no-district/no-authority evidence');
      }
    }
    if (roles.includes('right_of_way')) {
      const negativeProof = [verdict?.reason, ...quotes].join(' ');
      if (!/no (local )?(right[- ]of[- ]way|road|street)|county (maintains|has jurisdiction)|state (maintains|has jurisdiction)|not responsible for (right[- ]of[- ]way|roads|streets)/i.test(negativeProof)) {
        errors.push('right_of_way not_applicable requires explicit no-local-road/authority evidence');
      }
    }
  }
  if (verdict?.verdict === 'covered_elsewhere') {
    const sibling = siblingByIdOrName(loc, verdict?.covering_office_id, verdict?.covering_office_name);
    const providerFact = verdict?.covering_office_name ? facts.find((f) => f.provider && norm(f.provider) === norm(verdict.covering_office_name)) : null;
    const providerNamed = Boolean(providerFact);
    if (!sibling && !providerNamed && !ohioCascade) errors.push('covering office/provider not found in supplied siblings or structural facts');
    if (sibling && !ohioCascade) {
      // When the Ohio legal cascade applies it is the coverage proof by
      // itself — the county/state entity named often also exists as an
      // unverified sibling row in the same record, and rejecting on that
      // row's incomplete role list or missing verification would make the
      // circular dependency (sibling must be verified first) defeat the
      // legal fact. Non-cascade coverage still requires a verified,
      // role-carrying sibling exactly as before.
      if (sibling.authority_verification_status !== 'staff_verified') errors.push('covering sibling is not staff_verified');
      if (!roles.some((r) => (sibling.authority_roles || []).includes(r))) errors.push('covering sibling lacks the resolved role');
    }
    // A staff_verified sibling carrying the resolved role is coverage proof
    // in itself: the verification lane already did the evidentiary work for
    // that office, and its presence in this same locality record with the
    // role is the coverage fact. Requiring the adjudicator to re-quote the
    // sibling's evidence would double-charge the proof burden — and when the
    // sibling's row carries no quote text (slim rows, archived evidence),
    // the requirement becomes impossible rather than merely redundant.
    const verifiedCoveringSibling = verifiedCoveringSiblingEarly;
    if (!providerNamed && !ohioCascade && !verifiedCoveringSibling && !verdict?.covering_source_url && !(sibling?.authority_evidence || []).length) errors.push('coverage lacks source/evidence');
    const ohFact = facts.find((f) => f.key === 'ohio_bbs_certification');
    if (!sibling && providerFact && !ohioCascade) {
      // Non-certification proves only that the LOCAL office is absent; it does
      // not prove the named county/regional provider affirmatively does the
      // work. Coverage evidence must both carry action language and name the
      // provider (or a department inside it). A bare registry/profile sentence
      // remains only a research lead. The Ohio legal cascade is the exception:
      // there coverage is the law itself, not a claim about what a provider
      // advertises, so no permitting sentence can be required.
      const providerName = norm(providerFact.provider || verdict?.covering_office_name || '');
      const namesProvider = (q) => {
        const text = norm(q);
        return Boolean(providerName && text.includes(providerName));
      };
      const quoteCoverage = quotes.some((q) => evidenceImpliesCoverage(q) && namesProvider(q));
      const structuralProvider = providerFact.key === 'ky_dhbc_electrical' && structuralFactApplies(providerFact, roles);
      if (!quoteCoverage && !structuralProvider) errors.push('provider existence is only a lead — coverage requires a permitting/enforcement sentence naming the provider');
    }
    if (ohFact?.certified && roles.some((r) => ['building', 'electrical_permit', 'electrical_inspection'].includes(r)) && /county|state/i.test(String(verdict?.covering_office_name || ''))) {
      errors.push('Ohio certified jurisdiction building/electrical cannot be pushed to county/state');
    }
  }
  if (verdict?.verdict === 'phantom') {
    // Phantom is a positive resolution (the office row is archived), so it
    // needs the same high confidence as other writes. It is a judgment about
    // the office's existence, so it must cover every missing role — a
    // partially phantom office is incoherent. Proof of a negative cannot be
    // quotable by definition; what we require instead is a specific reason
    // recounting what research failed to find, and the no-evidence quote rule
    // is waived because there is nothing to quote.
    if (!subset(missing, roles) || roles.length !== missing.length) errors.push('phantom must resolve every missing role — partial phantom is incoherent');
    // Two very different phantom evidence profiles share this verdict.
    // Structural-artifact phantom: the row itself disproves the office —
    // a garbled scrape concatenation, a person+title fragment, a mis-seed
    // from the wrong county/jurisdiction, a role assignment that is
    // structurally incoherent, or a plain duplicate. There correctness is
    // carried by deterministic properties of the row and the record, and
    // the model's residual uncertainty is only the uncalibratable negative
    // (no real office hides behind the garble) — so a 0.5 sanity floor
    // suffices, exactly as for the Ohio cascade. Pure absence-of-evidence
    // phantom (a plausible office name that research simply cannot find)
    // is genuinely uncertain: a wrong archive strands a real office, and
    // the model's confidence is the only signal separating 'no trace
    // because it does not exist' from 'no trace because research was thin'
    // — that profile keeps the full evidentiary floor.
    const artifactReason = /garbled|concatenat|scrape|mis-?seed|duplicate|not a real office|structurally incoherent|structurally implausible|plainly not|wrong county|different county|no such (office|department|body)|mashup|fragment|person'?s name|job title/i.test(String(verdict?.reason || ''));
    const phantomFloor = artifactReason ? 0.5 : MIN_CONFIDENCE;
    if (!Number.isFinite(confidence) || confidence < phantomFloor) errors.push(artifactReason ? 'phantom requires 0.5 confidence for structural-artifact verdicts' : 'phantom requires high confidence');
    if (!/no (trace|mention|listing|record|sign)|does not exist|not (a|an) (real|actual)|duplicate|mis-?seed|no such|never existed|cannot be found|no official (page|presence|department)|artifact|garbled|concatenat|structurally incoherent|structurally implausible|plainly not|mashup|scrape fragment|wrong county|different county/i.test(String(verdict?.reason || ''))) {
      errors.push('phantom reason must state what research failed to find (no trace/duplicate/no such office)');
    }
  }
  if (verdict?.verdict === 'exists_unproven') {
    const pe = String(verdict?.proof_expectation || '').trim();
    if (pe.length < 35 || /^(find|look for|research)( more)?( information| evidence)?\.?$/i.test(pe)) errors.push('exists_unproven requires a specific proof expectation');
  }
  return { ok: errors.length === 0, errors: uniq(errors) };
}

/**
 * Build the resolution patch from CURRENT live offices. The target office is
 * never hard-deleted: if all of its roles resolve away it moves into
 * archived_offices with its full snapshot, and the active office is removed.
 */
export function buildResolutionPatch(live, targetOfficeId, verdict, { by = 'needs-review-adjudicator' } = {}) {
  const officesIn = Array.isArray(live?.offices) ? live.offices : [];
  const target = officesIn.find((o) => (o.id || o.name) === targetOfficeId);
  if (!target) return { error: 'target office missing from live record' };
  const roles = uniq(verdict.roles_resolved);
  if (!roles.length || !roles.every((r) => (target.authority_roles || []).includes(r))) return { error: 'resolved roles are not current target office roles' };
  const at = nowIso();
  const resolution = {
    na_reason: String(verdict.reason || '').slice(0, 1000),
    na_at: at,
    na_by: by,
    verdict: verdict.verdict,
    confidence: Number(verdict.confidence),
    evidence: quotesEvidence(verdict),
    covering_office: verdict.covering_office_name || verdict.covering_office_id || null,
    ...(verdict.cascade_tier ? { cascade_tier: verdict.cascade_tier } : {}),
  };
  const offices = [];
  let changed = null;
  for (const o of officesIn) {
    if ((o.id || o.name) !== targetOfficeId) { offices.push(o); continue; }
    const remaining = (o.authority_roles || []).filter((r) => !roles.includes(r));
    const notApplicable = { ...(o.not_applicable_roles || {}) };
    for (const r of roles) notApplicable[r] = resolution;
    changed = { ...o, authority_roles: remaining, not_applicable_roles: notApplicable };
    if (remaining.length) offices.push(changed);
  }
  let archived_offices = Array.isArray(live.archived_offices) ? [...live.archived_offices] : [];
  let archived = false;
  if (changed && !(changed.authority_roles || []).length) {
    archived = true;
    archived_offices.push({
      ...changed,
      retired_reason: `${verdict.verdict}: ${String(verdict.reason || '').slice(0, 300)}`,
      retired_at: at,
      retired_by: by,
    });
  }
  const office_change_log = [...(live.office_change_log || []), {
    at,
    summary: `${by}: ${verdict.verdict} resolved ${roles.join('+')} on ${target.name}${archived ? ' — office archived' : ''}`,
    office_count: offices.length,
    verified_count: offices.filter((o) => o.authority_verification_status === 'staff_verified').length,
  }].slice(-20);
  return { data: { offices, archived_offices, office_change_log }, target, changed, archived, at };
}

function quotesEvidence(verdict) {
  return (verdict.evidence_quotes || []).slice(0, 5).map((quote) => ({ quote: String(quote).slice(0, 1000), source_url: verdict.covering_source_url || null, adjudication: true, ...(verdict.cascade_tier ? { cascade_tier: verdict.cascade_tier } : {}) }));
}

/** Validate the patch against the pre-write live record before enqueue. */
export function validateResolutionPatch(live, targetOfficeId, verdict, patch) {
  const errors = [];
  const before = Array.isArray(live?.offices) ? live.offices : [];
  const after = patch?.data?.offices || [];
  const target = before.find((o) => (o.id || o.name) === targetOfficeId);
  if (!target) errors.push('target office missing before write');
  if (!patch?.data) errors.push('patch missing data');
  const beforeIds = new Set(before.map((o) => o.id || o.name));
  const afterIds = new Set(after.map((o) => o.id || o.name));
  for (const id of afterIds) if (!beforeIds.has(id)) errors.push(`write introduces new office ${id}`);
  const removed = [...beforeIds].filter((id) => !afterIds.has(id));
  if (removed.some((id) => id !== targetOfficeId)) errors.push('write removes offices other than target');
  const archivedTarget = (patch.data?.archived_offices || []).find((o) => (o.id || o.name) === targetOfficeId);
  if (removed.includes(targetOfficeId) && !archivedTarget) errors.push('target removed without archived snapshot');
  if (archivedTarget) {
    for (const r of archivedTarget.authority_roles || []) if (!(target?.authority_roles || []).includes(r)) errors.push(`archived snapshot adds role ${r}`);
    for (const r of uniq(verdict?.roles_resolved)) if (!archivedTarget.not_applicable_roles?.[r]?.verdict) errors.push(`archived snapshot lacks NA metadata for ${r}`);
  }
  const afterTarget = after.find((o) => (o.id || o.name) === targetOfficeId);
  const beforeRoles = target?.authority_roles || [];
  const afterRoles = afterTarget?.authority_roles || [];
  for (const r of afterRoles) if (!beforeRoles.includes(r)) errors.push(`write adds role ${r}`);
  const removedRoles = beforeRoles.filter((r) => !afterRoles.includes(r));
  if (!subset(removedRoles, uniq(verdict.roles_resolved))) errors.push('write removes roles outside verdict.roles_resolved');
  for (const o of after) {
    if ((o.id || o.name) === targetOfficeId) continue;
    const old = before.find((x) => (x.id || x.name) === (o.id || o.name));
    if (old && JSON.stringify({ ...old }) !== JSON.stringify({ ...o })) errors.push(`write mutates non-target office ${o.name || o.id}`);
  }
  return { ok: errors.length === 0, errors: uniq(errors) };
}

/** Choose pilot/scale targets in ledger order, skipping offices already adjudicated for the same evidence hash. */
export function adjudicationTargets({ ledgerRows = [], localities = [], officeState = {}, adjudicated = {}, limit = 20, locById = null } = {}) {
  const byId = locById || new Map(localities.map((l) => [l.id, l]));
  const out = [];
  const seen = new Set();
  // Ledger order is volatile (the verifier re-sorts by current attempt count).
  // The pilot cap must name a stable population, so adjudicate in deterministic
  // locality/office order instead of whichever 20 happen to sort first today.
  const rows = [...ledgerRows].sort((a, b) => String(a.locality_id).localeCompare(String(b.locality_id)) || String(a.office).localeCompare(String(b.office)));
  for (const row of rows) {
    if (out.length >= limit) break;
    const loc = byId.get(row.locality_id);
    if (!loc || loc.duplicate_of) continue;
    const office = liveOfficeForLedger(row, loc, officeState);
    if (!office) continue;
    // needs_recheck offices are adjudicable once they are inside the recycling
    // pipeline — a failed guided round is precisely the case this lane exists
    // for, and the recycler reuses a confirmed exists_unproven verdict's boost
    // as round two. The state record must prove pipeline membership so a
    // freshly demoted office still on the evidence path is never adjudicated
    // out from under active verification.
    // Cold count-0 rechecks are the exception that proves the rule: an office
    // demoted long ago whose demote-boost re-research ran dry enters neither
    // recycling (round attachment requires a prior round) nor adjudication
    // (the pipeline-membership gate) — a catch-22 that froze ~990 offices in
    // complete darkness. Once the office has gone un-judged for days the
    // evidence path is definitionally cold, and adjudication is its only
    // completion route.
    const officeStatus = office.authority_verification_status || '';
    if (officeStatus !== 'needs_verification') {
      if (officeStatus !== 'needs_recheck') continue;
      const stRec = officeStateForLedger(row, officeState);
      if (!stRec || stRec.recycle_active) continue;
      const roundCount = Number(stRec.recycle_count) || 0;
      if (roundCount >= 1) {
        if (stRec.recycle_outcome !== 'failed') continue;
      } else if (Date.now() - (Date.parse(stRec.last_at || 0) || 0) < RECHECK_COLD_MS) continue;
    }
    // Rows already resolved into the archive must never be adjudicated again.
    // Ids are stripped before matching on purpose: positional scan ids are
    // recycled as rebuilds reindex, so a bare id collision is a different
    // office wearing a dead row's slot — but a name+role-overlap match means
    // the archive already holds this exact office's resolution and only
    // mirror divergence or a positional rebuild resurrected the row.
    const archiveAware = (loc.archived_offices || []).some((a) => officeMatchesArchivedOffice({ ...office, id: null }, { ...a, id: null }));
    if (archiveAware) continue;
    const oid = office.id || office.name;
    const key = `${loc.id}:${oid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const facts = structuralFactsFor(loc, null, null);
    const hash = adjudicationHash(row, loc, office, facts);
    const prior = adjudicated[key];
    // Skip only offices whose adjudication actually landed (confirmed) or that
    // exhausted retries. A rejected verdict is a prompt-compliance failure, not
    // an answer — those offices must be re-tried or they never leave the list.
    // Attempts are scoped to the prompt version that produced them: an office
    // adjudicated under an older verdict taxonomy/prompt was never judged by
    // the current rules, so a version bump reopens it exactly once per version
    // instead of needing manual budget resets.
    const pvAttempts = prior?.pv === ADJUDICATION_PROMPT_VERSION ? (prior?.attempts || 0) : 0;
    const pvInfra = prior?.pv === ADJUDICATION_PROMPT_VERSION ? (prior?.infra_attempts || 0) : 0;
    if (prior?.hash === hash && (prior.confirmed || pvAttempts >= 3 || pvInfra >= 6)) continue;
    // The hopelessness cap binds only while nothing changed. Three no-evidence
    // adjudications of the SAME context is the measured point of diminishing
    // returns (fleet history: 96% of resolutions on attempt one, under 1% on
    // attempt three), but a changed hash means research delivered something
    // new — and the targeted-proof campaigns exist precisely to put the
    // missing proof into the next adjudication. Re-adjudicating then is the
    // designed completion of the loop, not blind retry: the reopen rate is
    // bounded by evidence production, and total lifetime attempts stay
    // backstopped so a churning context can never loop forever.
    if (!prior?.confirmed && pvInfra >= 6) continue;
    if (!prior?.confirmed && pvAttempts >= 5) continue;
    out.push({ row, loc, office, key, hash, prior });
  }
  return out;
}
