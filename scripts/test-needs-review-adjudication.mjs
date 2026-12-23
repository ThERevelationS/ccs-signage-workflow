// Pure KATs for the needs-review adjudication lane — no network, no mirrors.
import assert from 'node:assert';
import { ADJUDICATION_PROMPT_VERSION,
  activeAuthorityRoles,
  adjudicationTargets,
  buildAdjudicationUnit,
  buildResolutionPatch,
  retainSparseOffice,
  structuralFactsFor,
  validateAdjudicationVerdict,
  validateResolutionPatch,
} from './lib/needs-review-adjudication.mjs';

let checks = 0;
const ok = (cond, msg) => { checks++; assert.ok(cond, msg); };

const loc = {
  id: 'L1', name: 'Brimfield township', state: 'OH', county_name: 'Portage County', jurisdiction_type: 'township',
  offices: [
    { id: 'target', name: 'Electrical inspection office', authority_roles: ['electrical_inspection'], authority_verification_status: 'needs_verification', authority_evidence: [] },
    { id: 'county', name: 'Portage County Building Department', authority_roles: ['building', 'electrical_inspection'], authority_verification_status: 'staff_verified', authority_evidence: [{ quote: 'The county building department performs electrical inspections in unincorporated townships.', source_url: 'https://county.example/electrical' }] },
  ],
};
const row = { locality_id: 'L1', jurisdiction: 'Brimfield township, OH', office: 'Electrical inspection office', missing_roles: ['electrical_inspection'], reasons: ['no_quote'], attempts: 26, tiers_tried: [1, 2, 3, 4] };
const officeState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_verification' } } };
const unit = buildAdjudicationUnit(row, loc, loc.offices[0], officeState);

ok(unit.id.startsWith('adjudicate-'), 'unit uses the low-priority adjudicate lane prefix');
ok(unit.prompt.includes('absence of evidence is not evidence of absence'), 'prompt bans proving negatives from silence');
ok(unit.prompt.includes('Do not infer') || unit.prompt.includes('do not infer'), 'prompt bans inference');
ok(unit.meta.missing_roles.includes('electrical_inspection'), 'unit meta carries missing roles');
ok(Array.isArray(unit.meta.facts) && unit.meta.facts.some((f) => f.key === 'ohio_bbs_certification'), 'Ohio BBS structural fact is supplied');

const validCover = {
  verdict: 'covered_elsewhere', confidence: 0.92, roles_resolved: ['electrical_inspection'],
  reason: 'The verified county building department evidence states that it performs electrical inspections in unincorporated townships.',
  evidence_quotes: ['The county building department performs electrical inspections in unincorporated townships.'],
  structural_fact_keys: [], covering_office_id: 'county', covering_office_name: 'Portage County Building Department', covering_source_url: 'https://county.example/electrical', proof_expectation: null,
};
ok(validateAdjudicationVerdict(validCover, unit.meta, loc).ok, 'valid sibling-covered verdict passes all guards');

for (const [name, mutate, expect] of [
  ['low confidence', (v) => { v.confidence = 0.6; v.covering_office_id = 'target'; v.covering_office_name = 'Electrical inspection office'; }, 'confidence'],
  ['role outside missing set', (v) => { v.roles_resolved = ['building']; }, 'outside missing_roles'],
  ['invented covering office', (v) => { v.covering_office_id = 'missing'; v.covering_office_name = 'Missing County Office'; }, 'not found'],
  ['unverified covering sibling', (v) => { v.covering_office_id = 'target'; v.covering_office_name = 'Electrical inspection office'; }, 'staff_verified'],
  ['generic weak evidence', (v) => { v.evidence_quotes = ['No evidence found']; }, 'weak'],
]) {
  const v = JSON.parse(JSON.stringify(validCover)); mutate(v);
  const r = validateAdjudicationVerdict(v, unit.meta, loc);
  ok(!r.ok && r.errors.join(' ').includes(expect), `covered verdict rejected: ${name}`);
}

