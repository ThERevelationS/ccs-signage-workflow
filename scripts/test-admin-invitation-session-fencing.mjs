import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The invite flow decomposed into users/InviteUserDialog.jsx (commit 862da8754).
// Session fencing is compositional: the parent remounts the dialog with
// key={sessionToken}, so a session change destroys the old instance — its refs,
// form state and ownership claims die with it, and late responses can only
// setState on the unmounted instance (a React no-op), never on the new session's
// dialog. Inside the dialog the claim/owns pattern still fences every await
// boundary, and the captured `token` binds payloads to the initiating session.
const page = readFileSync("src/components/admin/UserManagement.jsx", "utf8").replace(/\r\n/g, '\n');
const dialog = readFileSync("src/components/admin/users/InviteUserDialog.jsx", "utf8").replace(/\r\n/g, '\n');
const handler = dialog.slice(dialog.indexOf("  const handleInvite = async () => {"),
  dialog.indexOf("  return ("));

test("Session changes remount the dialog, destroying prior ownership and private form state", () => {
  assert.match(page, /<InviteUserDialog\s+key=\{sessionToken \|\| "no-session"\}/);
  assert.match(dialog, /const inFlight = useRef\(false\);\s*const owner = useRef\(null\)/);
  // Form state is instance-local: a remount is strictly stronger than the old
  // selective clearing, because every piece of state resets with the instance.
  assert.match(dialog, /const \[form, setForm\] = useState\(EMPTY\)/);
  assert.match(dialog, /const reset = \(\) => \{\s*setForm\(EMPTY\);\s*setError\(""\);\s*setResult\(""\);/);
});

test("Invitation submit synchronously prevents duplicates and binds to the initiating session", () => {
  assert.match(handler, /if \(inFlight\.current \|\| disabled \|\| !sessionToken\) return/);
  assert.match(handler, /const token = sessionToken;\s*const claim = \{ token \};\s*owner\.current = claim/);
  assert.match(handler, /const owns = \(\) => owner\.current === claim/);
  assert.match(handler, /inFlight\.current = true;\s*setBusy\(true\)/);
  assert.match(handler, /finally \{\s*if \(owns\(\)\) \{\s*owner\.current = null;\s*inFlight\.current = false;\s*setBusy\(false\)/);
  // The parent composes the directory-error gate into the dialog's disabled prop.
  assert.match(page, /disabled=\{isLoading \|\| userDirectoryError\}/);
  assert.match(dialog, /disabled=\{busy \|\| disabled \|\| !sessionToken\}/);
});

test("Old session responses cannot start onboarding or Smartsheet sync", () => {
  assert.match(handler, /await createAuthorizedUserAdmin\([\s\S]*?\}\);\s*if \(!owns\(\)\) return/);
  assert.match(handler, /await base44\.functions\.invoke\("onboardingAccountActionV2"/);
  assert.match(handler, /if \(!owns\(\)\) return;\s*const outcome = response/);
  assert.match(handler, /if \(!owns\(\)\) return;\s*try \{\s*const contactResponse = await base44\.functions\.invoke\("smartsheetSyncAction"/);
  assert.match(handler, /if \(!owns\(\)\) return;\s*const contactResult/);
});

test("Previous invitation cannot clear current form, report success or refresh old directory", () => {
  assert.match(handler, /if \(owns\(\)\) setError\(inviteError\?\.message/);
  assert.match(handler, /if \(!owns\(\)\) return;\s*setForm\(EMPTY\);\s*onInvited\?\.\(\)/);
  assert.match(handler, /session_token: token,\s*target_email: email/);
  assert.match(handler, /session_token: token,\s*user_email: email/);
  // The parent refreshes through loadUsers, which is itself sequence- and
  // session-fenced, so even a stale onInvited closure cannot corrupt state.
  assert.match(page, /onInvited=\{loadUsers\}/);
});
