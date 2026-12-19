import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const page = readFileSync("src/pages/AdminSettings.jsx", "utf8");
const boundary = readFileSync("src/components/admin/AdminPanelContent.jsx", "utf8");

test("All 17 Admin pages and 15 nested panels plus integration/scheduled-jobs panels retain their TabsContent semantics through error boundaries", () => {
  const pages = [...page.matchAll(/<AdminPanelContent value="([^"]+)"/g)].map(match => match[1]);
  const closed = page.match(/<\/AdminPanelContent>/g) || [];
  assert.equal(pages.length, 34); // 17 nav pages + 15 nested + integrations + scheduled_jobs (audited: every nav value present, both extras are real panels)
  assert.equal(closed.length, 34);
  assert.equal(new Set(pages).size, 34);
  assert.doesNotMatch(page, /<TabsContent/);
  assert.match(boundary, /<TabsContent ref=\{panelRef\} value=\{value\} className=\{cn\("w-full min-w-0 max-w-full overflow-x-auto", className\)\} \{\.\.\.props\}>/);
  assert.match(boundary, /<AdminPanelErrorBoundary label=\{label\} onRetryRecovered=\{focusSelectedTabAfterRetry\}>\{children\}<\/AdminPanelErrorBoundary>/);
});

test("Active Admin tab content bounds wide panel data to internal horizontal scrolling", () => {
  assert.match(boundary, /overflow-x-auto/);
  assert.match(boundary, /className, \.\.\.props/);
  assert.match(boundary, /cn\("w-full min-w-0 max-w-full overflow-x-auto", className\)/);
});

test("Retry focus is owned by the exact selected tab and never an unrelated input", () => {
  assert.match(boundary, /componentDidUpdate\(previousProps, previousState\)/);
  assert.match(boundary, /this\.retryButtonRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(boundary, /this\.props\.onRetryRecovered\?\.\(\)/);
  assert.match(boundary, /panel\.getAttribute\("data-state"\) !== "active"/);
  assert.match(boundary, /panel\.getAttribute\("aria-labelledby"\)/);
  assert.match(boundary, /trigger\.getAttribute\("data-state"\) !== "active"/);
  assert.match(boundary, /focused !== panel\.ownerDocument\.body && focused !== panel/);
  assert.match(boundary, /trigger\.focus\(\{ preventScroll: true \}\)/);
  assert.match(boundary, /panel\.closest\("\[data-admin-scroll-area\]"\)/);
  assert.match(page, /data-admin-scroll-area/);
  assert.doesNotMatch(boundary, /window\.scrollTo\(|\.click\(\)|location\.assign\(/);
});

test("Panel boundary offers an accessible manual-only retry without exposing raw errors", () => {
  assert.match(boundary, /static getDerivedStateFromError\(\)/);
  assert.match(boundary, /role="alert"/);
  assert.match(boundary, /Retry panel/);
  assert.match(boundary, /retryVersion: retryVersion \+ 1/);
  assert.match(boundary, /<Fragment key=\{this\.state\.retryVersion\}>/);
  assert.doesNotMatch(boundary, /this\.state\.error\.message|error\.stack|JSON\.stringify\(error\)/);
  assert.match(boundary, /Other Admin sections are still available/);
  assert.match(boundary, /No changes were retried automatically/);
});