// Ohio certified jurisdictions cannot wave away local building/electrical.
const certifiedLoc = { ...loc, name: 'Cleveland', offices: JSON.parse(JSON.stringify(loc.offices)) };
const certifiedFacts = structuralFactsFor(certifiedLoc, null, null);
ok(certifiedFacts.find((f) => f.key === 'ohio_bbs_certification')?.certified === true, 'test fixture: Cleveland is Ohio BBS certified');
const certifiedMeta = { ...unit.meta, facts: certifiedFacts, missing_roles: ['building'] };
const ohioNA = {
  verdict: 'not_applicable', confidence: 0.95, roles_resolved: ['building'], reason: 'The city supposedly has no building office because none was found after research.',
  evidence_quotes: ['Cleveland is on the Ohio Board of Building Standards certified-jurisdiction roster, so building/electrical permitting is locally administered.'],
  structural_fact_keys: ['ohio_bbs_certification'], covering_office_id: null, covering_office_name: null, covering_source_url: null, proof_expectation: null,
};
const ohioCheck = validateAdjudicationVerdict(ohioNA, certifiedMeta, certifiedLoc);
ok(!ohioCheck.ok && ohioCheck.errors.join(' ').includes('certified jurisdiction'), 'Ohio certified building/electrical not_applicable is hard-rejected');

// Historic review needs explicit negative evidence — silence is not enough.
const histMeta = { ...unit.meta, missing_roles: ['historic_review'] };
const histNA = { ...ohioNA, roles_resolved: ['historic_review'], evidence_quotes: ['No evidence was found after repeated searches.'], structural_fact_keys: [] };
const histCheck = validateAdjudicationVerdict(histNA, histMeta, loc);
ok(!histCheck.ok && histCheck.errors.join(' ').includes('historic_review'), 'historic not_applicable rejected without explicit no-district/no-authority evidence');
const histGood = { ...histNA, reason: 'The township zoning resolution states there is no local historic district, landmark commission, or design review authority.', evidence_quotes: ['The township zoning resolution states there is no local historic district, landmark commission, or design review authority.'] };
ok(validateAdjudicationVerdict(histGood, histMeta, loc).ok, 'historic not_applicable accepted only with explicit negative evidence');

// Kentucky electrical is structurally covered by DHBC-certified inspectors.
const kyLoc = { ...loc, name: 'Smallville city', state: 'KY', county_name: 'Grant County' };
const kyFacts = structuralFactsFor(kyLoc, null, null);
const kyMeta = { ...unit.meta, facts: kyFacts, missing_roles: ['electrical_inspection'] };
const kyNA = { ...ohioNA, roles_resolved: ['electrical_inspection'], reason: 'Kentucky electrical inspections are performed by state-certified electrical inspectors licensed by DHBC rather than a separate city office.', evidence_quotes: [kyFacts.find((f) => f.key === 'ky_dhbc_electrical').fact], structural_fact_keys: ['ky_dhbc_electrical'] };
ok(validateAdjudicationVerdict(kyNA, kyMeta, kyLoc).ok, 'KY DHBC structural fact can resolve local electrical office coverage/applicability');

// Regional-provider existence is a research lead, not proof it administers
// the missing permit role. The guard demands a coverage sentence.
const providerFacts = structuralFactsFor({ ...loc, county_name: 'Ashtabula County' }, null, null);
const provider = providerFacts.find((f) => f.key.startsWith('regional_provider:'))?.provider;
if (provider) {
  const leadOnly = { ...validCover, covering_office_id: null, covering_office_name: provider, covering_source_url: null, evidence_quotes: [`${provider} is a regional provider serving Ashtabula County, OH.`], structural_fact_keys: [providerFacts.find((f) => f.provider === provider).key] };
  const leadCheck = validateAdjudicationVerdict(leadOnly, { ...unit.meta, facts: providerFacts }, loc);
  ok(!leadCheck.ok && leadCheck.errors.join(' ').includes('only a lead'), 'regional provider existence alone is rejected as coverage proof');
  const affirmative = { ...leadOnly, evidence_quotes: [`${provider} reviews subdivision and zoning applications for member townships.`] };
  ok(validateAdjudicationVerdict(affirmative, { ...unit.meta, facts: providerFacts }, loc).ok, 'provider-specific action evidence can support coverage');
} else ok(false, 'test fixture: Ashtabula has a regional provider');

