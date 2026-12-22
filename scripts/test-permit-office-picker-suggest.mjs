// X3-03 synthetic test: the permit office picker auto-suggests the jurisdiction
// from the estimate site address (§6.3, read-only resolver use). Behavioral
// checks exercise the real normalizeAddress helper; wiring assertions pin the
// shipping source contract — no server, no business records.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pickerSrc = readFileSync("src/components/estimator/permitting/PermitOfficePicker.jsx", "utf8").replace(/\r\n/g, "\n");
const editorSrc = readFileSync("src/components/estimator/permitting/PermitFeeEditor.jsx", "utf8").replace(/\r\n/g, "\n");

let passed = 0;
const check = (fn, label) => { fn(); passed += 1; console.log("  ok -", label); };

// Extract and exercise the real normalizeAddress from the shipping component.
const start = pickerSrc.indexOf("const normalizeAddress = (raw) => {");
assert.ok(start > 0, "normalizeAddress exists in the picker");
const end = pickerSrc.indexOf("};", start);
const fnSrc = pickerSrc.slice(start, end + 2);
const normalizeAddress = new Function(`${fnSrc}; return normalizeAddress;`)();

check(() => {
  assert.equal(normalizeAddress("123 Main St, Suite 200, Cincinnati, OH 45202"), "123 Main St, Cincinnati, OH 45202", "unit designator stripped");
  assert.equal(normalizeAddress("456 Elm Ave Apt 4B, Dayton, OH 45410"), "456 Elm Ave, Dayton, OH 45410", "apt without comma stripped");
  assert.equal(normalizeAddress("789 Vine St, Cincinnati, OH 45202-1234"), "789 Vine St, Cincinnati, OH 45202", "zip+4 reduced");
  assert.equal(normalizeAddress("10 Broad, Columbus, OH, USA"), "10 Broad, Columbus, OH", "trailing country stripped");
  assert.equal(normalizeAddress("  1   Main   St  "), "1 Main St", "whitespace collapsed");
}, "normalizeAddress matches the Permitting module contract");

check(() => {
  assert.match(pickerSrc, /resolvePermittingAddressV3/, "the current canonical resolver is used (V2 superseded)");
  assert.match(pickerSrc, /suggested_locality/, "consumes the resolver's suggested locality");
  assert.match(pickerSrc, /retry_after_ms/, "honors the resolver's busy guard");
  assert.match(pickerSrc, /status code \(429\|5\\d\\d\)/, "patient with shared-budget 429s");
}, "resolver invocation is patient and read-only");

check(() => {
  assert.match(pickerSrc, /suggestAttempted\.current = true/, "auto-suggest fires at most once per mount");
  assert.match(pickerSrc, /!selected\.length && !\(sections \|\| \[\]\)\.some/, "auto-suggest only when nothing is selected yet");
  assert.match(pickerSrc, /await open\(suggested\.id\)/, "a match opens the jurisdiction offices for staff pick");
  assert.match(pickerSrc, /No jurisdiction matched the site address automatically/, "unmatched is honest, not silent");
}, "auto-suggest UX contract wired");

check(() => {
  assert.match(pickerSrc, /String\(siteAddress \|\| ""\)\.trim\(\) && \(/, "the suggestion row only renders with a site address");
  assert.match(pickerSrc, /siteAddress = "" \}\)/, "siteAddress is an optional additive prop");
}, "additive prop, no behavior change without a site address");

check(() => {
  assert.match(editorSrc, /siteAddress=\{project\.site_address \|\| ""\}/, "the editor passes the project's site address");
}, "editor wiring present");

check(() => {
  // session token must be passed — the resolver is staff-session authenticated
  assert.match(pickerSrc, /session_token: getSessionToken\(\)/, "staff session token passed");
  assert.ok(!pickerSrc.includes("asServiceRole"), "no service-role use in the client");
}, "auth contract correct");

console.log(`PASS permit-office-picker-suggest (${passed} checks)`);
