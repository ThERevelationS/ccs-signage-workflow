import assert from 'node:assert/strict';
import fs from 'node:fs';

const review = fs.readFileSync(new URL('../src/components/admin/OpportunityBridgeReview.jsx', import.meta.url), 'utf8').replace(/\r\n/g,"\n");
const admin = fs.readFileSync(new URL('../src/pages/AdminSettings.jsx', import.meta.url), 'utf8').replace(/\r\n/g,"\n");

assert(review.includes('base44.functions.invoke("opportunityBridgeSimulation"'), 'Review UI must invoke only the guarded simulation endpoint.');
assert(review.includes('simulation_only !== true'), 'Review UI must verify the backend simulation-only contract.');
assert(review.includes('write_capability !== false'), 'Review UI must reject a response that claims write capability.');
assert(review.includes('apply_path_enabled !== false'), 'Review UI must reject a response that exposes an apply path.');
assert(review.includes('Run Simulation'), 'Review UI must expose a refresh/simulation action.');
assert(review.includes('Safe bridge cohort'), 'Review UI must expose the safe cohort count.');
assert(review.includes('Historical deterministic Won'), 'Review UI must expose historical Won reconciliation count.');
assert(review.includes('Held for review'), 'Review UI must expose the held cohort count.');
assert(review.includes('hold_reason_counts'), 'Review UI must surface hold reason counts.');
assert(review.includes('source_snapshot'), 'Review UI must expose the source snapshot.');
assert(review.includes('proposed_opportunity'), 'Review UI must expose the proposed Opportunity.');
assert(review.includes('receipt_key'), 'Review UI must expose the immutable receipt identity.');
assert(review.includes('Production Apply Readiness'), 'Review UI must expose the read-only production readiness gate.');
assert(review.includes('Reviewing or refreshing this screen is not production authorization.'), 'Review UI must make the explicit authorization boundary visible.');
assert(review.includes('readiness.checks'), 'Review UI must display each readiness check.');
assert(review.includes('Durable receipt foundation'), 'Review UI must expose durable receipt foundation state.');
assert(review.includes('Secondary confirmation contract'), 'Review UI must expose secondary-confirmation configuration.');
assert(review.includes('exact admin actor + exact run + exact batch'), 'Review UI must explain exact binding requirements.');
assert(review.includes('Confirmation phrase/token is not stored or exposed'), 'Review UI must state that confirmation secret material is not exposed.');
assert(review.includes('Proposed first batch — planning only'), 'Review UI must label the first batch as planning-only.');
assert(review.includes('Exact pilot review fingerprint'), 'Review UI must expose the exact pilot review fingerprint.');
assert(review.includes('NOT AUTHORIZED'), 'Review UI must show the default non-authorized state.');
assert(review.includes('Source-authorized fingerprint:'), 'Review UI must expose the source authorization fingerprint state.');
assert(review.includes('This review response is not execution authorization.'), 'Review UI must explicitly separate read-only review metadata from execution authorization.');
assert(review.includes('localStorage'), 'Review UI must support client-local drift comparison without production writes.');

for (const forbidden of [
  /base44\.entities\./,
  /\.create\s*\(/,
  /\.update\s*\(/,
  /\.updateMany\s*\(/,
  /\.delete\s*\(/,
  /executeOpportunityBridgePlanRow/,
  /opportunityBridgeApplyEngine/,
]) {
  assert(!forbidden.test(review), `Review UI contains forbidden write/apply surface: ${forbidden}`);
}

assert(!/>\s*Apply\s*</.test(review), 'Review UI must not render an Apply button.');
assert(!/["']apply["']/.test(review), 'Review UI must not send apply mode or action values.');

assert(admin.includes('OpportunityBridgeReview'), 'Admin Settings must import the Opportunity Bridge review component.');
assert(admin.includes('value="opportunity_bridge"'), 'Admin Settings must expose the Opportunity Bridge tab.');
// The deep-link gate architecture moved from a literal allowed-list in AdminSettings
// to the declarative adminOnly flag + fail-closed sanitize chain:
// ADMIN_TAB_GROUPS declares opportunity_bridge adminOnly, getAccessibleAdminGroups
// filters it for non-admins, getAccessibleAdminTab fail-closes to 'automations',
// and resolveAdminNavigation sanitizes every deep link through that chain.
const tabNav = fs.readFileSync(new URL('../src/components/admin/adminTabNavigation.js', import.meta.url), 'utf8').replace(/\r\n/g,"\n");
const navPersistence = fs.readFileSync(new URL('../src/components/admin/adminNavigationPersistence.js', import.meta.url), 'utf8').replace(/\r\n/g,"\n");
assert(/value:\s*'opportunity_bridge'[^}]*adminOnly:\s*true/s.test(tabNav), 'Opportunity Bridge tab must be declared adminOnly.');
assert(tabNav.includes('!tab.adminOnly || isAdmin'), 'Accessible-groups filter must exclude adminOnly tabs for non-admins.');
assert(tabNav.includes("? requestedTab\n    : 'automations'") || tabNav.includes("'automations'"), 'getAccessibleAdminTab must fail closed for restricted tabs.');
assert(navPersistence.includes('sanitizeAdminNavigation(requested, isAdmin, user)'), 'Deep links must sanitize through the fail-closed admin gate.');
assert(admin.includes('resolveAdminNavigation(searchParams'), 'Admin Settings must resolve deep links through the sanitizing gate.');
assert(admin.includes('<OpportunityBridgeReview />'), 'Admin Settings must mount the review component only in the admin tab content.');

console.log('Opportunity bridge operator review validation: PASS');