// A non-certified Ohio township is evidence that the LOCAL building office is
// absent; it is not evidence that the county affirmatively covers the role.
const countyFacts = structuralFactsFor({ ...loc, name: 'Blendon township', county_name: 'Franklin County' }, { name: 'Blendon township', type: 'township', state: 'OH' }, { name: 'Franklin County', type: 'county', state: 'OH', website_url: 'https://development.franklincountyohio.gov/' });
const countyCover = { ...validCover, covering_office_id: null, covering_office_name: 'Franklin County', evidence_quotes: ['Blendon township is not on the Ohio Board of Building Standards certified-jurisdiction roster; non-certified areas ordinarily fall to the county or state for building/electrical enforcement.', 'Franklin County has a county jurisdiction profile at https://development.franklincountyohio.gov/.'], structural_fact_keys: ['ohio_bbs_certification', 'county_profile'] };
const countyMeta = { ...unit.meta, facts: countyFacts, missing_roles: ['building'] };
ok(validateAdjudicationVerdict({ ...countyCover, roles_resolved: ['building'] }, countyMeta, loc).ok, 'Ohio legal cascade accepts non-certified coverage of building by the county');
// The cascade is structural — correctness is carried by the deterministic
// guards (roster, role set, citation, provider shape), so the confidence
// floor is a 0.5 sanity check, not the evidentiary 0.8. Anything outside the
// cascade shape keeps the full floor and the full evidentiary demand.
ok(validateAdjudicationVerdict({ ...countyCover, roles_resolved: ['building'], confidence: 0.6 }, countyMeta, loc).ok, 'cascade verdict at 0.6 confidence is accepted — the law is not uncertain');
ok(!validateAdjudicationVerdict({ ...countyCover, roles_resolved: ['building'], confidence: 0.3 }, countyMeta, loc).ok, 'cascade verdict below the 0.5 sanity floor is still rejected');
ok(!validateAdjudicationVerdict({ ...countyCover, roles_resolved: ['building', 'sign_permit'], confidence: 0.9 }, { ...countyMeta, missing_roles: ['building', 'sign_permit'] }, loc).ok, 'sign_permit in roles breaks the cascade — evidentiary rules return');
ok(!validateAdjudicationVerdict({ ...countyCover, roles_resolved: ['building'], structural_fact_keys: [], confidence: 0.9 }, countyMeta, loc).ok, 'uncited cascade is no cascade — full evidence rules apply');
ok(!validateAdjudicationVerdict({ ...countyCover, roles_resolved: ['building'], covering_office_name: 'Bob the builder', confidence: 0.9 }, countyMeta, loc).ok, 'non-county/state provider shape breaks the cascade');

// Phantom tiering: a structural-artifact verdict (garbled scrape row, mis-seed,
// incoherent role assignment) is disproved by deterministic properties of the
// row itself — the confidence floor is a 0.5 sanity check, mirroring the
// cascade. Missing evidence alone cannot retire a record.
const phantomBase = {
  verdict: 'phantom', confidence: 0.7, roles_resolved: ['electrical_inspection'],
  reason: "The row 'SuleskyKaren Goaziou ClerkGreg Auger Zoning Inspector' is a garbled concatenation of scraped page fragments — no such office exists.",
  evidence_quotes: [], structural_fact_keys: [], covering_office_id: null, covering_office_name: null, covering_source_url: null, proof_expectation: null,
};
ok(validateAdjudicationVerdict(phantomBase, unit.meta, loc).ok, 'structural-artifact phantom at 0.7 confidence is accepted — the row disproves itself');
ok(validateAdjudicationVerdict({ ...phantomBase, confidence: 0.5 }, unit.meta, loc).ok, 'structural-artifact phantom at the 0.5 sanity floor is accepted');
ok(!validateAdjudicationVerdict({ ...phantomBase, confidence: 0.3 }, unit.meta, loc).ok, 'structural-artifact phantom below the sanity floor is still rejected');
const absencePhantom = { ...phantomBase, reason: 'Repeated official-source research found no trace of this office on any township page.', confidence: 0.7 };
ok(!validateAdjudicationVerdict(absencePhantom, unit.meta, loc).ok, 'pure absence-of-evidence phantom at 0.7 is still rejected — research depth is genuinely uncertain');
ok(!validateAdjudicationVerdict({ ...absencePhantom, confidence: 1 }, unit.meta, loc).ok, 'even certainty cannot turn missing evidence into a phantom');
const retained = retainSparseOffice(absencePhantom, unit.meta, loc);
ok(retained.verdict === 'exists_unproven' && validateAdjudicationVerdict(retained, unit.meta, loc).ok, 'no trace becomes targeted follow-up');
ok(buildResolutionPatch(loc, unit.meta.office_id, absencePhantom).error, 'no trace cannot archive at the write boundary');
ok(retainSparseOffice(phantomBase, unit.meta, loc).verdict === 'exists_unproven', 'an unsupported model claim of garbling is not a structural match');
const incoherentRole = { ...phantomBase, reason: 'A Road Department issuing electrical permits is structurally incoherent; the seed is plainly a mis-seed.', confidence: 0.65 };
ok(validateAdjudicationVerdict(incoherentRole, unit.meta, loc).ok, 'role-incoherence mis-seed reasoning at 0.65 is accepted');
// The tiered floor never waives the other phantom guards.
ok(!validateAdjudicationVerdict({ ...phantomBase, roles_resolved: [] }, unit.meta, loc).ok, 'artifact phantom with empty roles is still rejected');
ok(!validateAdjudicationVerdict({ ...phantomBase, reason: 'I could not find anything about this office at alllll', confidence: 0.7 }, unit.meta, loc).ok, 'vacuous phantom reason is still rejected regardless of confidence tier');

