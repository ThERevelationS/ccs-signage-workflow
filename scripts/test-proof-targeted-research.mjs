// Proof-targeted research tests — pure term extraction, targeted PDF selection,
// and outcome final-phase accounting. No network/mirrors.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { proofTargetFor, scoreProofTarget } from './lib/proof-target.mjs';
import { pdfEvidence } from './lib/office-research.mjs';
import { collapseOutcomes, summarizeOutcomes } from './lib/research-outcomes.mjs';

const finding = {
  type: 'exists_unproven',
  roles: ['electrical_inspection'],
  missing_proof: 'Find the township zoning resolution or ordinance naming the electrical inspection authority, or trustee minutes identifying the electrical inspector.',
};
const target = proofTargetFor({ finding, missing_roles: finding.roles });
assert.ok(target, 'proof expectation produces a target');
assert.ok(target.terms.includes('zoning resolution'), 'document phrase is extracted verbatim as a crawl term');
assert.ok(target.terms.includes('ordinance'), 'generic ordinance document term is extracted');
assert.ok(target.terms.includes('electrical inspection'), 'role vocabulary joins the target even when phrased indirectly');
assert.ok(target.searchQueries.length >= 2, 'site search receives role/document queries');
assert.ok(scoreProofTarget(target, '2024 Zoning Resolution.pdf electrical inspection') > scoreProofTarget(target, 'welcome to the township'), 'proof-matching text outranks unrelated text');

const pdfs = pdfEvidence([
  { url: 'https://twp.example.gov/files/minutes-jan.pdf', text: 'Trustee minutes zoning resolution' },
  { url: 'https://twp.example.gov/files/random.pdf', text: 'Annual picnic flyer' },
  { url: 'https://twp.example.gov/files/electrical-permit.pdf', text: 'Electrical permit application' },
], { proofTarget: target });
assert.ok(pdfs.some((p) => p.url.includes('minutes-jan') && p.targeted), 'targeted minutes/resolution PDF is retained even without permit in filename');
assert.ok(!pdfs.some((p) => p.url.includes('random.pdf')), 'unrelated PDF without proof/permit terms is ignored');
assert.ok(pdfs.some((p) => p.url.includes('electrical-permit') && p.role === 'electrical_permit'), 'ordinary permit-PDF role evidence still works');
assert.equal(pdfs[0].targeted, true, 'targeted PDFs sort ahead for the capped PDF text reader');

const rows = [
  { outcome_id: 'a', at: 100, boost: true, phase: 'crawl', evidence_found: false, pending_extract: true },
  { outcome_id: 'a', at: 200, boost: true, phase: 'extract', evidence_found: true, pending_extract: false },
  { outcome_id: 'b', at: 150, boost: false, phase: 'crawl', evidence_found: false, pending_extract: false },
];
assert.equal(collapseOutcomes(rows).find((r) => r.outcome_id === 'a').phase, 'extract', 'extract outcome supersedes the pending crawl outcome');
const sum = summarizeOutcomes(rows, 0);
assert.equal(sum.boost.hits, 1);
assert.equal(sum.boost.hit_rate, 1);
assert.equal(sum.generic.completed, 1);
assert.equal(sum.generic.hit_rate, 0);

const src = readFileSync('scripts/permitting-local-researcher.mjs', 'utf8');
assert.ok(src.includes("'exists_unproven'") && src.includes('proof_expectation: proofExpectation || null'), 'SWE extraction fallback receives the exact proof expectation for exists_unproven');
assert.ok(src.includes('outcome_id: newOutcomeId()') && src.includes('appendResearchOutcome'), 'tier research writes structured per-target outcomes');

console.log('PASS proof-targeted-research');
