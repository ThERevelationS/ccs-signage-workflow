// Provision fred56's staff row exactly as ensureStaffRow would, then verify.
declare const base44: any;
const email = 'fred56@gmail.com';
const existing = await base44.entities.AuthorizedEmail.filter({ email });
const rows = Array.isArray(existing) ? existing : (existing?.items ?? []);
const out: any = {};
if (rows.length) {
  out.action = 'already-exists';
  out.row_id = rows[0].id;
} else {
  const created = await base44.entities.AuthorizedEmail.create({
    email,
    full_name: 'Fred Test',
    role: 'user',
  });
  out.action = 'created';
  out.row_id = created?.id;
}
console.log(JSON.stringify(out));