// Coverage pointed at a staff_verified sibling carrying the role needs no
// further quote evidence — the verification lane already did that work; the
// sibling's presence in this record with the role is the coverage fact.
const verifiedSiblingCover = { ...validCover, evidence_quotes: [], covering_source_url: null };
ok(validateAdjudicationVerdict(verifiedSiblingCover, unit.meta, loc).ok, 'coverage by a staff_verified role-carrying sibling needs no re-quoted evidence');
const unverifiedSiblingCover = { ...verifiedSiblingCover, covering_office_name: 'Electrical inspection office', covering_office_id: 'target' };
ok(!validateAdjudicationVerdict(unverifiedSiblingCover, unit.meta, loc).ok, 'coverage pointed at the unverified target itself is still rejected');

// Coverage proven by a staff_verified sibling is structural — the model's
// confidence about dedup semantics is noise, so the floor is the 0.5 sanity
// check. Quote-only coverage keeps the full floor.
ok(validateAdjudicationVerdict({ ...validCover, confidence: 0.72, evidence_quotes: [] }, unit.meta, loc).ok, 'verified-sibling coverage at 0.72 confidence is accepted — the sibling is the proof');
ok(validateAdjudicationVerdict({ ...validCover, confidence: 0.5, evidence_quotes: [] }, unit.meta, loc).ok, 'verified-sibling coverage at the 0.5 sanity floor is accepted');
ok(!validateAdjudicationVerdict({ ...validCover, confidence: 0.3, evidence_quotes: [] }, unit.meta, loc).ok, 'verified-sibling coverage below the sanity floor is still rejected');
// A covering provider with no verified sibling and no quotes at all cannot pass regardless of confidence tier.
ok(!validateAdjudicationVerdict({ ...validCover, confidence: 0.72, evidence_quotes: [], covering_office_id: 'nonexistent', covering_office_name: 'Nonexistent Office' }, unit.meta, loc).ok, 'invented-provider coverage at 0.72 is still rejected');

// exists_unproven must name exactly what proof researchers need.
const unproven = { verdict: 'exists_unproven', confidence: 0.9, roles_resolved: ['electrical_inspection'], reason: 'Evidence is ambiguous: the township has electrical permit references but no sentence naming the inspecting office.', evidence_quotes: [], structural_fact_keys: [], covering_office_id: null, covering_office_name: null, covering_source_url: null, proof_expectation: 'Find an official township or county page/PDF sentence naming the office or certified inspector responsible for electrical inspections in Brimfield township.' };
ok(validateAdjudicationVerdict(unproven, unit.meta, loc).ok, 'exists_unproven accepted with a specific proof expectation');
const badUnproven = { ...unproven, proof_expectation: 'Find more information' };
ok(!validateAdjudicationVerdict(badUnproven, unit.meta, loc).ok, 'generic proof expectation is rejected');

// Patch construction: role is removed, tombstone metadata written, office is
// archived rather than hard-deleted when no applicable roles remain.
const patch = buildResolutionPatch(loc, 'target', validCover);
ok(!patch.error, 'resolution patch builds');
ok(patch.archived === true, 'single-role placeholder is archived, not deleted');
ok(patch.data.offices.length === 1 && patch.data.offices[0].id === 'county', 'active offices retain only the covering sibling');
ok(patch.data.archived_offices.some((o) => o.id === 'target' && o.not_applicable_roles?.electrical_inspection?.verdict === 'covered_elsewhere'), 'archived snapshot carries reversal metadata');
ok(patch.data.office_change_log.at(-1).summary.includes('covered_elsewhere'), 'declared office_change_log records the resolution');
ok(validateResolutionPatch(loc, 'target', validCover, patch).ok, 'resolution patch passes write-time structural validation');

