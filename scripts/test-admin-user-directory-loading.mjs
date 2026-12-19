import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync("src/components/admin/UserManagement.jsx", "utf8").replace(/\r\n/g,'\n');
const load = page.slice(page.indexOf("  const loadUsers = async () => {"), page.indexOf("  const loadDeletionRequests = async () => {"));

test("User directory tracks latest request and preserves verified data on errors", () => {
  assert.match(load, /requestSequence = \+\+userLoadSequence\.current/);
  assert.match(load, /activeSessionToken\.current !== sessionToken/);
  assert.match(load, /await listAuthorizedUsersAdmin\(\{ sessionToken \}\)/);
  assert.match(load, /if \(ownsRead\(\)\)/);
  assert.match(load, /setUsers\(allUsers\)/);
  assert.match(load, /setUserDirectoryError\(false\)/);
  assert.match(load, /catch \{/);
  assert.match(load, /setUserDirectoryError\(true\)/);
  assert.match(load, /return ownsRead\(\) \? allUsers : null/);
  assert.match(load, /return null/);
  assert.match(load, /finally \{/);
  assert.match(load, /setIsLoading\(false\)/);
  assert.doesNotMatch(load, /setUsers\(\[\]\)/);
});

test("Session changes revoke the previous directory's pending reads", () => {
  assert.match(page, /return \(\) => \{\s*hrReloadOwner\.current = null;\s*hrReloadInFlight\.current = false;\s*hrDraftStatus\.current = null;\s*accountDraftBaseline\.current = null;\s*hrSaveOwner\.current = null;\s*hrSaveInFlight\.current = false;\s*deletionOwner\.current = null;\s*deletionInFlight\.current = false;[\s\S]*?\+\+userLoadSequence\.current;\s*\}/);
  assert.match(page, /if \(sessionToken\) \{[\s\S]*?void loadUsers\(\)/);
  assert.match(page, /setUsers\(\[\]\);\s*setUserDirectoryError\(true\)/);
});

test("Failed directory reads cannot appear as zero users or permit invites", () => {
  assert.match(page, /role="alert" aria-label="User directory unavailable"/);
  assert.match(page, /Retry loading users/);
  assert.match(page, /userDirectoryError\s*\?\s*"User count unavailable"/);
  assert.match(page, /\)\s*:\s*userDirectoryError\s*\?\s*\(/);
  assert.match(page, /\)\s*:\s*users\.length === 0\s*\?\s*\(/);
  // The invite surface decomposed into InviteUserDialog: the open button and
  // the dialog's disabled prop both carry the directory-error gate.
  assert.match(page, /disabled=\{isLoading \|\| userDirectoryError \|\| !sessionToken\}/);
  assert.match(page, /disabled=\{isLoading \|\| userDirectoryError\}/);
});

test("User writes and HR changes require a verified directory", () => {
  assert.match(page, /if \(!editingUser \|\| userUpdateInFlight\.current \|\| hrSaveInFlight\.current \|\| hrReloadInFlight\.current \|\| deletionInFlight\.current \|\| isLoading \|\| userDirectoryError \|\|\s*!sessionToken \|\| activeSessionToken\.current !== sessionToken\) return/);
  // The invite flow lives in InviteUserDialog since the decomposition: the
  // dialog is keyed by sessionToken (remounting on session change, so a stale
  // session's flow can never complete in a new one), receives the directory
  // gate through its disabled prop, and guards submission with it.
  const dialog = readFileSync("src/components/admin/users/InviteUserDialog.jsx", "utf8").replace(/\r\n/g,'\n');
  assert.match(page, /key=\{sessionToken \|\| "no-session"\}/);
  assert.match(dialog, /if \(inFlight\.current \|\| disabled \|\| !sessionToken\) return/);
  assert.match(page, /if \(!verifiedUser \|\| !user\?\.updated_date \|\| !deleteConfirm \|\|[\s\S]*?deletionInFlight\.current \|\| userUpdateInFlight\.current \|\| hrSaveInFlight\.current \|\| userMutationSaving \|\|[\s\S]*?isLoading \|\| userDirectoryError \|\| !sessionToken \|\|[\s\S]*?activeSessionToken\.current !== sessionToken\) return/);
  assert.match(page, /const handleSaveHrData = async \(hrData, record\) => \{[\s\S]*?if \(!verifiedUser \|\| !isDialogOpen \|\| isLoading \|\| userDirectoryError \|\|[\s\S]*?!sessionToken \|\| activeSessionToken\.current !== sessionToken/);
  assert.match(page, /const refreshed = await loadUsers\(\); if \(refreshed\) setUserMutationError\(""\)/);
});