// A mutated patch is rejected before enqueue.
const badPatch = JSON.parse(JSON.stringify(patch));
badPatch.data.offices[0].contact_phone = '555-0100';
ok(!validateResolutionPatch(loc, 'target', validCover, badPatch).ok, 'patch guard rejects non-target office mutation');
const roleAdd = JSON.parse(JSON.stringify(patch));
roleAdd.data.archived_offices[0].authority_roles = ['sign_permit'];
ok(!validateResolutionPatch(loc, 'target', validCover, roleAdd).ok, 'patch guard rejects adding back unrelated roles');

ok(activeAuthorityRoles({ authority_roles: ['building', 'zoning'], not_applicable_roles: { building: { verdict: 'not_applicable' } } }).join(',') === 'zoning', 'activeAuthorityRoles excludes NA tombstones');

// Target selection resolves ledger names through office-state and skips prior
// verdicts for the same evidence hash.
const targets = adjudicationTargets({ ledgerRows: [row], localities: [loc], officeState, adjudicated: {}, limit: 20 });
ok(targets.length === 1 && targets[0].office.id === 'target', 'ledger row resolves to the live target office');
const verifiedLoc = JSON.parse(JSON.stringify(loc)); verifiedLoc.offices[0].authority_verification_status = 'staff_verified';
ok(adjudicationTargets({ ledgerRows: [row], localities: [verifiedLoc], officeState, adjudicated: {}, limit: 20 }).length === 0, 'verified offices are not adjudicated as needs_review');

// Retry semantics: a confirmed resolution skips re-adjudication, but a REJECTED
// verdict must be retried (up to 3 attempts) — rejection is prompt-compliance
// failure, not an answer. Without this the needs-you list never drains.
const targetHash = targets[0].hash;
const confirmedPrior = { [`${loc.id}:target`]: { hash: targetHash, verdict: 'not_applicable', confirmed: true, attempts: 1 } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [loc], officeState, adjudicated: confirmedPrior, limit: 20 }).length === 0, 'confirmed resolution is not re-adjudicated');
const rejectedPrior = { [`${loc.id}:target`]: { hash: targetHash, verdict: 'not_applicable', action: 'rejected', confirmed: false, attempts: 1 } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [loc], officeState, adjudicated: rejectedPrior, limit: 20 }).length === 1, 'rejected verdict is retried');
const exhaustedPrior = { [`${loc.id}:target`]: { hash: targetHash, verdict: 'not_applicable', action: 'rejected', confirmed: false, attempts: 3, pv: ADJUDICATION_PROMPT_VERSION } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [loc], officeState, adjudicated: exhaustedPrior, limit: 20 }).length === 0, 'three failed attempts stay in needs_review without further retry');
// Attempt counters are scoped to the prompt version that produced them: an
// entry from an older adjudication regime never consumed budget under the
// current rules, so a prompt-version bump reopens the office exactly once.
const legacyPrior = { [`${loc.id}:target`]: { hash: targetHash, verdict: 'not_applicable', action: 'rejected', confirmed: false, attempts: 3, pv: 'needs-review-adjudication-v1' } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [loc], officeState, adjudicated: legacyPrior, limit: 20 }).length === 1, 'attempts burned under an older prompt version do not count — version bump reopens');
const noPvPrior = { [`${loc.id}:target`]: { hash: targetHash, verdict: 'not_applicable', action: 'rejected', confirmed: false, attempts: 3 } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [loc], officeState, adjudicated: noPvPrior, limit: 20 }).length === 1, 'entries predating version tracking are treated as legacy — reopened');

// Evidence-churn reopen: the 3-attempt cap binds only while the context is
// unchanged. A changed hash means research delivered something new — the
// targeted-proof campaigns exist precisely to put missing proof into the next
// adjudication — so the office reopens up to a lifetime backstop of five.
const churnedLoc = JSON.parse(JSON.stringify(loc));
churnedLoc.offices[0].authority_evidence = [{ role: 'zoning', quote: 'The township zoning resolution is administered by the zoning inspector.', source_url: 'https://example.test/zoning' }];
const churnedHash = adjudicationTargets({ ledgerRows: [row], localities: [churnedLoc], officeState, adjudicated: {}, limit: 20 })[0]?.hash;
ok(churnedHash && churnedHash !== targetHash, 'test fixture: new evidence changes the adjudication hash');
ok(adjudicationTargets({ ledgerRows: [row], localities: [churnedLoc], officeState, adjudicated: exhaustedPrior, limit: 20 }).length === 1, 'capped office reopens when the evidence hash changes');
const fivePrior = { [`${loc.id}:target`]: { hash: targetHash, verdict: 'not_applicable', action: 'rejected', confirmed: false, attempts: 5, pv: ADJUDICATION_PROMPT_VERSION } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [churnedLoc], officeState, adjudicated: fivePrior, limit: 20 }).length === 0, 'lifetime backstop: five attempts never reopen even on evidence churn');

// exists_unproven is inherently uncertain — the strict 0.8 confidence floor is
// for positive resolutions only; a low-confidence unproven verdict still yields
// a well-targeted research boost.
const lowConfUnproven = { verdict: 'exists_unproven', confidence: 0.55, roles_resolved: ['electrical_inspection'], reason: 'No official evidence found either way after exhaustive tier research across all sources.', proof_expectation: 'Find the township zoning resolution or county record naming the electrical inspection authority for this exact jurisdiction.' };
ok(validateAdjudicationVerdict(lowConfUnproven, unit.meta, loc).ok, 'exists_unproven passes at 0.55 confidence');
// The 0.8 floor is no longer uniform for positive resolutions: structurally
// proven coverage (verified sibling, Ohio cascade) carries a 0.5 sanity floor
// while quote-only coverage keeps the full evidentiary floor — the tiering
// tests above pin each boundary.
ok(validateAdjudicationVerdict({ ...validCover, confidence: 0.55, evidence_quotes: [] }, unit.meta, loc).ok, 'structurally proven coverage passes at 0.55 — verification did the evidentiary work');

// needs_recheck offices: adjudicable only once inside the recycling pipeline.
// The recycler's round-two reuse reads this lane's verdicts, so a recheck
// office that never reaches adjudication can never complete — but a freshly
// demoted office still on the evidence path must never be short-circuited.
const recheckLoc = JSON.parse(JSON.stringify(loc));
recheckLoc.offices[0].authority_verification_status = 'needs_recheck';
const failedRoundState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_recheck', recycle_count: 1, recycle_outcome: 'failed' } } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [recheckLoc], officeState: failedRoundState, adjudicated: {}, limit: 20 }).length === 1, 'recheck office with a failed guided round is adjudication-eligible');
const finalFailedState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_recheck', recycle_count: 2, recycle_outcome: 'failed' } } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [recheckLoc], officeState: finalFailedState, adjudicated: {}, limit: 20 }).length === 1, 'final-failed recheck office stays adjudication-eligible (terminal verdicts still resolve it)');
const freshDemotionState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_recheck', last_at: new Date().toISOString() } } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [recheckLoc], officeState: freshDemotionState, adjudicated: {}, limit: 20 }).length === 0, 'freshly demoted recheck office without a failed round is not adjudicated');
const coldDemotionState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_recheck', last_at: new Date(Date.now() - 3 * 86400e3).toISOString() } } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [recheckLoc], officeState: coldDemotionState, adjudicated: {}, limit: 20 }).length === 1, 'cold count-0 recheck office IS adjudication-eligible (catch-22 escape)');
const borderlineDemotionState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_recheck', last_at: new Date(Date.now() - 1 * 86400e3).toISOString() } } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [recheckLoc], officeState: borderlineDemotionState, adjudicated: {}, limit: 20 }).length === 0, 'count-0 recheck judged yesterday is not yet cold');
const activeRoundState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_recheck', recycle_count: 1, recycle_outcome: 'failed', recycle_active: { boost_id: 'b1', round: 2 } } } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [recheckLoc], officeState: activeRoundState, adjudicated: {}, limit: 20 }).length === 0, 'recheck office mid-round is not adjudicated');
const passedState = { offices: { 'L1:target': { locality_id: 'L1', office_id: 'target', office_name: 'Electrical inspection office', status: 'needs_recheck', recycle_count: 1, recycle_outcome: 'passed' } } };
ok(adjudicationTargets({ ledgerRows: [row], localities: [recheckLoc], officeState: passedState, adjudicated: {}, limit: 20 }).length === 0, 'recheck office with a passed round is not adjudicated');

console.log(`PASS needs-review-adjudication — ${checks} checks, 0 failures`);
